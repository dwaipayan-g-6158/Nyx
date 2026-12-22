"""FastAPI gateway in front of llama.cpp's llama-server.

Exposes the same HTTP/SSE contract the Electron app already speaks with
the legacy PyTorch sidecar, so the renderer (clawd-on-desk/src/minicpm-chat.*)
does not need to change. The actual inference happens in the subprocess
owned by `LlamaServer`; this file is just glue.
"""

from __future__ import annotations

import asyncio
import json
import os
import platform
import re
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any, AsyncGenerator, List, Literal, Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator

from . import cloud as cloud_module
from .brief_jobs import register_brief
from .chat_gate import GATED_PATHS, ChatGate, ChatGateMiddleware
from .clawd_state import ClawdBridge
from .cloud import DEFAULT_MODEL, CloudEngine, CloudUnavailable, gateway_proof, token_ok
from .llama_client import LlamaServer, detect_backend
from .log_setup import get_logger, pin_third_party_loggers
from .think_filter import ThinkBlockFilter
from .updater import DEFAULT_SOURCE as DEFAULT_UPDATE_SOURCE
from .updater import ModelUpdater
from .whisper_client import MAX_CLIP_BYTES, WhisperServer


IDENTITY = "Nyx - your personal Desktop pet powered by local LLM."
# The same answer while Claude is the route: `{label}` is the model's display name.
IDENTITY_CLOUD = "Nyx - your personal Desktop pet, powered by {label} while online and a local LLM otherwise."
IDENTITY_QUESTION = re.compile(
    r"(?:(?:hey|hi|hello)[, ]+)?(?:nyx[, ]+)?"
    r"(?:who are you|what are you|what(?: is|['’]s) your name|what should i call you|"
    r"(?:please )?introduce yourself|tell me about yourself|what powers you|"
    r"what are you powered by|自己紹介して|자기소개 해줘)"
    r"[.?!。？！ ]*", re.IGNORECASE,
)


# ── Request / response shapes ────────────────────────────────────────────────


# A screen snip's picture rides on the user message that asks about it. Only Claude reads it: the local
# model gets the text alone. 7,000,000 base64 characters is about 5 MB of image, the API's limit for one picture.
MAX_IMAGE_BASE64_CHARS = 7_000_000
MAX_IMAGES_PER_MESSAGE = 1
MAX_IMAGES_PER_REQUEST = 2
_BASE64 = re.compile(r"[A-Za-z0-9+/]+={0,2}")


class ChatImage(BaseModel):
    media_type: Literal["image/png", "image/jpeg"]
    data: str = Field(..., min_length=4, max_length=MAX_IMAGE_BASE64_CHARS)

    @field_validator("data")
    @classmethod
    def _base64_only(cls, value: str) -> str:
        if not _BASE64.fullmatch(value):  # a fixed message: the submitted value is never echoed
            raise ValueError("image data must be base64")
        return value


class ChatMessage(BaseModel):
    role: str = Field(..., description="'system' | 'user' | 'assistant'")
    content: str
    images: Optional[List[ChatImage]] = Field(default=None, max_length=MAX_IMAGES_PER_MESSAGE)

    @model_validator(mode="after")
    def _images_belong_to_the_user(self) -> "ChatMessage":
        if self.images and self.role != "user":
            raise ValueError("only a user message can carry an image")
        return self


class ChatRequest(BaseModel):
    messages: List[ChatMessage]
    max_new_tokens: int = 512
    temperature: float = 0.6
    top_p: float = 0.95
    top_k: int = 0
    repetition_penalty: float = 1.05
    stream: bool = True
    system: Optional[str] = None
    thinking: bool = False
    silent: bool = False  # bypass pet state pushes (used by narrator)
    # When true the gateway sends `lora: []` to llama-server for THIS
    # request only, which disables every pre-loaded LoRA adapter for the
    # current generation without touching global scales. Used by the
    # narrator so its informational replies don't pick up the active
    # persona's stylistic bias. No-op when no adapter is currently
    # active.
    disable_adapter: bool = False

    @model_validator(mode="after")
    def _few_images(self) -> "ChatRequest":
        if sum(len(m.images or []) for m in self.messages) > MAX_IMAGES_PER_REQUEST:
            raise ValueError("too many images in one request")
        return self


def _check_proxy(value: Optional[str]) -> Optional[str]:
    # The message is fixed text: a proxy URL can carry credentials, so it is never echoed.
    if value is not None and not value.startswith(("http://", "https://")):
        raise ValueError("proxy must start with http:// or https://")
    return value


# The shape of an Anthropic API key, the same rule as isValidKey in clawd-on-desk/src/nyx-cloud-key.js:
# non-space printable ASCII after "sk-ant-", 20 to 300 characters once trimmed. It keeps a mis-pasted
# secret from being sent to Anthropic. The message is fixed text: the submitted value is never echoed.
_API_KEY = re.compile(r"sk-ant-[\x21-\x7e]+")
_API_KEY_MIN = 20
_API_KEY_MAX = 300


def _check_api_key(value: str) -> str:
    if not _API_KEY_MIN <= len(value) <= _API_KEY_MAX or not _API_KEY.fullmatch(value):
        raise ValueError("api_key does not look like an Anthropic API key")
    return value


class CloudConfigRequest(BaseModel):
    """The Claude settings the host pushes. Every push replaces the whole config."""

    enabled: bool
    api_key: Optional[str] = None
    model: str = Field(default=DEFAULT_MODEL, pattern=r"^claude-[a-z0-9-]{1,60}$")
    proxy: Optional[str] = None

    @field_validator("api_key")
    @classmethod
    def _strip_api_key(cls, value: Optional[str]) -> Optional[str]:
        value = value.strip() if value is not None else None
        return _check_api_key(value) if value else None

    _proxy_scheme = field_validator("proxy")(_check_proxy)


