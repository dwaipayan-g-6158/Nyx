# Claude as the first-choice engine: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner add an Anthropic API key and pick a Claude model in Settings; the new chat window then answers with Claude first and falls back to the local model when Claude cannot answer.

**Architecture:** A new gateway module (`gateway/cloud.py`) owns the Claude client, health state and fallback rules; `/api/chat` picks Claude or llama-server per request and emits the same SSE events plus engine fields. The host generates a per-run gateway token, keeps the key in an encrypted vault file, and pushes the config to the gateway whenever it changes or the sidecar (re)starts. nyx-ui gets a Claude group in Settings and an engine chip in the chat header.

**Tech Stack:** Python 3.11 (FastAPI, pytest-asyncio, official `anthropic` SDK), Electron/Node (`node:test` suites under `clawd-on-desk/test`), React + vitest in `clawd-on-desk/nyx-ui`.

**Spec:** `docs/superpowers/specs/2026-12-18-claude-cloud-engine-design.md`

## Global Constraints

- Branch `feat/claude-cloud-engine` off `main`. Commit messages are one plain imperative sentence, no type prefix, no Co-Authored-By trailer. Never force-push.
- Never touch `%APPDATA%\nyx` (the owner's real profile). Run the app only through `nyx-dev start`. Do not run `nyx-dev install` unless the owner asks.
- In this plan `nyx-dev` = `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1` from the repo root. Gateway tests: `uv run pytest -q` in `minicpm-sidecar`. Host tests: `npm test` in `clawd-on-desk` (it runs `test/run-tests.js`); one file: `node --test test/<file>`. nyx-ui: `npm --prefix clawd-on-desk/nyx-ui test` plus its typecheck and build scripts (see its `package.json`).
- Gateway stays dependency-light: the only new dependency is `anthropic`, imported lazily (never at module import time). Keep `.ps1` files ASCII.
- Claude requests send no `temperature`, `top_p`, `top_k`, prefill or `budget_tokens`, and only text history (no thinking blocks). Model ids are exact: `claude-haiku-5-5`, `claude-sonnet-5-5` (default), `claude-opus-5-5`, `claude-fable-5-2`.
- Constants in `gateway/cloud.py`: `FIRST_EVENT_TIMEOUT_S = 10.0`, `COOLDOWN_S = 30.0`, `CLOUD_MAX_TOKENS = 4096`, `CLOUD_MAX_TOKENS_THINKING = 8192`.
- The key lives only in `<userData>/nyx-cloud.dat` (encrypted) and gateway memory. It never appears in prefs, logs, `/api/health`, `/api/cloud/status`, error text, or any value returned to a renderer (only a last-4 hint).
- `silent: true` requests (narration, palette-command classification), call briefs, `/api/classify` and the classic chat window never use Claude. Claude is used, and `/api/cloud/config` and `/api/cloud/test` are accepted, only with the correct `X-Nyx-Token` header (compare with `hmac.compare_digest`); the origin of the request is irrelevant and never trusted.
- Settings writes go through `settingsController` (`applyUpdate`). New host domain files follow `src/nyx-ui-<name>.js` and are listed in `CONVENTION_DOMAINS`.
- UI copy is English only (`nyx-ui/src/i18n/en.ts`).

## Review Focus

1. The key leaks into a log line, health or status JSON, a DOM node, or an error message (including text echoed by Anthropic). Expected: never. Pinned in Tasks 2, 3 and 6, 7.
2. A web page calls `/api/chat` or `/api/cloud/config` with any Origin (including `null` from a sandboxed iframe) and no token. Expected: chat answers locally, config gets 403. Pinned in Tasks 1, 3 and 4.
3. History that starts with an assistant turn, repeats a role, or has empty turns. Expected: a valid Anthropic payload, never a 400 that forces a fallback. Pinned in Task 1.
4. Offline or black-holed network, and a slow-thinking model. Expected: no response within 10 s falls back to local and skips Claude for 30 s; a response that starts but thinks longer than 10 s before its first text is not a failure. Pinned in Tasks 2 and 4.
5. Claude dies mid-reply, or settings change mid-reply. Expected: partial text kept, one error event, next message tries Claude again; a running reply keeps the model it started with; a failure after the response starts but before any text falls back with an `engine` event. Pinned in Tasks 2 and 4.
6. Claude's token ceiling is not the local 512 to 768 (thinking would eat it). Pinned in Tasks 2 and 4.

---

### Task 0: Branch and docs

**Files:** the spec above and this plan (written, uncommitted on `main`).

- [ ] **Step 1:** `git switch -c feat/claude-cloud-engine` (the two untracked docs come along).
- [ ] **Step 2:** `git add -- docs/superpowers/specs/2026-12-18-claude-cloud-engine-design.md docs/superpowers/plans/2026-12-18-claude-cloud-engine.md`, then `git commit -m "Add the design and plan for Claude as the first-choice engine" -- <the two paths>`.

### Task 1: SDK dependency and pure gateway helpers

**Files:**
- Modify: `minicpm-sidecar/pyproject.toml`, `minicpm-sidecar/uv.lock`
- Create: `minicpm-sidecar/gateway/cloud.py` (helpers and constants only in this task), `minicpm-sidecar/tests/_cloud_fakes.py`
- Test: `minicpm-sidecar/tests/test_cloud_helpers.py`

**Interfaces:**
- Produces (`gateway/cloud.py`):
```python
DEFAULT_MODEL = "claude-sonnet-5-5"
EFFORT_MODELS = frozenset({"claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2"})
FIRST_EVENT_TIMEOUT_S, COOLDOWN_S, CLOUD_MAX_TOKENS, CLOUD_MAX_TOKENS_THINKING   # values in Global Constraints
class CloudUnavailable(Exception):
    reason: str      # "auth"|"billing"|"model"|"sdk"|"network"|"timeout"|"rate_limit"|"overloaded"|"server"|"refused"|"request"
    sticky: bool     # auth, billing, model, sdk: stays off until reconfigured
    cooldown: bool   # network, timeout, rate_limit, overloaded, server
def classify(exc: BaseException) -> CloudUnavailable      # imports anthropic lazily; ImportError -> reason "sdk"
def to_anthropic(system: str, messages: list[dict]) -> tuple[str, list[dict]]
def token_ok(header: str | None, expected: str | None) -> bool   # constant-time; False when either is missing/empty
```
- `tests/_cloud_fakes.py` produces `sdk_error(status: int)`, `sdk_connection_error()`, `sdk_timeout_error()`, built by running a real `AsyncAnthropic` against a mock transport (use the HTTP package `anthropic` itself imports; the 1.x SDK may use `httpx2`), so `classify` is tested against real SDK exception classes.

- [ ] **Step 1: Add the dependency.** Read `minicpm-sidecar/CLAUDE.md`. In `minicpm-sidecar` run `uv add anthropic` (stays on Python 3.11). Check `git diff pyproject.toml` shows only that dependency and `uv run python -c "import anthropic; print(anthropic.__version__)"` works.
- [ ] **Step 2: Write `test_cloud_helpers.py` (fails: no module).** Cases:
  - `test_to_anthropic_merges_and_drops`: `to_anthropic("S", [assistant "hi", user "a", user "b", assistant "", assistant "c"])` == `("S", [{"role":"user","content":"a\n\nb"},{"role":"assistant","content":"c"}])`.
  - `test_to_anthropic_folds_system_messages`: a `system` entry in `messages` is appended to `system` joined by `"\n\n"`.
  - `test_to_anthropic_without_user_turn_raises`: only assistant or empty turns raises `ValueError`.
  - `test_token_ok`: `("abc","abc")` True; `(None,"abc")`, `("abd","abc")`, `("","")`, `("abc",None)` False.
  - `test_classify_table` (parametrised): 401→auth sticky; 403→auth sticky; 402→billing sticky; 404→model sticky; 429→rate_limit cooldown; 529→overloaded cooldown; 500→server cooldown; connection error→network cooldown; timeout→timeout cooldown; 400→request (neither flag). `classify(CloudUnavailable(...))` returns it unchanged. `exc.args[0]` is a fixed sentence per reason and never contains SDK text.
  - `test_classify_without_sdk`: with `sys.modules["anthropic"] = None` (monkeypatch) any exception classifies as reason `sdk`, sticky; `import gateway.cloud` still works.
- [ ] **Step 3: Run** `uv run pytest tests/test_cloud_helpers.py -q`. Expected: FAIL (ImportError).
- [ ] **Step 4: Implement the helpers.** No top-level `import anthropic` anywhere in `gateway/cloud.py`.
- [ ] **Step 5: Run the file, then `uv run pytest -q`.** Expected: PASS, no regressions.
- [ ] **Step 6: Commit** `minicpm-sidecar/pyproject.toml uv.lock gateway/cloud.py tests/_cloud_fakes.py tests/test_cloud_helpers.py`; message "Add the Anthropic SDK and the pure helpers for Claude routing".

### Task 2: CloudEngine (config, state, streaming, model list)

**Files:** Modify: `gateway/cloud.py`. Test: `tests/test_cloud_engine.py`.

**Interfaces:**
- Consumes: Task 1.
- Produces:
```python
class CloudEngine:
    def __init__(self, *, clock=time.monotonic, client_factory=None): ...   # client_factory(api_key, proxy) -> AsyncAnthropic-like
    def configure(self, *, enabled: bool, api_key: str | None, model: str, proxy: str | None) -> None  # clears cooldown and sticky state
    def status(self) -> dict    # {"enabled","configured","model","state","reason","retry_in_s"}; state in off|unconfigured|ready|cooldown|invalid_key|billing|bad_model|unavailable
    def ready(self) -> bool     # enabled and configured and state == "ready"
    def label(self) -> str      # "Claude Sonnet 5.5" style from MODEL_LABELS; falls back to the id
    def note_failure(self, failure: CloudUnavailable) -> None   # sticky -> state; cooldown -> COOLDOWN_S; "refused"/"request" change nothing
    async def stream_chat(self, *, system: str, messages: list[dict], thinking: bool) -> AsyncIterator[tuple[str, str]]
        # first item is ("start", "") when the API's message_start arrives; then ("content"|"reasoning", text)
    async def list_models(self, *, api_key: str, proxy: str | None) -> list[dict]   # [{"id","display_name"}], ids starting "claude-" only
```
Default `client_factory` imports `anthropic` lazily and builds `AsyncAnthropic(api_key=..., max_retries=0, timeout=anthropic.Timeout(60.0, connect=3.0))`, with `DefaultAsyncHttpxClient(proxy=proxy)` as `http_client` only when a proxy is given. `stream_chat` uses `max_tokens` = `CLOUD_MAX_TOKENS` (`CLOUD_MAX_TOKENS_THINKING` when `thinking`).

- [ ] **Step 1: Write `test_cloud_engine.py` with a fake client** (`client_factory` returns an object whose `messages.stream(**kw)` is an async context manager over scripted events; it records `kw`). Tests:
  - `test_start_marker_then_text`: events message_start, text_delta "Hel", "lo" give `[("start",""),("content","Hel"),("content","lo")]`; recorded kwargs have `model` == configured, `max_tokens == 4096`, `output_config == {"effort":"low"}`, no `thinking`, none of `temperature`, `top_p`, `top_k`.
  - `test_thinking_mode`: `thinking=True` gives `max_tokens == 8192`, `output_config {"effort":"high"}`, `thinking {"type":"adaptive","display":"summarized"}`; a thinking_delta yields `("reasoning", ...)`.
  - `test_unknown_model_omits_effort`: model `claude-opus-4-1` sends neither `output_config` nor `thinking` (`max_tokens` still set).
  - `test_refusal_before_text_raises_refused`: final `stop_reason == "refusal"` with no text yielded raises `CloudUnavailable` reason `refused`. A `max_tokens` stop reason just ends the stream normally.
  - `test_failure_states`: `note_failure` with a cooldown failure gives `status()["state"] == "cooldown"` and `ready()` False; advancing the injected clock `COOLDOWN_S` makes `ready()` True; an auth failure gives `invalid_key` and stays after 1000 s; `configure(...)` resets both; `refused` changes nothing.
  - `test_status_never_contains_key`: `"sk-ant-secret" not in json.dumps(engine.status())` after configuring with that key.
  - `test_running_stream_keeps_its_config`: call `configure(model="claude-opus-5-5")` after the first yielded chunk of a `claude-haiku-5-5` stream; the recorded request still says haiku.
  - `test_stream_errors_are_classified`: an exception from the fake becomes `CloudUnavailable` via `classify`, raised from `stream_chat`.
  - `test_list_models_filters`: only ids starting `claude-`, as `{"id","display_name"}`.
  - `test_key_not_logged` (`caplog` at DEBUG): after a streamed request and a failure, no log record contains the key.
- [ ] **Step 2: Run `uv run pytest tests/test_cloud_engine.py -q`.** Expected: FAIL.
- [ ] **Step 3: Implement `CloudEngine` and `MODEL_LABELS`.** Snapshot the config at the top of `stream_chat`. Iterate `async with client.messages.stream(...) as stream: async for event in stream`: `message_start` → yield the start marker; `content_block_delta` → map by `event.delta.type` (`text_delta`, `thinking_delta`). Read `stop_reason` from `await stream.get_final_message()`. Wrap every SDK exception with `classify` (`raise classify(exc) from exc`).
- [ ] **Step 4: Run the file, then the whole gateway suite.** Expected: PASS.
- [ ] **Step 5: Commit** `gateway/cloud.py tests/test_cloud_engine.py`; message "Add the Claude engine with cooldown, sticky key errors and thinking support".

### Task 3: Gateway cloud routes and health

**Files:** Modify: `gateway/server.py` (`build_app` at line 277, `/api/health` at ~404). Test: `tests/test_cloud_routes.py` (build the app as `tests/test_adapter_endpoints.py` does: `server_mod.build_app(initial_model=...)`).

**Interfaces:**
- Consumes: `CloudEngine`, `token_ok`, `DEFAULT_MODEL`.
- Produces:
  - `build_app(..., cloud: CloudEngine | None = None, gateway_token: str | None = None)`; the token defaults to `os.environ.get("NYX_GATEWAY_TOKEN")`, the engine to a new `CloudEngine()`.
  - `POST /api/cloud/config` body `{"enabled": bool, "api_key": str|null, "model": str, "proxy": str|null}` (pydantic `CloudConfigRequest`; `api_key` stripped; `model` matches `^claude-[a-z0-9-]{1,60}$`; `proxy` null or starts `http://` / `https://`). Returns `{"ok": true, "status": engine.status()}`. Full replace semantics. Needs a valid `X-Nyx-Token`, else 403 `{"error": "token required"}`.
  - `GET /api/cloud/status` returns `engine.status()` (no token needed; no secrets in it).
  - `POST /api/cloud/test` body `{"api_key": str, "proxy": str|null}`, token required; returns `{"ok": true, "models": [...]}` or `{"ok": false, "code": reason, "message": fixed sentence}` (HTTP 200).
  - `/api/health` gains `"cloud": engine.status()`.

- [ ] **Step 1: Write `test_cloud_routes.py`.** Tests: with the token, config then status shows `state "ready"`, and the key appears nowhere in any response body or in `/api/health`; `enabled false` gives `state "off"`; invalid `model` or `proxy` gives 422; config and test with no token, a wrong token, or `Origin: null` plus no token each give 403 and leave status unchanged; a gateway built with no token refuses config; `/api/cloud/test` with an engine whose `list_models` raises an auth failure returns `ok false, code "auth"` and the response text does not contain the key; success returns the filtered models.
- [ ] **Step 2: Run, expect FAIL.** Then implement the routes next to `/api/health`.
- [ ] **Step 3: Run the file and the gateway suite.** Expected: PASS.
- [ ] **Step 4: Commit** `gateway/server.py tests/test_cloud_routes.py`; message "Add the cloud config, status and test routes to the gateway".

### Task 4: Route chat through Claude with local fallback

**Files:** Modify: `gateway/server.py` (`chat` at ~738, `_stream_chat` ~821, `_blocking_chat` ~898, `_build_messages` ~941, `IDENTITY` at 37). Test: `tests/test_cloud_chat_routing.py`, extend `tests/test_nyx_identity.py`.

**Interfaces:**
- Consumes: Tasks 2 and 3.
- Produces: SSE `start` is `{"event":"start","engine":"claude","model":"<id>"}` or `{"event":"start","engine":"local"}` plus `"fallback":"<reason>"` when Claude was tried first and failed. When Claude fails after `start` but before any text reached the client, the gateway emits `{"event":"engine","engine":"local","fallback":"<reason>"}` and continues with llama-server. Blocking responses gain `"engine"` (and `"model"`/`"fallback"` likewise). `IDENTITY_CLOUD = "Nyx - your personal Desktop pet, powered by {label} while online and a local LLM otherwise."` is used for the canned identity answer and the `Your name is Nyx` system line whenever the route is Claude.
- Rules: a request is Claude-eligible when `not req.silent`, `engine.ready()` and `token_ok(request.headers.get("x-nyx-token"), gateway_token)`. Flow: (1) open the Claude stream and wait up to `FIRST_EVENT_TIMEOUT_S` for the `start` marker; a `CloudUnavailable`, a timeout (`timeout`, cooldown) or an empty stream calls `engine.note_failure`, closes the Claude iterator (`aclose()`) and serves the request from llama-server with `fallback` set. (2) After the marker, forward pieces with no further timeout. (3) A failure before the first content or reasoning piece reaches the client calls `note_failure` and switches to llama-server with an `engine` event. `refused` and `request` failures fall back without a cooldown. (4) A failure after a piece reached the client ends with one `error` event, no `end`, and no cooldown. If Claude is eligible but llama-server is not alive, Claude is still tried; if it fails the reply is the `error` event "Claude is unavailable and the local model is not running". Everything else behaves exactly as today, including the 503 when llama-server is down.
- Claude requests use `system` from `_build_messages` (with the cloud identity line), the request's messages, and `engine.stream_chat(system=..., messages=..., thinking=req.thinking)`; they ignore `max_new_tokens`, `temperature`, `top_p`, `top_k`, `repetition_penalty` and the LoRA settings.

- [ ] **Step 1: Write `test_cloud_chat_routing.py`** (fake `CloudEngine` scripted per test; fake llama server recording calls; token header `X-Nyx-Token`). Tests:
  - `test_claude_first`: ready engine and valid token → deltas from Claude, `start` has `engine "claude"` and the model, llama-server not called; the system string given to Claude contains "Your name is Nyx" and the `IDENTITY_CLOUD` text; with `max_new_tokens: 16` in the request the engine call is unaffected (`CLOUD_MAX_TOKENS` is used, asserted via the fake).
  - `test_no_token_or_wrong_token_stays_local` (header absent, wrong, plus `Origin: null` and `Origin: https://evil.example`): Claude never called, `start` is `engine "local"` with no `fallback`.
  - `test_silent_stays_local`.
  - `test_fallback_before_first_event` (parametrised: network failure; never-yielding fake with `FIRST_EVENT_TIMEOUT_S` patched to 0.05; empty stream): reply from local, `start` is `engine "local", fallback "<reason>"`, state `cooldown` for network and timeout.
  - `test_slow_first_text_is_not_a_failure`: marker immediately, first text after the patched timeout → Claude reply, no fallback, state still `ready`.
  - `test_failure_after_start_before_text`: marker then failure → events `start(claude)`, `engine(local, fallback)`, local deltas, `end`.
  - `test_midstream_failure`: Claude yields "Hel" then fails → `start`, `delta "Hel"`, one `error`, no `end`, state still `ready`, next request uses Claude.
  - `test_cooldown_skips_claude`: after one fallback the next request does not call Claude; after the injected clock moves `COOLDOWN_S` it does.
  - `test_refusal_falls_back_without_cooldown`.
  - `test_claude_down_and_local_down`: the `error` event text above.
  - `test_blocking_mode_reports_engine`: `stream false` returns `"engine"`.
  - `test_cloud_off_is_unchanged`: engine off → `start` has `engine "local"` and no `fallback`; 503 when llama is down.
  - In `test_nyx_identity.py`: the identity question under a ready engine with a valid token returns the `IDENTITY_CLOUD` text for the label; with the engine off, or without the token, the existing `IDENTITY`.
- [ ] **Step 2: Run, expect FAIL.** Step 3: implement. Make `chat` take `request: Request`. Put route selection in one helper that yields `("engine", dict)` items followed by `("content"|"reasoning", text)` items; `_stream_chat` turns the first `engine` item into `start` and later ones into `engine` events, and `_blocking_chat` keeps only the last. Keep the pet-bridge pings and `ThinkBlockFilter` handling as they are (Claude's reasoning pieces bypass the filter like llama's `reasoning` pieces).
- [ ] **Step 4: Run the new file, `test_nyx_identity.py`, then `uv run pytest -q`.** Expected: PASS.
- [ ] **Step 5: Commit** `gateway/server.py tests/test_cloud_chat_routing.py tests/test_nyx_identity.py`; message "Answer chat with Claude first and fall back to the local model".

### Task 5: Host key vault and preferences

**Files:**
- Create: `clawd-on-desk/src/nyx-cloud-key.js`
- Modify: `clawd-on-desk/src/prefs.js` (schema near `nyxCallBriefScope`, ~line 212)
- Test: `clawd-on-desk/test/nyx-cloud-key.test.js`, `clawd-on-desk/test/nyx-cloud-prefs.test.js`

**Interfaces:**
- Produces:
```js
createCloudKey({ dir, safeStorage, windows = process.platform === "win32", fs = require("node:fs") })
  -> { get(): string | null, set(key: string): void, clear(): void, hint(): string | null /* last 4 characters */ }
const KEY_FILE = "nyx-cloud.dat", KEY_PREFIX = "encrypted:cloud:v1:";
```
- Prefs: `nyxCloudEnabled` boolean default false; `nyxCloudModel` string default `"claude-sonnet-5-5"` validated by `/^claude-[a-z0-9-]{1,60}$/`.

- [ ] **Step 1: Write `nyx-cloud-key.test.js`** with the `fake` and `locked` safeStorage doubles from `test/nyx-store.test.js` (lines 12-13): set/get round trip; the file bytes do not contain `"sk-ant-"`; `hint()` is the last four characters; `set("not-a-key")` throws (valid = trimmed, starts `sk-ant-`, 20..300 chars, no whitespace) and writes nothing; `locked` throws `Secure storage unavailable` and creates no file; `clear()` removes the file and `get()` is null; a corrupt file makes `get()` return null without throwing. Prefs test: defaults, an invalid model is rejected.
- [ ] **Step 2: Run, expect FAIL.** Step 3: implement `createCloudKey` with `createVault` (mirror `nyx-store.js`: `vault("seal", key)` then `vault("commit", KEY_PREFIX + sealed)`; `vault("load")` then `vault("open", saved.slice(KEY_PREFIX.length))`), and add the two prefs.
- [ ] **Step 4: Run both files and the prefs tests under `clawd-on-desk/test`.** Expected: PASS.
- [ ] **Step 5: Commit** the paths; message "Store the Claude API key in its own encrypted file and add the Claude preferences".

### Task 6: Host gateway token, cloud domain and config push

**Files:**
- Create: `clawd-on-desk/src/nyx-ui-cloud.js`
- Modify: `src/nyx-ui-domains.js` (add `"cloud"` to `CONVENTION_DOMAINS`), `src/minicpm-chat.js` (`Sidecar` constructor ~387, `ensureRunning` ~475, env block ~560, construction ~1229, returned API ~3013), `src/nyx-ui-chat.js` (handlers ~283). `nyx-ui-ipc.js` registers any domain by name and needs no change.
- Test: `test/nyx-ui-cloud.test.js`, `test/nyx-sidecar-onready.test.js`, extend the chat-domain test (`test/nyx-ui-chat.test.js`).

**Interfaces:**
- `Sidecar` gains options `gatewayToken` (put in the spawn env as `NYX_GATEWAY_TOKEN`) and `onReady`. `ensureRunning` is renamed `_ensureRunning`; a new `ensureRunning(dir)` awaits it, then calls `this.onReady()` without awaiting and with errors swallowed, on every successful return (start and attach). `minicpm-chat.js` creates `gatewayToken = crypto.randomBytes(16).toString("hex")` once per host process and returns `getGatewayToken: () => string` from its API.
- Chat domain gets handler `getGatewayToken()` → the token string (via `fromChat` like its neighbours).
- `nyx-ui-cloud.js` `create(deps)` handlers (payload, {sender}):
  - `getState()` → `{enabled, configured, keyHint, model, models: [{id,label}], gateway: {state, reason, retryInS} | null}`. `models` is the list from the last successful key test (every `claude-` id with its display name), else the four curated ids with labels; the saved model is added at the top when it is not in the list. `gateway` comes from `GET /api/cloud/status`, null when the gateway is down or answers 403.
  - `connect({apiKey})` → `{ok:true, models}` or `{ok:false, code, message}`. Calls the gateway `/api/cloud/test` first (sending `X-Nyx-Token` and the resolved proxy); stores the key and pushes config only when the test passes; sets `nyxCloudEnabled` true on first success.
  - `disconnect()` clears the key, sets `nyxCloudEnabled` false, pushes config.
  - `setModel({model})`, `setEnabled({enabled})` write the pref through `deps.settingsController.applyUpdate` and push. `setEnabled(true)` without a stored key → `{ok:false, code:"nokey"}`.
  - `refresh()` → re-pushes config, re-tests the stored key to refresh `models` (clears a sticky failure), returns `getState()`.
  - Module API for main.js: `push()` → `POST /api/cloud/config` with `{enabled, api_key, model, proxy}` and the token header; never throws (logs and returns false; false also on 403).
  - `proxyFromElectron(resolved)` (exported): `"DIRECT"` → null; `"PROXY a:8080; DIRECT"` → `"http://a:8080"`; `"HTTPS a:443"` → `"https://a:443"`; `"SOCKS5 a:1080"` and empty → null. `push()` and `connect` take `resolved` from `session.defaultSession.resolveProxy("https://api.anthropic.com")`.

- [ ] **Step 1: Write the tests.** `nyx-ui-cloud.test.js` (inject `fetchJson`, a fake key store, a fake settings controller): `connect` with a failing test stores nothing and writes no pref; with a passing one stores the key, sets enabled, and the push body has the key, model and proxy and the request has the token header; `getState` never contains the key (`JSON.stringify(state).includes("sk-ant-")` false) and carries the last-4 hint; `models` falls back to the four curated ids when the tested list is empty; the saved model is added to a list that lacks it; `disconnect` clears and pushes `enabled:false, api_key:null`; `setEnabled(true)` with no key → `nokey`; `push()` returns false without throwing when the gateway is down or answers 403; `proxyFromElectron` table above. `nyx-sidecar-onready.test.js`: `onReady` runs after a successful `ensureRunning` (start and already-running), not after a failure, and a throwing `onReady` does not fail `ensureRunning`; the spawn env has `NYX_GATEWAY_TOKEN` (follow how existing `test/minicpm-*.test.js` fake the sidecar process). Chat-domain test: `getGatewayToken` returns a 32-character hex string, stable across calls.
- [ ] **Step 2: Run, expect FAIL.** Step 3: implement. Resolve the cloud module lazily in `onReady` (domains register before main.js builds the chat; read late values inside handlers, as `nyx-ui-engine.js` does for `deps.minicpmChat`).
- [ ] **Step 4: Run the new files, `nyx-ui-domains`, `nyx-ui-ipc` and the full `npm test` in `clawd-on-desk`.** Expected: PASS.
- [ ] **Step 5: Commit** the paths; message "Add the cloud domain, the gateway token and the Claude config push".

### Task 7: Settings group, Privacy copy and strings

**Files:**
- Create: `nyx-ui/src/lib/bridge/cloud.ts`, `nyx-ui/src/surfaces/settings/engine/CloudGroup.tsx`
- Modify: `nyx-ui/src/surfaces/settings/sections/AiEngine.tsx` (render `<CloudGroup>` under the profile group), `.../sections/Privacy.tsx`, `nyx-ui/src/i18n/en.ts`
- Test: `nyx-ui/src/surfaces/settings/engine/CloudGroup.test.tsx`; extend `sections2.test.tsx` (or `Settings.test.tsx`) for Privacy and the subtitle.

**Interfaces:**
- Consumes: the `cloud` domain from Task 6.
- Produces: `createCloudApi(b: NyxBridge)` → `{ getState, connect(apiKey), disconnect, setModel(model), setEnabled(enabled), refresh }` typed like `lib/bridge/engine.ts` (`CloudState`, `ConnectResult`). New string keys `settings.cloud.*` and `settings.privacy.cloudOn`.

Copy: the group states plainly that, while Claude is on, messages, recalled memories and attached documents are sent to Anthropic; call briefs, pet narration and the classic chat window stay on this PC. `settings.privacy.cloudOn` is a second Row shown only when `snapshot.nyxCloudEnabled === true`. `settings.engine.subtitle` changes to "Nyx thinks on this PC with one small local model, and can ask Claude first when you add a key below. A profile changes how the local model runs, not what it is." and `settings.privacy.localDesc` stops claiming the model is always local.

- [ ] **Step 1: Write `CloudGroup.test.tsx`** (fake bridge, in the style of the neighbouring section tests): disconnected shows the disclosure, a password-type input and a Connect button disabled while the input is empty; Connect calls `connect` with the trimmed value, shows an inline error from `{ok:false,message}`, and on success clears the input; connected shows "ending in ab12", Remove key, the switch and the model select with the host's models; changing the model calls `setModel`; toggling calls `setEnabled`; `gateway.state "cooldown"` shows "Using the local model for now: Claude is unreachable"; `invalid_key` shows "Claude rejected the key"; the typed key text is not in the DOM after Connect; the group calls `refresh` once on mount when connected. Privacy test: the extra row appears only when `nyxCloudEnabled` is true. A test that the engine subtitle no longer says "with one small local model" alone.
- [ ] **Step 2: Run, expect FAIL.** Step 3: implement (reuse `Group`, `Row`, `SwitchRow`, `SectionHeader` from `../ui` and the shadcn components under `nyx-ui/src/components/ui`; run `ls` there and add a shadcn `select`/`input` through the repo's shadcn setup only if missing).
- [ ] **Step 4: Run `npm --prefix clawd-on-desk/nyx-ui test`, its typecheck and build, and `host-contract.test.ts`.** Expected: PASS. `ui-dist/` is gitignored (CI rebuilds it), so nothing from the build is committed.
- [ ] **Step 5: Commit** the paths; message "Add the Claude group to Settings and say in Privacy when replies leave the PC".

### Task 8: Gateway token in the chat window and the engine chip

**Files:** Modify: `nyx-ui/src/lib/chat/ports.ts` (chat port ~26-49), `nyx-ui/src/lib/chat/stream.ts`, `nyx-ui/src/lib/chat/session.ts` (consumer ~179, snapshot ~100, reset ~242), `nyx-ui/src/surfaces/chat/useChat.ts` (session creation), `.../chat/Header.tsx`, `.../chat/ChatSurface.tsx` (Header at ~249), `.../chat/strings.ts`. Test: `lib/chat/stream.test.ts`, `session.test.ts`, `ports.test.ts` (all exist; add cases) and a new `surfaces/chat/Header.test.tsx`.

**Interfaces:**
- Consumes: the `getGatewayToken` chat handler (Task 6) and the gateway events (Task 4).
- Produces: `ChatApi.gatewayToken(): Promise<string>`. `streamReply({... token?: string})` sends `X-Nyx-Token` when given. `createSession` options gain `getToken?: () => Promise<string>`, awaited once per reply (cache the promise); `useChat.ts` supplies `() => ports.chat.gatewayToken()`. `StreamEvent` gains `{ kind: "engine"; engine: "claude" | "local"; model?: string; fallback?: string }`, yielded for both the `start` and `engine` SSE events. Session state gains `engine: {engine, model?, fallback?} | null`, reset on a new conversation. `Header` takes `engine` and renders a chip: `claude` → "Claude · <model label>"; `local` with `fallback` → "Local · Claude unavailable"; `local` without `fallback`, or no reply yet → nothing. The chip has an accessible name saying which engine answered.

- [ ] **Step 1: Write the tests.** `stream.test.ts`: the request carries `X-Nyx-Token` when `token` is given and not otherwise; SSE `start` with `engine "claude"` then a delta yields `[{kind:"engine",...},{kind:"delta",...}]`; a later `engine` event with `fallback` yields a second engine event; a body without `engine` (old gateway) yields none. `session.test.ts`: the session state has `engine` from the latest event, `getToken` is called once per reply, and a new conversation resets `engine` to null. `ports.test.ts`: `gatewayToken` calls `bridge.invoke("chat","getGatewayToken")`. Header test: the three chip cases.
- [ ] **Step 2: Run, expect FAIL.** Step 3: implement. Step 4: run the nyx-ui tests, typecheck and build.
- [ ] **Step 5: Commit** the paths; message "Send the gateway token from the chat window and show which engine answered".

### Task 9: Docs, CI check, gates and the real-app check

**Files:** Modify: `docs/USER-GUIDE.md` (a short "Use Claude as the first engine" section: where it is, what is sent, what stays local, fallback and the header chip, removing the key), `docs/superpowers/LEDGER.md` (one dated line), `.github/workflows/preview-mac.yml` (one step in the Windows job after the call-brief check at ~258).

- [ ] **Step 1: CI step.** In the packaged-gateway block (it already starts `minicpm-sidecar.exe --port 18790` and polls health), start the gateway with `NYX_GATEWAY_TOKEN` set, POST `/api/cloud/test` with header `X-Nyx-Token` and a fake key `sk-ant-ci-not-a-real-key-000000`, and fail unless the JSON has `ok == false` and `code` is `auth` or `network` (never `sdk`): this proves `anthropic` is bundled and imports in the frozen binary. Keep the workflow file name and artifact name unchanged.
- [ ] **Step 2:** `nyx-dev test` from the repo root. Expected: every gate green (typecheck, nyx-ui tests and build, `npm test`, capture-tool tests, gateway pytest).
- [ ] **Step 3:** `nyx-dev smoke`. Expected: voice loop and vault smokes pass.
- [ ] **Step 4:** `nyx-dev start` (isolated profile). In Settings > AI Engine: Connect with a wrong key shows "Claude rejected the key" and stores nothing (no `nyx-cloud.dat` under `.nyx-dev/profile`); with Claude off, chat answers locally with no chip. If the owner provides a real key for the dev profile: connect, ask a question, confirm the chip says Claude; block `api.anthropic.com` (or go offline) and confirm the next reply is local with the "Claude unavailable" chip within about 10 s. Check the tripwire banner stays clean; if it turns red, stop and show the owner the list.
- [ ] **Step 5:** Commit docs and workflow; message "Document the Claude engine and check the packaged gateway can reach the SDK". Then `nyx-dev ci` (push, watch both runs, report). If the packaged build fails the new step with `sdk`, add `collect_all("anthropic")` (and the HTTP package it imports) to `minicpm-sidecar/build/gateway.spec`, rebuild, and commit "Bundle the Anthropic SDK into the packaged gateway".
- [ ] **Step 6:** When CI is green, fast-forward `main` only if the owner asks. Do not run `nyx-dev install` or publish unless asked.
