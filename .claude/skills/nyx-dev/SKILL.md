---
name: nyx-dev
description: Set up or start an isolated dev Nyx from source and read its logs. Use when asked to run, start or try Nyx, or to see a change in the real app.
---

# Run Nyx from source

`nyx-dev` below is `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1`, run from the repo root. It runs Nyx on the disposable profile `.nyx-dev/profile` with Claude/Codex hook management off, so `%APPDATA%\nyx` and `~/.claude` stay untouched.

1. **Setup**, once per clone. Skip when `minicpm-sidecar/bin/win-x64/llama-server.exe` and `.nyx-dev/profile/clawd-prefs.json` both exist. Run `nyx-dev setup`. With no installer under `.nyx-dev/artifacts/` it stops and prints the `gh release download` command; run that, then `setup` again. Done when it prints "Setup complete".
2. **Start.** `nyx-dev start` blocks until Nyx quits, so launch it as a background task and keep working. Add `-Onboarding` for the wizard, `-Reset` to re-seed the dev profile first. A refusal ("Nyx.exe is running", "Port 18765 is in use") means another Nyx holds the ports: ask the owner to quit it from the tray and leave it running otherwise.
3. **Verify.** Done when all three hold:
   - `curl -s http://127.0.0.1:18765/api/health` returns `"ok":true` with the model name (poll up to 60 s).
   - `.nyx-dev/profile/logs/sidecar.log` starts its session with `[spawn] python (pid=…)`, and a process listing shows `minicpm-sidecar\.venv\Scripts\python.exe -m gateway`. Any `minicpm-sidecar.exe` means source edits are not running.
   - `curl -s -X POST http://127.0.0.1:18765/api/chat -H "Content-Type: application/json" -d '{"messages":[{"role":"user","content":"Say hi"}],"stream":false,"max_tokens":40}'` answers with text.
4. **Logs**, all under `.nyx-dev/profile/`: `logs/sidecar.log` (gateway and llama-server output), `logs/sidecar-internal.log` (the gateway's own log), `session-debug.log`. The `start` console shows the sidecar lines live.
5. **Stop.** The owner quits from the tray. Killing the dev Electron process is fine too; the next `start` clears leftover llama-server, whisper-server and gateway processes of this checkout.
6. **Read the exit report.** "Isolation check passed" is the clean result. A red ISOLATION BREACH banner (exit code 3) lists files that changed in the real profile or in the Claude/Codex hooks: stop, show the list to the owner, and start nothing else that launches Nyx.
