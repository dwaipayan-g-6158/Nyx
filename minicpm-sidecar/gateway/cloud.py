"""Claude as the first-choice chat engine: constants and pure helpers.

Nothing here imports the `anthropic` SDK at module level. `classify` imports it
on demand, so the gateway still starts (and answers from the local model) when
the SDK is missing from a build.
"""

from __future__ import annotations

import hmac

DEFAULT_MODEL = "claude-sonnet-5-5"
EFFORT_MODELS = frozenset({"claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2"})

FIRST_EVENT_TIMEOUT_S = 10.0
COOLDOWN_S = 30.0
CLOUD_MAX_TOKENS = 4096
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

    def __init__(self, reason: str) -> None:
        super().__init__(_MESSAGES[reason])
        self.reason = reason
        self.sticky = reason in _STICKY
        self.cooldown = reason in _COOLDOWN


def classify(exc: BaseException) -> CloudUnavailable:
    """Map an SDK (or other) exception to a CloudUnavailable. Callers: `raise classify(exc) from exc`."""
    if isinstance(exc, CloudUnavailable):
        return exc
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


def to_anthropic(system: str, messages: list[dict]) -> tuple[str, list[dict]]:
    """Shape llama-style chat messages into an Anthropic payload: `(system, turns)`.

    `system` entries in `messages` are folded into the system text. Empty turns are
    dropped, consecutive turns of one role are merged, and leading assistant turns
    are skipped so the first turn is the user's. A trailing assistant turn is dropped too:
    it would be a prefill, which the API rejects. Raises ValueError without a user turn.
    """
    system_parts = [system] if system else []
    turns: list[dict] = []
    for message in messages:
        role, text = message.get("role"), message.get("content") or ""
        if role == "system":
            if text:
                system_parts.append(text)
        elif role in ("user", "assistant") and text.strip():
            if turns and turns[-1]["role"] == role:
                turns[-1]["content"] += "\n\n" + text
            elif turns or role == "user":
                turns.append({"role": role, "content": text})
    if turns and turns[-1]["role"] == "assistant":
        turns.pop()
    if not turns:
        raise ValueError("no user turn to send to Claude")
    return "\n\n".join(system_parts), turns


def token_ok(header: str | None, expected: str | None) -> bool:
    """Constant-time check of the `X-Nyx-Token` header; False when either side is missing or empty."""
    if not header or not expected:
        return False
    return hmac.compare_digest(header.encode("utf-8"), expected.encode("utf-8"))