class CloudTestRequest(BaseModel):
    """A candidate key to try against Anthropic, not yet saved."""

    api_key: str
    proxy: Optional[str] = None

    @field_validator("api_key")
    @classmethod
    def _strip_api_key(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("api_key must not be empty")
        return _check_api_key(value)

    _proxy_scheme = field_validator("proxy")(_check_proxy)


# A proof nonce: 16 to 64 lower-case hex characters. Matched whole, so a trailing newline fails.
_PROOF_NONCE = re.compile(r"[0-9a-f]{16,64}")


async def _cloud_body(request: Request, token: Optional[str], model: type[BaseModel]):
    """The validated body of a token-guarded cloud route, or the response to send back instead.

    The token is checked before the body is read. A validation error is built by hand, from the
    error types, locations and fixed messages only: pydantic's own error body echoes the submitted
    value, which here may be the API key or a proxy URL with credentials.
    """
    if not token_ok(request.headers.get("x-nyx-token"), token):
        return JSONResponse({"error": "token required"}, status_code=403)
    try:
        payload = await request.json()
    except ValueError:  # not JSON, or not UTF-8
        return JSONResponse(
            {"detail": [{"type": "json_invalid", "loc": ["body"], "msg": "JSON decode error"}]}, status_code=422
        )
    try:
        return model.model_validate(payload)
    except ValidationError as exc:
        errors = exc.errors(include_url=False, include_context=False, include_input=False)
        return JSONResponse({"detail": errors}, status_code=422)


# When thinking=true the model emits a <think> block before the
# answer; both share one max_new_tokens budget. Bump the floor so reasoning
# doesn't eat the entire allowance and truncate the reply.
THINKING_MIN_MAX_NEW_TOKENS = 1280
MAX_NEW_TOKENS_CAP = 4096


def _effective_max_new_tokens(req: ChatRequest) -> int:
    base = int(max(1, min(req.max_new_tokens, MAX_NEW_TOKENS_CAP)))
    if req.thinking:
        return min(MAX_NEW_TOKENS_CAP, max(base, THINKING_MIN_MAX_NEW_TOKENS))
    return base


# ── Model discovery ─────────────────────────────────────────────────────────


def discover_models(roots: List[Path]) -> List[dict]:
    """Return [{name, path}] for every *.gguf file under `roots`."""
    seen: set[Path] = set()
    out: List[dict] = []
    for root in roots:
        try:
            r = root.expanduser().resolve()
        except Exception:
            continue
        if not r.exists() or r in seen:
            continue
        seen.add(r)
        if r.is_file() and r.suffix.lower() == ".gguf":
            out.append({"name": r.name, "path": str(r)})
            continue
        if not r.is_dir():
            continue
        for p in sorted(r.rglob("*.gguf")):
            if any(part.endswith(".update-staging") or part.endswith(".bak") for part in p.parts):
                continue
            out.append({"name": p.name, "path": str(p)})
    return out


def _default_model_roots() -> List[Path]:
    """Locations to scan for *.gguf when no explicit MINICPM_MODEL_DIR
    is set. The Electron host passes `--model` explicitly so this is
    only used by direct CLI / dev runs."""
    here = Path(__file__).resolve().parent.parent
    return [
        Path.home() / "Library" / "Application Support" / "Clawd on Desk" / "models",
        Path.home() / ".local" / "share" / "Clawd on Desk" / "models",
        here / "models",
        here.parent / "models",
    ]


# ── LoRA adapter discovery ──────────────────────────────────────────────────


# Filename-keyword → persona slug. The slug is the stable identifier the
# Electron renderer keys off ("default" / "neko" / "muice" / ...) when
# deciding things like whether to flip `thinking` off (persona LoRAs don't
# carry <think> training, so reasoning collides with their style).
# Matching is substring + case-insensitive against the filename stem.
PERSONA_HINTS: dict[str, str] = {
    "nekoqa": "neko",
    "neko": "neko",
    "muice": "muice",
    "chuuni": "chuuni",
    "moyu": "moyu",
    "zhiyuan": "zhiyuan",
}


def _persona_for(path: Path) -> str:
    stem = path.stem.lower()
    parent = path.parent.name.lower()
    haystack = f"{parent}/{stem}"
    for needle, slug in PERSONA_HINTS.items():
        if needle in haystack:
            return slug
    return "custom"


def _default_adapter_roots() -> List[Path]:
    """Where to scan for `*.gguf` LoRA adapters when no `MINICPM_ADAPTER_DIR`
    env is set. The Electron host normally injects that env, so this only
    runs for direct CLI / dev / test invocations.

    The order here mirrors `_default_model_roots`: per-user app data first,
    then the dev-only repo path next to the sidecar package.
    """
    here = Path(__file__).resolve().parent.parent
    return [
        Path.home() / "Library" / "Application Support" / "Clawd on Desk" / "adapters",
        Path.home() / ".local" / "share" / "Clawd on Desk" / "adapters",
        here.parent / "adapters",   # <repo>/adapters/ in dev checkouts
    ]


def discover_adapters(roots: List[Path]) -> List[dict]:
    """Return [{name, path, persona}] for every `*.gguf` LoRA under `roots`.

    Skips electron-builder staging / backup directories the same way
    `discover_models` does, so we don't accidentally surface half-downloaded
    adapters."""
    seen_files: set[Path] = set()
    out: List[dict] = []
    for root in roots:
        try:
            r = root.expanduser().resolve()
        except Exception:
            continue
        if not r.exists() or not r.is_dir():
            continue
        for p in sorted(r.rglob("*.gguf")):
            if any(part.endswith(".update-staging") or part.endswith(".bak") for part in p.parts):
                continue
            try:
                resolved = p.resolve()
            except Exception:
                continue
            if resolved in seen_files:
                continue
            seen_files.add(resolved)
            out.append({
                "name": p.name,
                "path": str(p),
                "persona": _persona_for(p),
            })
    return out


def _resolve_adapter_root(initial_model: Optional[Path]) -> Optional[Path]:
    """Pick the canonical writable adapter dir for `/api/load-adapter`
    "open in Finder" hints. Resolution order:

    1. `MINICPM_ADAPTER_DIR` env (Electron host injects this in packaged
       mode pointing at `<userData>/adapters/`)
    2. First default root that already exists
    3. First default root regardless of existence (the caller can then
       `mkdir -p` before opening Finder)
    """
    env_dir = os.environ.get("MINICPM_ADAPTER_DIR")
    if env_dir:
        return Path(env_dir).expanduser()
    for cand in _default_adapter_roots():
        if cand.exists() and cand.is_dir():
            return cand
    defaults = _default_adapter_roots()
    return defaults[-1] if defaults else None


# Mirror file Electron writes after every manifest mutation. Lives in
# the adapter dir under a dot prefix so `discover_adapters`'s `*.gguf`
# scan misses it. Schema mirrors `<userData>/minicpm-adapters.json` 1:1
# (see clawd-on-desk/src/minicpm-chat.js).
_MANIFEST_MIRROR = ".manifest.json"


def read_adapter_manifest(adapter_root: Optional[Path]) -> dict:
    """Return the parsed `.manifest.json` from `adapter_root`, or an
    empty manifest if the file is absent / malformed.

    The gateway is a pure reader here — Electron owns the data and
    re-writes the mirror on every CRUD operation. Reading on every
    `/api/adapters` request keeps us a snapshot fresh without an
    explicit refresh endpoint."""
    if adapter_root is None:
        return {"version": 1, "items": []}
    try:
        mirror = Path(adapter_root) / _MANIFEST_MIRROR
        if not mirror.is_file():
            return {"version": 1, "items": []}
        with mirror.open("r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception:
        return {"version": 1, "items": []}
    if not isinstance(data, dict):
        return {"version": 1, "items": []}
    items = data.get("items") if isinstance(data.get("items"), list) else []
    return {"version": int(data.get("version") or 1), "items": items}


def _manifest_by_resolved_path(manifest: dict) -> dict[Path, dict]:
    """Index manifest items by their resolved absolute path so the
    `/api/adapters` merge step is O(1) per scanned file."""
    out: dict[Path, dict] = {}
    for entry in manifest.get("items", []) or []:
        if not isinstance(entry, dict):
            continue
        raw = entry.get("path")
        if not isinstance(raw, str) or not raw:
            continue
        try:
            out[Path(raw).expanduser().resolve()] = entry
        except Exception:
            continue
    return out


# ── App factory ──────────────────────────────────────────────────────────────


def build_app(
    *,
    initial_model: Optional[Path],
    update_source: str = DEFAULT_UPDATE_SOURCE,
    ctx_size: int = 4096,
    n_gpu_layers: int = -1,
    threads: Optional[int] = None,
    cloud: Optional[CloudEngine] = None,
    gateway_token: Optional[str] = None,
) -> FastAPI:
    pin_third_party_loggers()
    log = get_logger()
    bridge = ClawdBridge(enabled=True, debug=False)
    engine = cloud if cloud is not None else CloudEngine()
    if gateway_token is None:
        gateway_token = os.environ.get("NYX_GATEWAY_TOKEN")

    # Resolve the adapter root so /api/adapters can scan it; we still
    # show the full list to the UI even when none are loaded yet, so
    # users can browse + activate any LoRA from Settings.
    adapter_root = _resolve_adapter_root(initial_model)

    # Boot-time LoRA load is now *opt-in*: only the LoRA the Electron
    # host has persisted as the active one (env MINICPM_ACTIVE_ADAPTER)
    # gets passed to llama-server via --lora. Default behaviour is pure
    # Base — no third-party LoRA is preloaded just because it happens
    # to live on disk. Switching to a different LoRA later triggers
    # `LlamaServer.reload_adapters([new])`, costing one llama-server
    # restart but keeping the steady-state memory minimal.
    _env_active = os.environ.get("MINICPM_ACTIVE_ADAPTER", "").strip()
    initial_active: Optional[Path] = None
    if _env_active:
        try:
            cand = Path(_env_active).expanduser().resolve(strict=True)
            if cand.suffix.lower() == ".gguf":
                initial_active = cand
            else:
                log.warning("MINICPM_ACTIVE_ADAPTER ignored (not .gguf): %s", cand)
        except FileNotFoundError:
            log.warning("MINICPM_ACTIVE_ADAPTER points at missing file: %s", _env_active)

    server = LlamaServer(
        model_path=initial_model,
        ctx_size=ctx_size,
        n_gpu_layers=n_gpu_layers,
        threads=threads,
        adapters=[initial_active] if initial_active else [],
    )

    # In-memory adapter state. Single source of truth for what the
    # Electron app sees as "the active LoRA". Boots from the persisted
    # choice; cleared on /api/load-adapter {path:null}; updated to a
    # new path on /api/load-adapter {path:<gguf>}. The Electron host
    # is responsible for writing the latest choice back to its prefs
    # file so the next sidecar spawn boots into the same state.
    state: dict[str, Optional[Path]] = {"current_adapter": initial_active}
    startup_error: Optional[str] = None

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        nonlocal startup_error
        # Don't fail boot when the model isn't on disk yet — onboarding
        # downloads it via /api/update-apply and only then calls
        # /api/load-model. The pet still wants /api/health to answer 200
        # in the meantime so the bubble doesn't show a permanent error.
        if initial_model and Path(initial_model).exists():
            try:
                await server.start()
                startup_error = None
            except Exception as exc:
                startup_error = str(exc)
                log.exception("initial llama-server start failed: %s", exc)
        else:
            log.info("model not present at startup; waiting for /api/load-model")
        bridge.post("idle", title="Nyx")
        try:
            yield
        finally:
            bridge.post("sleeping")
            try:
                await whisper.stop()
                await server.stop()
            finally:
                bridge.close()

    app = FastAPI(title="MiniCPM Sidecar Gateway", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Model roots used by /api/models — honour the env override the
    # Electron host sets to <userData>/models/ in packaged mode.
    env_root = os.environ.get("MINICPM_MODEL_DIR")
    extra_roots: List[Path] = []
    if env_root:
        extra_roots.append(Path(env_root))
    if initial_model:
        extra_roots.append(Path(initial_model).expanduser().resolve().parent)
    extra_roots.extend(_default_model_roots())

    def _get_active_model_path() -> Path:
        if server.model_path:
            return server.model_path
        if initial_model:
            return Path(initial_model)
        # Fall back to the first discovered gguf so /api/update-check
        # always has *some* anchor to compare against.
        items = discover_models(extra_roots)
        if items:
            return Path(items[0]["path"])
        # Last resort: synthesise a stub path so updater code can still
        # compute target_dir for download staging.
        return (extra_roots[0] if extra_roots else Path.cwd()) / "minicpm.gguf"

    updater = ModelUpdater(_get_active_model_path(), source=update_source)

    # Push-to-talk speech-to-text. Lazy: the whisper model is downloaded
    # and whisper-server spawned only on the first /api/stt/prepare.
    whisper_root = Path(env_root) if env_root else (
        Path(initial_model).expanduser().resolve().parent if initial_model else None
    )
    whisper = WhisperServer(model_root=whisper_root, threads=threads)
    # Call briefs (plan C spike): chat-like requests hold the gate so brief
    # extraction yields to them.
    gate = ChatGate()
    app.add_middleware(ChatGateMiddleware, gate=gate, paths=GATED_PATHS)
    register_brief(app, server=server, gate=gate, model_root=whisper_root, cloud=engine, gateway_token=gateway_token)

    # ─── Health / introspection ────────────────────────────────────────

    @app.get("/api/health")
    async def health():
        sub_health = await server.health()
        backend = detect_backend()
        adapter = state["current_adapter"]
        current = backend.get("current") or backend["recommended"]
        return {
            "ok": True,
            "alive": server.alive,
            "backend": "llama.cpp",
            "accel": current,
            "device": current,  # alias used by older Electron code paths
            "dtype": "gguf",
            "model_dir": str(server.model_path) if server.model_path else None,
            "model_name": server.model_path.name if server.model_path else None,
            "adapter": str(adapter) if adapter else None,
            "persona": _persona_for(adapter) if adapter else "default",
            "llama_server": sub_health,
            "port": server.port,
            "startup_error": startup_error,
            "cloud": engine.status(),
        }

    # ─── Claude (cloud engine) ─────────────────────────────────────────
    # The host pushes the owner's settings here and proves itself with the per-run
    # X-Nyx-Token. The request's origin is never consulted: any web page can reach this port.

    @app.post("/api/cloud/config")
    async def cloud_config(request: Request):
        body = await _cloud_body(request, gateway_token, CloudConfigRequest)
        if isinstance(body, JSONResponse):
            return body
        engine.configure(enabled=body.enabled, api_key=body.api_key, model=body.model, proxy=body.proxy)
        return {"ok": True, "status": engine.status()}

    @app.get("/api/cloud/status")
    async def cloud_status():
        return engine.status()

    @app.get("/api/cloud/proof")
    async def cloud_proof(request: Request):
        # Unauthenticated by design: it proves this port holds the run's token, so the host's cloud code
        # can tell the gateway from an impostor before it sends the key or its own token-carrying calls.
        # The answer is a keyed hash of the caller's nonce; it reveals neither the token nor anything
        # about the key. Bodies are built by hand and never echo the nonce.
        if not gateway_token:
            return JSONResponse({"error": "no gateway token"}, status_code=503)
        nonce = request.query_params.get("nonce") or ""
        if not _PROOF_NONCE.fullmatch(nonce):
            return JSONResponse({"error": "nonce must be 16 to 64 hex characters"}, status_code=400)
        return {"proof": gateway_proof(gateway_token, nonce)}

    @app.post("/api/cloud/test")
    async def cloud_test(request: Request):
        body = await _cloud_body(request, gateway_token, CloudTestRequest)
        if isinstance(body, JSONResponse):
            return body
        try:
            models = await engine.list_models(api_key=body.api_key, proxy=body.proxy)
        except CloudUnavailable as exc:
            # Only the fixed sentence and reason leave here. The failure is not passed to
            # note_failure: a candidate key must not change the saved config's state.
            return {"ok": False, "code": exc.reason, "message": exc.args[0]}
        return {"ok": True, "models": models}

    @app.get("/api/devices")
    def list_devices():
        info = detect_backend()
        return info

    @app.post("/api/set-device")
    async def set_device(payload: dict):
        device = str(payload.get("device") or "").strip().lower()
        if device not in ("metal", "cuda", "cpu", "vulkan", "mps", "auto", ""):
            return JSONResponse({"error": f"unknown device: {device!r}"}, status_code=400)
        # "mps" is the legacy name for Apple Silicon; transparently map
        # to metal for consistency with llama.cpp terminology.
        if device == "mps":
            device = "metal"
        if device == "vulkan" and platform.system() != "Windows":
            return JSONResponse(
                {"error": "vulkan backend is only configurable on Windows"},
                status_code=400,
            )
        if device:
            os.environ["MINICPM_DEVICE"] = device
        else:
            os.environ.pop("MINICPM_DEVICE", None)
        return {"ok": True, "device": device or "auto", "note": "restart sidecar to take effect"}

    @app.get("/api/onboarding")
    def onboarding():
        path = server.model_path or _get_active_model_path()
        present = path.exists() if path else False
        adapter = state["current_adapter"]
        backend = detect_backend()
        return {
            "model_present": present,
            "model_dir": str(path) if path else None,
            "device": backend.get("current") or backend["recommended"],
            "dtype": "gguf",
            "adapter": str(adapter) if adapter else None,
            "persona": _persona_for(adapter) if adapter else "default",
            "stage_hint": "ready" if present else "model-download",
        }

    # ─── Model / adapter listing ───────────────────────────────────────

    @app.post("/api/recall")
    def recall(payload: dict):
        from .semantic import rank
        query, notes = payload.get('query'), payload.get('notes')
        if not (isinstance(query, str) and len(query) <= 512 and isinstance(notes, list)
                and 0 < len(notes) <= 12 and all(isinstance(s, str) and len(s) <= 200 for s in notes)):
            return JSONResponse({'error': 'Invalid memory input'}, status_code=400)
        try:
            return {'indices': rank(query, notes)}
        except (ImportError, OSError, RuntimeError):
            return JSONResponse({'error': 'Local embeddings unavailable'}, status_code=503)

    @app.post("/api/benchmark")
    async def benchmark():
        if not server.alive or not server.model_path:
            return JSONResponse({"error": "Load a model first"}, status_code=409)
        model = server.model_path.name
        start = time.perf_counter()
        result = await server.complete_once(prompt="Count up from one: 1, 2, 3,", max_tokens=32)
        elapsed = time.perf_counter() - start
        tokens = result.get("tokens_predicted", 0)
        if not tokens:
            return JSONResponse({"error": "No generated tokens"}, status_code=502)
        return {"model": model, "ms": round(1000 * elapsed), "tokens": tokens,
                "rate": round(tokens / elapsed, 1), "device": server.device}

    @app.get("/api/models")
    def list_models():
        items = discover_models(extra_roots)
        current = str(server.model_path) if server.model_path else None
        return {
            "items": items,
            "current": current,
            "current_name": server.model_path.name if server.model_path else None,
        }

    @app.post("/api/load-model")
    async def load_model(payload: dict):
        nonlocal startup_error
        path = str(payload.get("path") or "").strip()
        if not path:
            return JSONResponse({"error": "path is required"}, status_code=400)
        target = Path(path).expanduser().resolve()
        if not target.is_file() or target.suffix.lower() != ".gguf":
            return JSONResponse({"error": f"not a .gguf file: {target}"}, status_code=400)
        bridge.post("working", event="LoadModel", title=f"Loading {target.name}")
        try:
            await server.swap_model(target)
            updater.local_model_path = target
            startup_error = None
        except Exception as exc:
            startup_error = str(exc)
            bridge.post("error")
            return JSONResponse({"error": str(exc)}, status_code=500)
        bridge.post("idle")
        return {"ok": True, "model_dir": str(target), "model_name": target.name}

    def _scan_adapters() -> List[dict]:
        # Re-resolve the root each call so Settings → "open adapter dir"
        # → drop new .gguf → "refresh" picks up files added at runtime
        # without restarting the sidecar. Also re-read the manifest
        # mirror on every call so rename / upload mutations show up in
        # the next /api/adapters response without any explicit refresh
        # ping from Electron.
        root = _resolve_adapter_root(server.model_path)
        if not root:
            return []
        items = discover_adapters([root])
        manifest = read_adapter_manifest(root)
        by_path = _manifest_by_resolved_path(manifest)
        for item in items:
            try:
                key = Path(item["path"]).expanduser().resolve()
            except Exception:
                continue
            entry = by_path.get(key)
            if not entry:
                continue
            # Only surface the product-layer fields; gateway's persona
            # slug already on `item` wins by default but a manifest
            # override (user typed their own) takes precedence.
            if isinstance(entry.get("displayName"), str) and entry["displayName"].strip():
                item["displayName"] = entry["displayName"].strip()
            if isinstance(entry.get("aliases"), list):
                item["aliases"] = [str(a).strip() for a in entry["aliases"] if str(a).strip()]
            if isinstance(entry.get("source"), str):
                item["source"] = entry["source"]
            if isinstance(entry.get("id"), str):
                item["id"] = entry["id"]
            if isinstance(entry.get("persona"), str) and entry["persona"].strip():
                item["persona"] = entry["persona"].strip()
        return items

    @app.get("/api/adapters")
    def list_adapters():
        items = _scan_adapters()
        current = state["current_adapter"]
        return {
            "items": items,
            "current": str(current) if current else None,
            "current_name": current.name if current else None,
            "adapter_dir": str(_resolve_adapter_root(server.model_path) or ""),
        }

    @app.post("/api/load-adapter")
    async def load_adapter(payload: dict):
        raw = payload.get("path")
        # path = null  →  deactivate any LoRA (back to base model)
        if raw is None or (isinstance(raw, str) and not raw.strip()):
            # If llama-server was booted with `--lora <something>`, a
            # per-request `lora: []` is enough to force base output on
            # modern llama.cpp. We still respawn with no `--lora` here
            # so switching back to Base releases the adapter weights too.
            if server.adapter_paths:
                bridge.post("working", event="UnloadAdapter", title="Unloading LoRA")
                try:
                    await server.reload_adapters([])
                except Exception as exc:
                    bridge.post("error")
                    return JSONResponse({"error": str(exc)}, status_code=500)
                bridge.post("idle")
            state["current_adapter"] = None
            return {"ok": True, "adapter": None, "persona": "default"}

        target = Path(str(raw)).expanduser()
        try:
            target = target.resolve(strict=True)
        except FileNotFoundError:
            return JSONResponse(
                {"error": f"adapter file not found: {target}"},
                status_code=400,
            )
        if target.suffix.lower() != ".gguf":
            return JSONResponse(
                {"error": f"not a .gguf adapter: {target}"},
                status_code=400,
            )

        # If the requested adapter isn't currently `--lora`-loaded,
        # restart llama-server so that ONLY this adapter is loaded.
        # We deliberately don't keep a growing list of preloaded LoRAs
        # in memory — that was the old behaviour, and it meant any
        # third-party `.gguf` on disk silently rode along whether the
        # user wanted it or not. The user pays one sidecar restart
        # (~3-4s) per LoRA switch, which matches the cost of switching
        # base models and is the only honest way to keep memory tight.
        if server.adapter_id_for(target) is None:
            bridge.post("working", event="LoadAdapter", title=f"Loading {target.name}")
            try:
                await server.reload_adapters([target])
            except Exception as exc:
                bridge.post("error")
                return JSONResponse({"error": str(exc)}, status_code=500)
            bridge.post("idle")
            if server.adapter_id_for(target) is None:
                return JSONResponse(
                    {"error": f"llama-server refused adapter: {target}"},
                    status_code=500,
                )

        state["current_adapter"] = target
        return {
            "ok": True,
            "adapter": str(target),
            "persona": _persona_for(target),
        }

    @app.post("/api/classify")
    def classify_endpoint(payload: dict):
        return JSONResponse(
            {"error": "/api/classify not implemented for llama.cpp backend yet"},
            status_code=501,
        )

    # ─── Updater ───────────────────────────────────────────────────────

    @app.get("/api/update-check")
    async def update_check():
        updater.local_model_path = server.model_path or _get_active_model_path()
        return await asyncio.to_thread(updater.check)

    @app.post("/api/update-apply")
    async def update_apply():
        nonlocal startup_error
        updater.local_model_path = server.model_path or _get_active_model_path()

        async def stream():
            nonlocal startup_error
            queue: asyncio.Queue = asyncio.Queue()
            sentinel = object()
            loop = asyncio.get_running_loop()

            def producer():
                try:
                    for ev in updater.apply():
                        loop.call_soon_threadsafe(queue.put_nowait, ev)
                finally:
                    loop.call_soon_threadsafe(queue.put_nowait, sentinel)

            import threading as _t
            _t.Thread(target=producer, daemon=True).start()

            bridge.post("working", event="UpdateApply", title="Updating model")
            try:
                while True:
                    ev = await queue.get()
                    if ev is sentinel:
                        break
                    yield _sse(ev)
                    if ev.get("phase") == "complete":
                        try:
                            # Restart llama-server against the (potentially
                            # renamed) gguf so the new weights take effect
                            # without a full sidecar restart.
                            items = discover_models(extra_roots)
                            if items:
                                target = Path(items[0]["path"])
                                await server.swap_model(target)
                                updater.local_model_path = target
                                startup_error = None
                                yield _sse({"phase": "reloaded", "model": str(target)})
                        except Exception as exc:
                            startup_error = str(exc)
                            yield _sse({"phase": "reload-error", "message": str(exc)})
            finally:
                bridge.post("idle")

        return StreamingResponse(stream(), media_type="text/event-stream")

    # ─── Chat ──────────────────────────────────────────────────────────

    @app.post("/api/warmup")
    async def warmup():
        if not server.alive:
            return JSONResponse({"ok": False, "error": "llama-server not running"}, status_code=503)
        t0 = time.time()
        try:
            await server.complete_once(prompt=" ", max_tokens=1)
            return {"ok": True, "elapsed_ms": int((time.time() - t0) * 1000)}
        except Exception as exc:
            return JSONResponse({"ok": False, "error": str(exc)}, status_code=500)

    def _lora_arr_for(req: ChatRequest) -> Optional[List[dict]]:
        """Compute the per-request `lora` array.

        - disable_adapter=true  → []   (force base for this request)
        - active adapter set    → [{id, scale: 1.0}]
        - no adapter active     → []   (force base)

        Sending an empty list is intentionally explicit: llama.cpp
        treats adapters omitted from a per-request `lora` list as scale
        0.0, so base chat never depends on whatever global adapter scale
        the server happened to inherit at startup.
        """
        if req.disable_adapter:
            return []
        current = state["current_adapter"]
        if not current:
            return []
        idx = server.adapter_id_for(current)
        if idx is None:
            # State got out of sync (e.g. sidecar restarted without
            # re-registering this path). Fail open to base rather than
            # 500 — the user will notice the persona is gone and can
            # re-select from Settings.
            log.warning("active adapter %s missing from llama-server index", current)
            return []
        return [{"id": idx, "scale": 1.0}]

    @app.post("/api/chat")
    async def chat(req: ChatRequest, request: Request):
        if not req.messages:
            return JSONResponse({"error": "messages is empty"}, status_code=400)
        # Claude answers every request that carries the gateway token while it is healthy, a silent one included (narration,
        # the persona classifier): silent only keeps the pet still and leaves out the identity line.
        # The route, the model the chat header will name and the config generation are read together, with no
        # await between them, so they describe one config even if the owner saves new settings a moment later.
        claude: Optional[_ClaudeRoute] = None
        if engine.ready() and token_ok(request.headers.get("x-nyx-token"), gateway_token):
            claude = _ClaudeRoute(model=engine.status()["model"], label=engine.label(), generation=engine.generation)
        last = req.messages[-1]
        if not req.silent and last.role == "user" and IDENTITY_QUESTION.fullmatch(last.content.strip()):
            answer = IDENTITY if claude is None else IDENTITY_CLOUD.format(label=claude.label)
            meta = {"engine": "local"} if claude is None else claude.meta()
            if req.stream:
                return StreamingResponse(iter([
                    _sse({"event": "start", **meta}),
                    _sse({"event": "delta", "content": answer}),
                    _sse({"event": "end"}),
                ]), media_type="text/event-stream")
            return JSONResponse({"content": answer, "thinking": None, **meta})
        # With Claude as the route the local model may be down: Claude is still tried first.
        if claude is None and not server.alive:
            return JSONResponse(
                {"error": "llama-server not running — open Onboarding to download the model"},
                status_code=503,
            )
        lora_arr = _lora_arr_for(req)
        if req.stream:
            return StreamingResponse(
                _stream_chat(server, bridge, engine, req, claude=claude, lora=lora_arr),
                media_type="text/event-stream",
            )
        try:
            return JSONResponse(await _blocking_chat(server, bridge, engine, req, claude=claude, lora=lora_arr))
        except _ChatUnavailable as exc:
            return JSONResponse({"error": exc.args[0]}, status_code=503)
        except CloudUnavailable as exc:  # Claude cut the reply short: a blocking caller gets no partial text
            return JSONResponse({"error": exc.args[0]}, status_code=502)

    # ─── Push-to-talk (experimental) ───────────────────────────────────

    @app.get("/api/stt/status")
    def stt_status():
        return whisper.info()

    @app.post("/api/stt/prepare")
    async def stt_prepare():
        info = await whisper.prepare()
        return JSONResponse(info, status_code=200 if info["status"] == "ready" else 503)

    @app.post("/api/transcribe")
    async def transcribe(request: Request):
        wav = await request.body()
        if not wav:
            return JSONResponse({"error": "empty audio"}, status_code=400)
        if len(wav) > MAX_CLIP_BYTES:
            return JSONResponse({"error": "audio clip too long"}, status_code=413)
        if wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
            return JSONResponse({"error": "expected a WAV file"}, status_code=415)
        language = request.query_params.get("language") or None
        t0 = time.time()
        try:
            text = await whisper.transcribe(wav, language=language)
        except Exception as exc:
            log.warning("transcribe failed: %s", exc)
            return JSONResponse({"error": str(exc)}, status_code=503)
        return {"text": text, "elapsed_ms": int((time.time() - t0) * 1000)}

    @app.post("/api/state")
    def manual_state(payload: dict):
        state = str(payload.get("state") or "idle")
        bridge.post(state, event=payload.get("event"))
        return {"ok": True}

    @app.get("/")
    def index():
        return JSONResponse({
            "ok": True,
            "note": "MiniCPM sidecar gateway (llama.cpp backend)",
            "endpoints": [
                "/api/health", "/api/chat", "/api/warmup",
                "/api/models", "/api/load-model",
                "/api/devices", "/api/set-device", "/api/onboarding",
                "/api/update-check", "/api/update-apply",
                "/api/adapters", "/api/load-adapter", "/api/classify",
                "/api/state", "/api/stt/status", "/api/stt/prepare",
                "/api/transcribe",
            ],
        })

    return app


# ── Chat plumbing ───────────────────────────────────────────────────────────


# Shown when Claude fails and there is no local model to fall back to. Fixed text, like every cloud message.
CLAUDE_AND_LOCAL_DOWN = "Claude is unavailable and the local model is not running"


class _ChatUnavailable(Exception):
    """Neither engine can answer. `args[0]` is a fixed sentence, safe to show."""


@dataclass(frozen=True)
class _ClaudeRoute:
    """Claude as the route for one request, and what the reply must keep if the settings change meanwhile."""

    model: str
    label: str
    generation: int

    def meta(self) -> dict:
        return {"engine": "claude", "model": self.model}


async def _await_start(stream: AsyncGenerator, claude: _ClaudeRoute) -> Optional[CloudUnavailable]:
    """Wait for Claude's start marker, the API accepting the request. None once it came, else why not.

    Only the marker has a deadline. Once the response has started a model may think as long as it likes
    before its first text, and that is not a failure. A failure made here is stamped with the config
    generation the request started under, so a stale one cannot start a cooldown after a reconfigure.
    """
    try:
        await asyncio.wait_for(stream.__anext__(), cloud_module.FIRST_EVENT_TIMEOUT_S)
    except StopAsyncIteration:  # ended without saying anything
        failure = CloudUnavailable("request")
    except asyncio.TimeoutError:
        failure = CloudUnavailable("timeout")
    except CloudUnavailable as exc:  # already stamped by the engine
        return exc
    else:
        return None
    failure.generation = claude.generation
    return failure


async def _route_chat(
    server: LlamaServer,
    engine: CloudEngine,
    req: ChatRequest,
    *,
    claude: Optional[_ClaudeRoute],
    lora: Optional[List[dict]],
) -> AsyncGenerator[tuple[str, Any], None]:
    """Answer from Claude when `claude` is set, else (or when it fails early) from llama-server.

    Yields `("engine", {...})` first, then `("content" | "reasoning", text)` pieces. The announcement is
    `{"engine": "claude", "model": ...}` or `{"engine": "local"}`, which carries `"fallback": <reason>` after Claude
    failed. If Claude fails after announcing itself but before any piece, a second announcement follows for the
    local model. Raises CloudUnavailable when Claude fails after a piece went out (the reply is cut, nothing
    falls back, no cooldown starts) and _ChatUnavailable when Claude fails and llama-server is not running.
    """
    fallback: Optional[str] = None
    if claude is not None:
        stream = engine.stream_chat(
            system=_system_prompt(req, IDENTITY_CLOUD.format(label=claude.label)),
            messages=[_claude_message(m) for m in req.messages],
            thinking=bool(req.thinking),
        )
        delivered = False
        try:
            failure = await _await_start(stream, claude)
            if failure is None:
                get_logger().info("chat answered by claude (%s%s)", claude.model, ", silent" if req.silent else "")
                yield "engine", claude.meta()
                try:
                    async for item in stream:
                        delivered = True
                        yield item
                except CloudUnavailable as exc:
                    failure = exc
                else:
                    if delivered:
                        return
                    # Thinking used up the token budget, or the stream was cut: nothing to show.
                    failure = CloudUnavailable("request")
                    failure.generation = claude.generation
                if delivered:
                    raise failure
        finally:
            await stream.aclose()
        engine.note_failure(failure)  # only the very object caught here carries the generation stamp
        fallback = failure.reason
        get_logger().info("claude failed before replying (%s); answering from the local model", fallback)
        if not server.alive:
            raise _ChatUnavailable(CLAUDE_AND_LOCAL_DOWN)

    meta: dict = {"engine": "local"}
    if fallback:
        meta["fallback"] = fallback
    tags = ([f"fallback: {fallback}"] if fallback else []) + (["silent"] if req.silent else [])
    get_logger().info("chat answered by local%s", f" ({', '.join(tags)})" if tags else "")
    yield "engine", meta
    async for item in server.stream_chat(
        messages=_build_messages(req),
        max_tokens=_effective_max_new_tokens(req),
        temperature=max(0.0, float(req.temperature)),
        top_p=float(req.top_p),
        top_k=int(req.top_k),
        repetition_penalty=float(req.repetition_penalty),
        enable_thinking=bool(req.thinking),
        lora=lora,
    ):
        yield item


async def _stream_chat(
    server: LlamaServer,
    bridge: ClawdBridge,
    engine: CloudEngine,
    req: ChatRequest,
    *,
    claude: Optional[_ClaudeRoute] = None,
    lora: Optional[List[dict]] = None,
) -> AsyncGenerator[bytes, None]:
    if not req.silent:
        bridge.new_session()
        bridge.post("thinking")

    routed = _route_chat(server, engine, req, claude=claude, lora=lora)
    started = False
    last_pet_ping = time.time()
    # ThinkBlockFilter is the safety net: when llama-server *doesn't*
    # pre-split reasoning into reasoning_content (e.g. running against
    # a non-MiniCPM5 GGUF, or with --jinja off), <think> tags may leak
    # into the content stream. We still want to route them to the right
    # event in that case, so we run the filter only over content chunks.
    think_filter = ThinkBlockFilter(expose=req.thinking, start_inside=False)

    try:
        async for kind, piece in routed:
            if kind == "engine":
                # The first announcement is the reply's `start`. A later one means Claude failed
                # before saying anything and the local model took over.
                yield _sse({"event": "engine" if started else "start", **piece})
                if not started and not req.silent:
                    bridge.post("working")
                started = True
            elif kind == "reasoning":
                # llama.cpp already split <think>...</think> for us.
                # Surface it as "think" when the caller asked for it,
                # otherwise drop silently.
                if req.thinking:
                    yield _sse({"event": "think", "content": piece})
            else:  # "content"
                for ev in think_filter.feed(piece):
                    yield _sse(ev)
            now = time.time()
            if now - last_pet_ping > 6.0:
                if not req.silent:
                    bridge.post("working")
                last_pet_ping = now
    except asyncio.CancelledError:
        if not req.silent:
            bridge.post("attention")
        raise
    except (CloudUnavailable, _ChatUnavailable) as exc:
        # Fixed sentences. The engine logged the reason already, and the exception text must not be logged
        # with a traceback: it has passed through the Anthropic SDK.
        if not req.silent:
            bridge.post("error")
        yield _sse({"event": "error", "message": exc.args[0]})
        return
    except Exception as exc:
        get_logger().exception("chat stream error: %s", exc)
        if not req.silent:
            bridge.post("error")
        yield _sse({"event": "error", "message": str(exc)})
        return
    finally:
        await routed.aclose()  # also ends Claude's stream when the client went away mid-reply
        for ev in think_filter.flush():
            yield _sse(ev)

    yield _sse({"event": "end"})
    if not req.silent:
        bridge.post("attention")


async def _blocking_chat(
    server: LlamaServer,
    bridge: ClawdBridge,
    engine: CloudEngine,
    req: ChatRequest,
    *,
    claude: Optional[_ClaudeRoute] = None,
    lora: Optional[List[dict]] = None,
) -> dict:
    if not req.silent:
        bridge.new_session()
        bridge.post("thinking")
    think_filter = ThinkBlockFilter(expose=req.thinking, start_inside=False)
    content_parts: list[str] = []
    think_parts: list[str] = []
    meta: dict = {}
    if not req.silent:
        bridge.post("working")
    routed = _route_chat(server, engine, req, claude=claude, lora=lora)
    try:
        async for kind, piece in routed:
            if kind == "engine":
                meta = piece  # the last announcement names the engine that answered
            elif kind == "reasoning":
                think_parts.append(piece)
            else:
                for ev in think_filter.feed(piece):
                    (think_parts if ev["event"] == "think" else content_parts).append(ev["content"])
        for ev in think_filter.flush():
            (think_parts if ev["event"] == "think" else content_parts).append(ev["content"])
    finally:
        await routed.aclose()
        if not req.silent:
            bridge.post("attention")
    return {
        "content": "".join(content_parts),
        "thinking": "".join(think_parts) if req.thinking else None,
        **meta,
    }


def _system_prompt(req: ChatRequest, identity: str) -> str:
    system = req.system or ""
    if not req.silent:
        system = (f"Your name is Nyx. When asked about your identity, answer exactly: {identity}\n" + system).strip()
    return system


def _claude_message(m: ChatMessage) -> dict:
    """A message as Claude gets it: the local route's `role` and `content`, plus the picture a snip carried."""
    out: dict[str, Any] = {"role": m.role, "content": m.content}
    if m.images:
        out["images"] = [{"media_type": i.media_type, "data": i.data} for i in m.images]
    return out


def _build_messages(req: ChatRequest, identity: str = IDENTITY) -> list[dict]:
    out: list[dict] = []
    system = _system_prompt(req, identity)
    if system:
        out.append({"role": "system", "content": system})
    for m in req.messages:
        out.append({"role": m.role, "content": m.content})
    return out


def _sse(payload: dict) -> bytes:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8")
