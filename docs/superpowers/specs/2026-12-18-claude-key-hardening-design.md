# Hardening the Claude API key path: design

Date: 2026-12-18. Branch: `feat/claude-cloud-engine` (extra commits; nothing of this feature is merged yet).
Builds on `2026-12-18-claude-cloud-engine-design.md`.

## Intent

The owner has exactly one Anthropic API key and cannot create another. The key must not leak and must not be lost by accident, by a bug, or by another window. This note records what a read-only audit (an Opus agent, then the controller's own checks) found and what was decided. No key, real or otherwise, is handled in this work: tests use fake canary keys and mock transports only.

## Findings that change code

- **F1 (exposure).** The host's ready loop (`minicpm-chat.js` ~700-722) accepts any `ok:true` answer on `127.0.0.1:18765` while its own child process is alive, then `nyx-ui-cloud.js` POSTs `api_key` and `X-Nyx-Token` to whatever answered. A local program holding the port first would receive both. `getSidecarPid()` means "this host has a child", not "that child owns the port".
- **F2 (loss).** Every nyx-ui window can call every `cloud.*` handler (`nyx-ui-ipc.js` checks only that the window is ours; `fromChat` guards the chat domain only). The chat window renders model output and can call `cloud.disconnect`, which deletes `nyx-cloud.dat` irreversibly. The chat surface never calls `cloud.*` itself (checked), only `CloudGroup.tsx` in Settings does.
- **F3 (loss).** Remove key is one click, no confirmation.
- **F4 (misdirected send).** `connect` sends whatever was typed to Anthropic before any shape check; the gateway checks no shape either. A mis-pasted password would leave the PC.
- **F5.** The generic `settings.update` path accepts `nyxCloudEnabled` and `nyxCloudModel` (final review Minor 2). Nothing legitimate uses it for them.
- **F6.** `_default_client` passes no `base_url`; only the host's env stripping stops `ANTHROPIC_BASE_URL` redirecting the key. The `httpx`/`httpcore`/`anthropic` logger levels are unset.

## Decisions

- Fix F1 with a proof the spawned gateway can give and an impostor cannot: `GET /api/cloud/proof?nonce=<hex>` returns `HMAC-SHA256(token, "nyx-gateway-proof-v1:" + nonce)`. The host's cloud code verifies it before any request that carries the key or the token; the chat window's requests carry the token unverified (see Residual limits).
- Fix F2/F5 by gating all six `cloud.*` handlers to the `settings` surface and refusing `nyxCloud*` in `runSettingsUpdate`.
- F3: a confirmation dialog, Cancel is the default.
- F4: one shape rule, `^sk-ant-[\x21-\x7e]+$`, 20-300 characters, checked in the host before the test call and in the gateway request models.
- F6: explicit `base_url`, loggers pinned to WARNING, and a canary sweep test on both sides that fails if a key ever reaches a log, a response, an IPC reply or a pref.
- Disclose only (docs, no code): the gateway trusts the Windows certificate store (`httpcore2/_ssl.py` uses `truststore`), so a company proxy that inspects HTTPS can read the key header; DPAPI data is lost on a Windows credential reset, so the owner keeps the original key elsewhere; the documented install-backup restore rolls `nyx-cloud.dat` back to the older copy.

## Not doing (YAGNI, with reasons)

- Host-header / DNS-rebinding checks: the key routes need the token, the token is held only by the host and the chat window, never by a web page, and the open routes carry no key.
- Trimming `/api/health` and `/api/cloud/status`: they carry no key.
- Redacting `sk-ant-` in chat text, a spend cap in Nyx, a repo commit guard (the repo holds only fakes and no workflow reads an Anthropic secret), DPAPI entropy (it would sit in open source).
- No change to `nyx-cloud.dat`, `nyx-vault.js`, the vault prefix or file name: a hardened build reads the same file.

## Residual limits (stated, not fixed)

Any process running as the owner can decrypt the DPAPI file; the key sits in gateway memory while Claude is on; the chat window already talks to whatever listens on port 18765 (hardcoded in the renderer) and sends it the gateway token and the chat text with no proof step, which this work does not change (the token does not reveal the saved key); Anthropic receives the key by design.

## Approaches considered

1. Verify the gateway by checking which process owns the port (netstat / Get-NetTCPConnection): Windows-only, slow, racy. Rejected.
2. Send the token and judge the reply: leaks the token to an impostor. Rejected.
3. Challenge-response proof (chosen): small, portable, testable with a fake listener.
