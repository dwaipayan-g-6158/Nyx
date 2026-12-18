# Claude API key hardening: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the paths by which the owner's single Anthropic key could leak (a port impostor, a mis-paste, logs) or be destroyed (another window, one click), without touching how the key is stored.

**Architecture:** The gateway gains a token-keyed proof route; the host's cloud code verifies it before any request that carries the key or the token (the chat window's requests carry the token unverified: see the spec's Residual limits). The `cloud.*` handlers answer only the Settings window. Shape check runs before the key leaves the PC. Remove key asks first. A canary test on each side pins "the key is nowhere it should not be".

**Tech Stack:** Python 3.11 (FastAPI, pytest, `anthropic` 2.22 on `httpx2`), Electron/Node (`node:test`), React + vitest in `clawd-on-desk/nyx-ui`.

**Spec:** `docs/superpowers/specs/2026-12-18-claude-key-hardening-design.md`

## Global Constraints

- Work on branch `feat/claude-cloud-engine` (tip `f9d2d61`). Commit messages: one plain imperative sentence, no type prefix, **no Co-Authored-By trailer**. Commit only the task's files, by path. Never push, never force-push, never touch `main`.
- **No real key anywhere.** Tests, fixtures and docs use fake keys shaped `sk-ant-api03-FAKE-...`. No test or command may call Anthropic; use mock transports and fake `fetchJson`. Never read, list or write `%APPDATA%\nyx` (the owner's real profile). Never start Nyx or the gateway (tests build the app in-process). Do not run `nyx-dev install`, `nyx-dev start` or `nyx-dev ci`.
- Do not change `src/nyx-vault.js`, `nyx-cloud.dat`, `KEY_FILE`, `KEY_PREFIX` or the stored format. A hardened build must read a file an earlier build wrote.
- Commands (repo root `C:/LABS/ONGOING/Nyx`): gateway `uv run pytest -q <file>` in `minicpm-sidecar`; host `node --test test/<file>` in `clawd-on-desk` (whole suite `npm test`); nyx-ui `npm --prefix clawd-on-desk/nyx-ui test -- <file>`, plus its `typecheck` and `build` scripts. Keep `.ps1` files ASCII (none are touched).
- The key and the gateway token never appear in prefs, logs, status or health JSON, error text, IPC replies or a DOM node. Failures answer with fixed sentences. The proof value is not secret but is never logged.
- Key shape (one rule for `set`, `connect` and the gateway): `^sk-ant-[\x21-\x7e]+$`, length 20 to 300 after trimming. `get()` keeps reading with the old rule (`/^sk-ant-\S+$/`, 20 to 300) so a key an earlier build stored can never become unreadable.
- UI copy is English only (`nyx-ui/src/i18n/en.ts`); match its tone and the existing `settings.cloud.*` keys.

## Review Focus

1. A listener on the gateway port answers `ok:true` on every route, or answers the proof route with a wrong, empty, replayed or echoed proof. Expected: it receives zero requests from the host's cloud code carrying `api_key` or `X-Nyx-Token` (chat requests carry the token unverified: a residual limit). Pinned in Task 2.
2. A gateway started with no token (a manual `python -m gateway`). Expected: no proof, so the host's cloud code sends nothing and shows its fixed "engine could not check" sentence; nothing crashes. Pinned in Tasks 1 and 2.
3. The chat window, an unknown window, or a null sender calls any `cloud.*` handler, or `settings.update` for `nyxCloudEnabled`/`nyxCloudModel`. Expected: refused, key file and prefs untouched. Pinned in Task 3.
4. A mis-pasted secret (spaces or a newline inside, non-ASCII, 19 or 301 characters, no `sk-ant-` prefix). Expected: refused before any `fetchJson`. Pinned in Task 4.
5. Remove key: Escape, a click outside the dialog, Cancel, or a double click on Remove. Expected: the key stays and `cloud.disconnect` is called at most once, only on Confirm. Pinned in Task 5.
6. A failure path (bad key, network, timeout, invalid proxy, SDK error text) logs or returns the key. Expected: never; a canary key is searched for in every log record, response, IPC reply and pref. Pinned in Task 6.

---

### Task 1: The gateway proof route

**Files:**
- Modify: `minicpm-sidecar/gateway/cloud.py` (add `gateway_proof`; `hmac` is already imported)
- Modify: `minicpm-sidecar/gateway/server.py` (add the route next to `/api/cloud/status`)
- Test: `minicpm-sidecar/tests/test_cloud_routes.py`

**Interfaces:**
- Produces: `gateway_proof(token: str, nonce: str) -> str` in `gateway/cloud.py`: lowercase hex of `hmac.new(token.encode("utf-8"), b"nyx-gateway-proof-v1:" + nonce.encode("ascii"), hashlib.sha256)`. Route `GET /api/cloud/proof?nonce=<hex>` (no token header needed, by design): 200 `{"proof": "<hex>"}` when the gateway has a token and `nonce` matches `^[0-9a-f]{16,64}$`; 400 `{"error": "nonce must be 16 to 64 hex characters"}` for a missing or malformed nonce; 503 `{"error": "no gateway token"}` when the gateway has none. Task 2 consumes this.

- [ ] **Step 1: Write the failing tests** in `test_cloud_routes.py`, reusing `make_client` and `TOKEN`: (a) with the token, nonce `"ab"*16` answers 200 and `proof == hmac.new(TOKEN.encode(), b"nyx-gateway-proof-v1:" + nonce.encode(), hashlib.sha256).hexdigest()`, and `TOKEN` is not in the response text; (b) two different nonces give two different proofs; (c) a gateway built with no token answers 503 and the body has no `proof` key; (d) nonces `""`, absent, `"zz"*16`, 15 hex chars, 65 hex chars, `"AB"*16` (upper case) answer 400; (e) the route works with no `X-Nyx-Token` header and with a hostile `Origin`.
- [ ] **Step 2:** run `uv run pytest -q tests/test_cloud_routes.py -k proof`; expect FAIL (404).
- [ ] **Step 3: Implement** `gateway_proof` and the route. Hand-build the 400/503 bodies; never echo the nonce back in an error.
- [ ] **Step 4:** run the whole `tests/test_cloud_routes.py` and `tests/test_cloud_chat_routing.py`; expect PASS.
- [ ] **Step 5: Commit** `Let the gateway prove it holds this run's token without sending it`.

### Task 2: The host's cloud code sends the key and token only to a gateway that proved itself

**Files:**
- Modify: `clawd-on-desk/src/nyx-ui-cloud.js`
- Test: `clawd-on-desk/test/nyx-ui-cloud.test.js`

**Interfaces:**
- Consumes: `GET <gateway>/api/cloud/proof?nonce=<hex>` from Task 1.
- Produces: inside `create()`, `async function gatewayIsOurs()`: draws `crypto.randomBytes(16).toString("hex")`, GETs the proof route through `fetchJson` with **no headers** and `STATUS_TIMEOUT_MS`, and returns true only when the answer is HTTP 200, `json.proof` is a string, and it equals `HMAC-SHA256(token, "nyx-gateway-proof-v1:" + nonce)` (hex) under `crypto.timingSafeEqual` on equal-length buffers. False for no token (`getGatewayToken()` empty), any other answer, or any throw. It never throws and never logs the token or the proof.

- [ ] **Step 1: Write the failing tests.** Extend `setup()`: its fake `fetchJson` routes on the URL path without the query, and answers `GET /api/cloud/proof` by default with the correct proof for the nonce in the URL (`over.proof` may be `"wrong"`, `"none"`, `"echo"`, `"replay"` (a valid proof for an earlier nonce), an `Error`, or a function). Keep proof calls out of `calls` consumers that count config/test calls (record them as `proofs`). New tests, each asserting over **every** recorded call: no call has `body.api_key` and no call carries an `X-Nyx-Token` header (use `header(headers, "x-nyx-token")`):
  - for each of `proof: "wrong"|"none"|"echo"|"replay"|new Error("refused")` and for a fake that answers 200 `{ok:true}` to every route: `connect` fails with code `gateway` and the fixed sentence, saves nothing, writes no pref; `refresh` (Claude on, key saved) and `push` and `setEnabled(true)` send nothing carrying the key or token and answer `gateway` failures where they return one;
  - no token (`getGatewayToken` returns `null`): same refusal, and the proof request is not even sent;
  - happy path: with the right proof every existing connect/refresh/push test still passes, the proof request carries no headers, a new nonce is drawn per key-carrying send (two pushes make two different nonces), and `getState` still reads `/api/cloud/status` with no proof request;
  - an unchanged config (`lastPush` digest hit) sends nothing and asks for no proof.
- [ ] **Step 2:** `node --test test/nyx-ui-cloud.test.js`; expect the new tests FAIL.
- [ ] **Step 3: Implement** `gatewayIsOurs`; call it first in `pushNow` (after the `sidecarPid` check and the unchanged-digest early return, before the POST) and first in `testKey` (after the pid check). On failure: `pushNow` sets `lastPush = null`, logs the fixed line `Nyx cloud: the Claude config was not sent: the gateway on the port did not prove it is the one this host started` and returns false; `testKey` logs the same style of line and returns `gatewayFailure()`. Update the header comment of the file: a key or token is only POSTed to a gateway that has proved it holds this host's token.
- [ ] **Step 4:** `node --test test/nyx-ui-cloud.test.js test/nyx-sidecar-onready.test.js`; expect PASS.
- [ ] **Step 5: Commit** `Send the Claude key and gateway token only to a gateway that proves it holds this run's token`.

### Task 3: Only Settings may change Claude, and settings.update may not

**Files:**
- Modify: `clawd-on-desk/src/nyx-ui-cloud.js`, `clawd-on-desk/src/settings-ipc.js`
- Test: `clawd-on-desk/test/nyx-ui-cloud.test.js`, `clawd-on-desk/test/settings-ipc.test.js`

**Interfaces:**
- Produces: in `nyx-ui-cloud.js`, `fromSettings(fn)`: `(payload, context) => ...` that throws `new Error("Settings window required")` unless `context && context.sender && deps.host && deps.host.getSurfaceForSender(context.sender) === "settings"` (read `deps.host` at call time; `create()` must still touch nothing in `deps`). All six handlers are wrapped. The returned `push`, `start`, `dispose` are unchanged. In `settings-ipc.js`, `runSettingsUpdate` returns `{ status: "error", message: "nyxCloud settings are changed from the Claude section of Settings" }` for any `payload.key` starting with `nyxCloud`.

- [ ] **Step 1: Write the failing tests.** Cloud: `setup()` gets `deps.host = { getSurfaceForSender: () => over.surface === undefined ? "settings" : over.surface }`. For surfaces `"chat"`, `"onboarding"`, `"palette"`, `null` and a missing context, each of the six handlers rejects with `/Settings window required/`, and afterwards `store.key`, `writes`, and `calls` are unchanged (no `clear`, no write, no fetch). For `"settings"` all six work as before. Settings-ipc: `runSettingsUpdate` refuses `nyxCloudEnabled`, `nyxCloudModel` and a made-up `nyxCloudAnything` without calling `controller.applyUpdate`, and still passes `soundVolume` through.
- [ ] **Step 2:** run both files; expect the new tests FAIL.
- [ ] **Step 3: Implement.** First run `grep -rn "invoke(\"cloud\"\|cloud\." clawd-on-desk/nyx-ui/src clawd-on-desk/src` and confirm only `CloudGroup.tsx` (Settings) calls `cloud.*`; if anything else does, stop and report instead of gating. Fix any existing test whose fake `host` lacks `getSurfaceForSender`.
- [ ] **Step 4:** `npm test` in `clawd-on-desk`; expect PASS.
- [ ] **Step 5: Commit** `Let only the Settings window change Claude and refuse the Claude prefs on the generic settings path`.

### Task 4: A mis-pasted secret never leaves the PC

**Files:**
- Modify: `clawd-on-desk/src/nyx-cloud-key.js` (export `isValidKey`, tighten the regex), `clawd-on-desk/src/nyx-ui-cloud.js` (`connect`), `minicpm-sidecar/gateway/server.py` (`CloudTestRequest`, `CloudConfigRequest` validators)
- Test: `clawd-on-desk/test/nyx-cloud-key.test.js`, `clawd-on-desk/test/nyx-ui-cloud.test.js`, `minicpm-sidecar/tests/test_cloud_routes.py`

**Interfaces:**
- Produces: `isValidKey(value)` exported from `nyx-cloud-key.js` (the strict rule from Global Constraints), used by `set` and `connect`; `get()` keeps its own lenient check (rename it `isStoredKey`, same regex as today). `connect` answers `failure("invalid", "That does not look like an Anthropic API key. It starts with sk-ant-.")` before `testKey`. The gateway models reject a non-matching `api_key` with the existing hand-built 422 (a non-null key on `/api/cloud/config`; `null` stays allowed).

- [ ] **Step 1: Write the failing tests.** Table of rejects: `"hunter2"`, `"sk-ant-" + "a" * 12` (too short, 19 total), 301 characters, `"sk-ant-api03-AAAA BBBB..."` (space inside), a newline inside, a tab, a non-ASCII character (`"sk-ant-api03-é..."`), upper-case `"SK-ANT-..."`, `""`. Table of accepts: the existing fake keys and a 300-character key. Host: every reject makes `connect` fail with `invalid` with zero `fetchJson` calls and nothing stored; `keys().set` still throws for the same rejects; and a key containing a non-ASCII character, written straight through the vault the way an earlier build could have, is still returned by `get()` (the key file is never made unreadable by this task). Gateway: `/api/cloud/test` and `/api/cloud/config` answer 422 for each reject, the response text contains no part of the submitted value, and the existing accepts still pass.
- [ ] **Step 2:** run the three files; expect FAIL.
- [ ] **Step 3: Implement.** The gateway's rule must be the same regex and length bounds, written once as a module constant. Run the whole gateway suite: any existing test key that is not shaped `sk-ant-...` must be renamed to a fake that is, not exempted.
- [ ] **Step 4:** `uv run pytest -q` in `minicpm-sidecar`; `npm test` in `clawd-on-desk`; expect PASS.
- [ ] **Step 5: Commit** `Check the shape of an Anthropic key before it leaves the PC`.

### Task 5: Remove key asks first

**Files:**
- Modify: `clawd-on-desk/nyx-ui/src/surfaces/settings/engine/CloudGroup.tsx`, `clawd-on-desk/nyx-ui/src/i18n/en.ts`
- Test: `clawd-on-desk/nyx-ui/src/surfaces/settings/engine/CloudGroup.test.tsx`

**Interfaces:**
- Uses the existing `Dialog` (`@/components/ui/dialog`) the way `sections/Advanced.tsx` and `sections/CallBriefs.tsx` confirm destructive actions; follow whichever pattern they share. New strings `settings.cloud.removeConfirmTitle` ("Remove your Anthropic key?"), `settings.cloud.removeConfirmBody` ("Nyx cannot show this key again. Remove it only if you have it saved somewhere else. To stop using Claude without losing the key, use the switch instead."), `settings.cloud.removeConfirm` ("Remove key"), `settings.cloud.removeCancel` ("Keep key"). The Remove button opens the dialog; only the dialog's confirm button calls `api.disconnect()`.

- [ ] **Step 1: Write the failing tests.** Clicking Remove calls no `cloud.disconnect` and shows the dialog with the body text; Keep key, Escape and a click on the overlay each close it with the key still shown and `cloud.disconnect` never called; the confirm button calls `cloud.disconnect` exactly once even when clicked twice quickly; initial focus is on Keep key; `runAxe` has no blocking findings with the dialog open; after confirming, the existing disconnected state appears.
- [ ] **Step 2:** run the file; expect FAIL.
- [ ] **Step 3: Implement.** Keep the dialog from being dismissed while the disconnect call is in flight.
- [ ] **Step 4:** nyx-ui `test`, `typecheck` and `build`; expect PASS.
- [ ] **Step 5: Commit** `Ask before removing the saved Anthropic key`.

### Task 6: Pin the client's address and logging, and sweep for the key

**Files:**
- Modify: `minicpm-sidecar/gateway/cloud.py` (`_default_client`), `minicpm-sidecar/gateway/log_setup.py` (`pin_third_party_loggers`), `minicpm-sidecar/gateway/server.py` (call it at the top of `build_app`)
- Test: `minicpm-sidecar/tests/test_cloud_engine.py`, `minicpm-sidecar/tests/test_cloud_routes.py`, `clawd-on-desk/test/nyx-ui-cloud.test.js`

**Interfaces:**
- Produces: module constant `ANTHROPIC_BASE_URL = "https://api.anthropic.com"` in `cloud.py`, passed as `base_url=` by `_default_client`. `pin_third_party_loggers()` sets level WARNING on `anthropic`, `httpx`, `httpcore`, and every logger name the installed `httpx2` / `httpcore2` / `anthropic` packages actually create (find them with `grep -rn "getLogger" .venv/Lib/site-packages/{httpx2,httpcore2,anthropic}`); idempotent.

- [ ] **Step 1: Write the failing tests.** (a) With `monkeypatch.setenv("ANTHROPIC_BASE_URL", "http://127.0.0.1:9")` and `ANTHROPIC_API_KEY` set to another fake, `_default_client(FAKE, None).base_url` is still `https://api.anthropic.com` (confirm against the installed SDK 2.22, do not assume its precedence); also with a proxy. (b) After `build_app(...)` every pinned logger has `.level >= logging.WARNING`, and `logging.getLogger("httpx2")` does not emit at INFO into a `caplog` capture. (c) **Canary sweep, gateway:** with canary `sk-ant-api03-FAKE-CANARY-0123456789`, drive `/api/cloud/test` through each SDK error (`sdk_error(401|402|404|429|500)`, `sdk_connection_error`, a timeout), `/api/cloud/config` with a valid and an invalid proxy, a 422 body, and `/api/chat` with a failing Claude; with `caplog` at DEBUG on the root logger and `capsys`, assert the canary appears in no response body or header, no log record (message, args or exception text) and no captured stdout/stderr. (d) **Canary sweep, host:** drive `connect` (all outcomes), `disconnect`, `setModel`, `setEnabled`, `refresh`, `getState` with the canary and with a throwing fake; assert the canary appears in no value returned by any handler (`JSON.stringify`), no `logs` line, no `writes` entry and no `fetchJson` call other than the `api_key` field of the two key-carrying bodies; `getState` shows only the last 4 characters.
- [ ] **Step 2:** run the three files; expect (a) and (b) FAIL; (c) and (d) pass.
- [ ] **Step 3: Implement.** Then prove the sweeps bite: temporarily add a `log(apiKey)` in `nyx-ui-cloud.js` and a `get_logger().info(api_key)` in `cloud.py`, confirm (c) and (d) fail, and revert both before committing. Put the evidence in the report.
- [ ] **Step 4:** `uv run pytest -q` and `npm test`; expect PASS.
- [ ] **Step 5: Commit** `Fix the Claude client's address, keep third-party loggers quiet and sweep every output for the key`.

### Task 7: Say what the code cannot fix

**Files:** `docs/USER-GUIDE.md` (the Claude section), `README.md` (its Claude paragraph, if it has one), `clawd-on-desk/nyx-ui/src/i18n/en.ts` only if a Settings string already carries the same disclosure (check first; do not add new Settings text).

- [ ] **Step 1:** grep for where the guide and README already describe the Claude key and what is sent to Anthropic. Add, in the same voice and no more than a short paragraph or four bullets: (1) Nyx cannot show the key again, so keep the original in a password manager; Windows credential reset or reinstall makes the saved copy unreadable; (2) the Settings off switch keeps the key, Remove key deletes it; (3) on a network that inspects HTTPS with a company certificate, that proxy can read the key, because the gateway trusts the Windows certificate store; check the certificate issuer of api.anthropic.com in a browser; (4) restoring an install backup (`nyx-dev install` prints the command) puts back the key file as it was then; (5) paste the key only into Settings, never into a chat, and delete it from the Windows clipboard history (Win+V) afterwards.
- [ ] **Step 2:** if a docs test or the CI wording check covers these files, run it (`npm test` in `clawd-on-desk`).
- [ ] **Step 3: Commit** `Document what the Claude key protections cannot cover`.
