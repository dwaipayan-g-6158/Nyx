"""Claude as the first-choice chat engine: constants, pure helpers and `CloudEngine`.

Nothing here imports the `anthropic` SDK at module level. `classify` and the default
client factory import it on demand, so the gateway still starts (and answers from the
local model) when the SDK is missing from a build.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import logging
import math
import time
from collections.abc import AsyncIterator, Callable
from typing import Any

from .log_setup import pin_third_party_loggers

# A child of the gateway logger, so records reach its handlers. Log the failure reason only:
# SDK exceptions carry the request headers (the key) and API text, so never `exc_info` or `str(exc)`.
log = logging.getLogger("minicpm.gateway.cloud")

ANTHROPIC_BASE_URL = "https://api.anthropic.com"
DEFAULT_MODEL = "claude-sonnet-5-5"
EFFORT_MODELS = frozenset({"claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2"})
MODEL_LABELS = {
    "claude-haiku-5-5": "Claude Haiku 5.5",
    "claude-sonnet-5-5": "Claude Sonnet 5.5",
    "claude-opus-5-5": "Claude Opus 5.5",
    "claude-fable-5-2": "Claude Fable 5.2",
}

FIRST_EVENT_TIMEOUT_S = 10.0
COOLDOWN_S = 30.0
CLOUD_MAX_TOKENS = 4096
FALLBACK_BETA = "server-side-fallback-2026-07-01"
CLOUD_MAX_TOKENS_THINKING = 8192

# One fixed sentence per failure reason. These reach logs and `/api/cloud/test`,
# so they are never built from SDK or API text, which can echo request details.
_MESSAGES = {
    "auth": "Anthropic rejected the API key.",
    "billing": "The Anthropic account has a billing problem.",
    "model": "The chosen Claude model is not available to this key.",
    "sdk": "The Anthropic SDK is not available in this build.",
    "network": "Could not reach Anthropic.",
    "timeout": "Anthropic did not answer in time.",
    "rate_limit": "Anthropic is rate limiting this key.",
    "overloaded": "Anthropic is overloaded right now.",
    "server": "Anthropic had a server error.",
    "refused": "Claude declined to answer.",
    "request": "Anthropic rejected the request.",
}
# Sticky: stays off until the owner reconfigures. Cooldown: skipped for COOLDOWN_S.
# Everything else (refused, request) falls back for this message only.
_STICKY = frozenset({"auth", "billing", "model", "sdk"})
_COOLDOWN = frozenset({"network", "timeout", "rate_limit", "overloaded", "server"})
_STICKY_STATES = {"auth": "invalid_key", "billing": "billing", "model": "bad_model", "sdk": "unavailable"}
_STATUS_REASONS = {
    401: "auth",
    402: "billing",
    403: "auth",
    404: "model",
    408: "timeout",
    429: "rate_limit",
    529: "overloaded",
}
# An error event inside a 200 stream arrives with the stream's HTTP status, so the API's own
# error type (`exc.type`) decides instead. Types not listed here are plain request failures.
_STREAM_ERROR_REASONS = {
    "overloaded_error": "overloaded",
    "rate_limit_error": "rate_limit",
    "api_error": "server",
    "authentication_error": "auth",
    "permission_error": "auth",
    "billing_error": "billing",
    "not_found_error": "model",
}


class CloudUnavailable(Exception):
    """Claude cannot answer this request. `args[0]` is a fixed sentence, safe to show."""

    generation: int | None = None  # set by CloudEngine: the config generation the failed request started under

    def __init__(self, reason: str) -> None:
        super().__init__(_MESSAGES[reason])
        self.reason = reason
        self.sticky = reason in _STICKY
        self.cooldown = reason in _COOLDOWN


def classify(exc: BaseException) -> CloudUnavailable:
    """Map an SDK (or other) exception to a CloudUnavailable.

    Callers keep the result and raise it after leaving their `except` block, so the SDK
    exception does not travel along as `__cause__` or `__context__`.
    """
    if isinstance(exc, CloudUnavailable):
        return exc
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError)):  # two classes before Python 3.11
        return CloudUnavailable("timeout")
    try:
        import anthropic
    except ImportError:
        return CloudUnavailable("sdk")
    if isinstance(exc, ImportError):  # a module the SDK loads lazily is missing from this build
        return CloudUnavailable("sdk")
    if isinstance(exc, anthropic.APITimeoutError):  # before APIConnectionError, its base class
        return CloudUnavailable("timeout")
    if isinstance(exc, anthropic.APIConnectionError):
        return CloudUnavailable("network")
    if isinstance(exc, anthropic.APIStatusError):
        status = exc.status_code
        if status == 200:
            return CloudUnavailable(_STREAM_ERROR_REASONS.get(exc.type, "request"))
        return CloudUnavailable(_STATUS_REASONS.get(status) or ("server" if status >= 500 else "request"))
    return CloudUnavailable("request")


def _image_block(image: dict) -> dict:
    return {"type": "image", "source": {"type": "base64", "media_type": image["media_type"], "data": image["data"]}}


def to_anthropic(system: str, messages: list[dict]) -> tuple[str, list[dict]]:
    """Shape llama-style chat messages into an Anthropic payload: `(system, turns)`.

    `system` entries in `messages` are folded into the system text. Empty turns are
    dropped, consecutive turns of one role are merged, and leading assistant turns
    are skipped so the first turn is the user's. A trailing assistant turn is dropped too:
    it would be a prefill, which the API rejects. Raises ValueError without a user turn.

    A user message may carry `images` (`{"media_type", "data"}`, base64): its turn becomes the image
    blocks followed by one text block, and a turn with no image stays a plain string. Images on any other
    role are ignored, and a user turn with an image and no text is kept.
    """
    system_parts = [system] if system else []
    turns: list[dict] = []
    pictures: list[list[dict]] = []  # the images of each turn in `turns`, same index
    for message in messages:
        role, text = message.get("role"), message.get("content") or ""
        images = list(message.get("images") or []) if role == "user" else []
        if role == "system":
            if text:
                system_parts.append(text)
        elif role in ("user", "assistant") and (text.strip() or images):
            if turns and turns[-1]["role"] == role:
                if text.strip():
                    turns[-1]["content"] = (turns[-1]["content"] + "\n\n" + text) if turns[-1]["content"] else text
                pictures[-1].extend(images)
            elif turns or role == "user":
                turns.append({"role": role, "content": text if text.strip() else ""})
                pictures.append(images)
    if turns and turns[-1]["role"] == "assistant":
        turns.pop()
        pictures.pop()
    if not turns:
        raise ValueError("no user turn to send to Claude")
    for turn, images in zip(turns, pictures):
        if images:
            blocks = [_image_block(image) for image in images]
            if turn["content"]:
                blocks.append({"type": "text", "text": turn["content"]})
            turn["content"] = blocks
    return "\n\n".join(system_parts), turns


def token_ok(header: str | None, expected: str | None) -> bool:
    """Constant-time check of the `X-Nyx-Token` header; False when either side is missing or empty."""
    if not header or not expected:
        return False
    return hmac.compare_digest(header.encode("utf-8"), expected.encode("utf-8"))


def gateway_proof(token: str, nonce: str) -> str:
    """Hex HMAC-SHA256 of `nonce`, keyed by the gateway token: shows the token is held without sending it.

    The host's cloud code sends a fresh nonce and checks the answer before it sends the API key or its
    own token-carrying calls to this port. The nonce must be ASCII; the route checks that before
    calling here.
    """
    message = b"nyx-gateway-proof-v1:" + nonce.encode("ascii")
    return hmac.new(token.encode("utf-8"), message, hashlib.sha256).hexdigest()


def _default_client(api_key: str, proxy: str | None) -> Any:
    import anthropic

    pin_third_party_loggers()  # the import above may have reset them (ANTHROPIC_LOG), and the SDK is imported lazily
    options: dict[str, Any] = {}
    if proxy:
        options["http_client"] = anthropic.DefaultAsyncHttpxClient(proxy=proxy)
    # `base_url` is explicit because the SDK would otherwise take ANTHROPIC_BASE_URL from the environment
    # (kwarg > environment > default in 2.22) and send the key there. The host strips ANTHROPIC_* before it
    # starts the gateway, but a gateway started by hand does not.
    return anthropic.AsyncAnthropic(
        api_key=api_key,
        base_url=ANTHROPIC_BASE_URL,
        max_retries=0,
        timeout=anthropic.Timeout(60.0, connect=3.0),
        **options,
    )


class CloudEngine:
    """Claude's config, health state and streaming. One instance serves the whole gateway.

    The owner's settings arrive through `configure`. The chat route asks `ready()`, streams with
    `stream_chat` and reports each `CloudUnavailable` it catches back through `note_failure`,
    which decides how long Claude stays out of the way.
    """

    def __init__(
        self,
        *,
        clock: Callable[[], float] = time.monotonic,
        client_factory: Callable[[str, str | None], Any] | None = None,
    ) -> None:
        self._clock = clock
        self._client_factory = client_factory or _default_client
        self._enabled = False
        self._api_key: str | None = None
        self._model = DEFAULT_MODEL
        self._proxy: str | None = None
        # Built on first use and dropped by `configure`. A reply still running keeps the client it
        # started with and is never closed under it; the old one is freed once that reply ends.
        self._client: Any = None
        self._generation = 0  # bumped by `configure`; stamped on failures so `note_failure` can tell stale ones
        self._sticky: str | None = None  # reason of a failure that lasts until the next `configure`
        self._cooldown_until = 0.0
        self._cooldown_reason: str | None = None

    def configure(self, *, enabled: bool, api_key: str | None, model: str, proxy: str | None) -> None:
        """Replace the whole config and forget every earlier failure."""
        self._enabled, self._api_key, self._model, self._proxy = enabled, api_key, model, proxy
        self._client = None
        self._generation += 1
        self._sticky = None
        self._cooldown_until = 0.0
        self._cooldown_reason = None

    def _state(self) -> tuple[str, str | None, int]:
        """`(state, reason, retry_in_s)`, worked out from the clock on every call."""
        if not self._enabled:
            return "off", None, 0
        if not self._api_key:
            return "unconfigured", None, 0
        if self._sticky:
            return _STICKY_STATES[self._sticky], self._sticky, 0
        remaining = self._cooldown_until - self._clock()
        if remaining > 0:
            return "cooldown", self._cooldown_reason, math.ceil(remaining)
        return "ready", None, 0

    def status(self) -> dict:
        """Safe to show anywhere: it carries no key and no proxy."""
        state, reason, retry_in_s = self._state()
        return {
            "enabled": self._enabled,
            "configured": bool(self._api_key),
            "model": self._model,
            "state": state,
            "reason": reason,
            "retry_in_s": retry_in_s,
        }

    @property
    def generation(self) -> int:
        """The current config generation: what `configure` has bumped it to. Stamp it on a failure of your own."""
        return self._generation

    def ready(self) -> bool:
        return self._state()[0] == "ready"

    def label(self) -> str:
        return MODEL_LABELS.get(self._model, self._model)

    def note_failure(self, failure: CloudUnavailable) -> None:
        """Sticky failures last until `configure`, cooldown ones for COOLDOWN_S; the rest change nothing.

        A failure stamped with an older config generation (its request started before the last
        `configure`, say with the key the owner has since replaced) is ignored.
        """
        if failure.generation is not None and failure.generation != self._generation:
            return
        if failure.sticky:
            self._sticky = failure.reason
        elif failure.cooldown:
            self._cooldown_until = self._clock() + COOLDOWN_S
            self._cooldown_reason = failure.reason

    async def stream_chat(self, *, system: str, messages: list[dict], thinking: bool) -> AsyncIterator[tuple[str, str]]:
        """Yield `("start", "")` when the API accepts the request, then `("content" | "reasoning", text)`.

        Raises CloudUnavailable. The config is read when iteration starts, before any await, so a
        reply keeps its model, key and proxy even if `configure` runs while it streams. The failure it
        raises carries that config's `generation`.
        """
        generation = self._generation
        failure: CloudUnavailable | None = None
        try:
            if not self._api_key:  # the SDK would otherwise fall back to ANTHROPIC_* credentials in the environment
                raise CloudUnavailable("auth")
            model = self._model
            if self._client is None:
                self._client = self._client_factory(self._api_key, self._proxy)
            client = self._client
            system, turns = to_anthropic(system, messages)
            request: dict[str, Any] = {
                # A policy decline is re-run on Anthropic's recommended fallback model in the same call;
                # on a model without fallbacks "default" just runs the request alone.
                "betas": [FALLBACK_BETA],
                "fallbacks": "default",
                "model": model,
                "max_tokens": CLOUD_MAX_TOKENS_THINKING if thinking else CLOUD_MAX_TOKENS,
                "messages": turns,
            }
            if system:
                request["system"] = system
            if model in EFFORT_MODELS:  # other models may not accept these parameters
                request["output_config"] = {"effort": "high" if thinking else "low"}
                if thinking:
                    request["thinking"] = {"type": "adaptive", "display": "summarized"}
            wrote_text = False
            async with client.beta.messages.stream(**request) as stream:
                # The SDK also yields derived "text" and "thinking" events; only the raw deltas are read.
                async for event in stream:
                    if event.type == "message_start":
                        yield "start", ""
                    elif event.type == "content_block_delta":
                        delta = event.delta
                        if delta.type == "text_delta" and delta.text:
                            wrote_text = True
                            yield "content", delta.text
                        elif delta.type == "thinking_delta" and delta.thinking:
                            yield "reasoning", delta.thinking
                final = await stream.get_final_message()
            if final.stop_reason == "refusal" and not wrote_text:
                failure = CloudUnavailable("refused")
        except Exception as exc:  # not BaseException: cancellation and aclose() pass through
            failure = classify(exc)
        if failure is not None:
            failure.generation = generation
            log.warning("claude unavailable: %s", failure.reason)
            raise failure

    async def complete_json(self, *, system: str, user: str, schema: dict, max_tokens: int) -> dict:
        """One structured-output answer (a call brief). Raises CloudUnavailable, or ValueError for an answer cut short.

        Streamed, so a long answer never meets the client's read timeout; only the final message is read.
        """
        generation = self._generation
        failure: CloudUnavailable | None = None
        try:
            if not self._api_key:
                raise CloudUnavailable("auth")
            model = self._model
            if self._client is None:
                self._client = self._client_factory(self._api_key, self._proxy)
            output_config: dict[str, Any] = {"format": {"type": "json_schema", "schema": schema}}
            if model in EFFORT_MODELS:
                output_config["effort"] = "medium"
            request: dict[str, Any] = {
                "betas": [FALLBACK_BETA],
                "fallbacks": "default",
                "model": model,
                "max_tokens": max_tokens,
                "system": system,
                "messages": [{"role": "user", "content": user}],
                "output_config": output_config,
            }
            async with self._client.beta.messages.stream(**request) as stream:
                final = await stream.get_final_message()
            if final.stop_reason == "refusal":
                failure = CloudUnavailable("refused")
            else:
                text = "".join(getattr(b, "text", "") for b in final.content if getattr(b, "type", "") == "text")
                if final.stop_reason == "max_tokens":
                    raise ValueError("the answer was cut short")
                try:
                    return json.loads(text)
                except json.JSONDecodeError:
                    raise ValueError("the answer is not JSON") from None
        except ValueError:
            raise
        except Exception as exc:
            failure = classify(exc)
        failure.generation = generation
        log.warning("claude unavailable (brief): %s", failure.reason)
        raise failure

    async def list_models(self, *, api_key: str, proxy: str | None) -> list[dict]:
        """The `claude-*` models this key can use, as `{"id", "display_name"}`. Raises CloudUnavailable."""
        generation = self._generation
        try:
            return await _claude_models(self._client_factory(api_key, proxy))
        except Exception as exc:
            failure = classify(exc)
        failure.generation = generation
        log.warning("claude unavailable (model list): %s", failure.reason)
        raise failure


async def _claude_models(client: Any) -> list[dict]:
    """List with a throwaway client (the key may not be saved yet), then close it."""
    try:
        models = []
        async for model in client.models.list(limit=1000):  # pages are followed by the iteration
            if model.id.startswith("claude-"):
                models.append({"id": model.id, "display_name": model.display_name or model.id})
        return models
    finally:
        close = getattr(client, "close", None)
        if close is not None:
            await close()
