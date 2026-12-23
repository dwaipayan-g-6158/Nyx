# CLAUDE.md

Nyx is a local-first desktop pet: an Electron app (`clawd-on-desk/`, a vendored fork of clawd-on-desk) plus a Python gateway in front of a bundled `llama-server` (`minicpm-sidecar/`). Chat, memory, voice and search run on the owner's PC. The owner maintains it; the shipped platform is Windows x64.

## Repo map

- `clawd-on-desk/` is the Electron host (AGPL-3.0; keep upstream conventions). Its `AGENTS.md` holds the runtime gotchas and loads through `clawd-on-desk/CLAUDE.md`; read it before touching the state machine, permissions, windows or hooks.
  - Nyx layer: `src/nyx-*.js` (encrypted memory and vault, speech, Kokoro voices, reminder/screenshot/document tools, chat thread) and `src/minicpm-*.js` (chat, onboarding, push-to-talk, model download).
  - `test/*.test.js` are unit tests; `test/nyx-voice-smoke.cjs` and `test/nyx-windows-smoke.cjs` are Electron smokes.
- `minicpm-sidecar/` is the FastAPI gateway (`gateway/`), its pytest suite and the PyInstaller spec. Nyx modules: `whisper_client.py` (voice input), `neural_voice.py` (Kokoro), `semantic.py` (MiniLM recall), `documents.py`. It has its own CLAUDE.md.
- `adapters/` holds LoRA persona adapters (.gguf, fetched at build time). `llama.cpp/` is a submodule that stays uninitialised here: CI downloads official llama.cpp release binaries.
- `scripts/nyx-dev.ps1` is the Windows dev loop. `go.sh` is the macOS/Linux launcher and does not run here.
- `.github/workflows/`: `ci.yml` (unit tests), `preview-mac.yml` (Windows installer build, artifact `Nyx-preview-windows-x64`; the file and artifact names are load-bearing), `nyx-release.yml` (publish), `build-installer.yml` and `release.yml` (older recipes; manual and `v*`-tag only).
- `.claude/skills/`: `/nyx-dev`, `/nyx-ci`, `/nyx-release`.

## Branches

- `main` is the Nyx trunk. Fast-forward it from a green branch; never force-push.
- Work on `feat/…`, `fix/…` or `chore/…` branched off `main`. Every push runs CI and the installer build.
- `origin` is `dwaipayan-g-6158/Nyx`, a standalone repository with no upstream remote: nothing syncs in from another project. Its history starts on 2026-12-17; the earlier history was in a private archive repository that has since been deleted. The only copy is the gitignored mirror `.nyx-dev/backups/nyx-archive-20261217.git` (old installers and PR/run exports sit beside it), so keep that outside this PC too. Never push its branches or tags here.

## The loop

Below, `nyx-dev` means `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1`, run from the repo root.

| Tier | Command | Time | Proves |
|---|---|---|---|
| 1. Unit tests | `nyx-dev test` (the gates `ci.yml` runs: nyx-ui typecheck, tests and build, `npm test`, capture-tool tests, and `uv run pytest -q` in the background) | ~2 min | Host, UI and gateway logic; green here means CI's unit job is green |
| 2. Run from source | `nyx-dev start` | seconds | Real UI, chat and sidecar on an isolated profile |
| 3. Electron smokes | `nyx-dev smoke` | under 1 min | Voice loop; vault migrate, restart, clear |
| 4. CI build | `nyx-dev ci` (or `/nyx-ci`): push, watch both runs, report | 5–7 min | Packaged sidecar, Kokoro, whisper, MiniLM, NSIS installer |
| 5. Install here | `nyx-dev ci`, then `nyx-dev install -Run <id>` | ~2 min | Real install over the owner's profile, backup first |
| 6. Publish | `/nyx-release <version>` | ~2 min | Tagged pre-release with SHA256SUMS |

First run in a clone: `nyx-dev setup`. It needs a Nyx installer under `.nyx-dev/artifacts/` to take the runtime binaries from: `gh release download nyx-preview-<version> -p 'Nyx-Setup-*-x64.exe' -D .nyx-dev/artifacts/release`. Options: `start -Onboarding`, `start -Reset`, `setup -Installer <exe>`.

Day to day: branch off `main` → tiers 1–3 → commit → `nyx-dev ci` (pushes; CI runs tiers 1 and 4) → fast-forward `main` when green → tiers 5–6 when the owner wants it installed or shared.

## Safety rules

- `%APPDATA%\nyx` is the owner's real profile: encrypted memory vault and the 1B model. Treat it as read-only; the only writer is `nyx-dev install`, after its backup. `.claude/settings.json` denies edits there.
- Start dev Nyx through `nyx-dev start`. It uses `.nyx-dev/profile`, turns Claude/Codex hook management off, and lists every file changed in the real profile or in the Claude/Codex hooks (red banner, exit code 3). On that banner, stop and show the owner the list.
- Quit the installed Nyx from the tray. A forced exit after a vault migration broke recall in 0.18.0 testing. A dev instance has a disposable profile; killing it is fine.
- Run one Nyx at a time: the chat renderer hardcodes `http://127.0.0.1:18765`.
- A dev run still writes `~/.clawd/runtime.json` (port hand-off) and copies the terminal-focus extension into `~/.vscode` or `~/.cursor` extensions when absent. The tripwire does not cover those.

## Windows gotchas

- `clawd-on-desk/.gitignore` ignores `scripts/*` and re-allows scripts one by one. A new script stays out of `git status` until you add a `!scripts/<name>` line.
- Python comes from uv (`uv sync` fetches 3.11). The system Python 3.15 is outside `requires-python <3.13`.
- This PC has no compiler (cmake, MSVC) and no Vulkan SDK, so `whisper-server` and the llama.cpp binaries come from a Nyx installer or CI, never from a local build. `setup` unpacks them with the `7za.exe` that `npm ci` installs.
- A frozen `minicpm-sidecar.exe` in `minicpm-sidecar/bin/win-x64/` shadows source edits (`locateSidecarBinary` prefers it). `setup` never extracts it and `start` refuses to run when it exists.
- The installed app's Windows app id is `app.nyx.desktop`; a run from source uses `app.nyx.desktop.dev`. Two Start-menu shortcuts that share an id make Windows draw either one's icon on the taskbar: a dev run's stray `Electron.lnk` once put the Electron logo on the installed Settings window. If the Electron logo comes back, look for an `Electron.lnk` in `%APPDATA%\Microsoft\Windows\Start Menu\Programs`. The same run leaves an HKCU `CLSID` whose `LocalServer32` is the bare dev `electron.exe`; a toast clicked after the run exits then opens Electron's "path-to-app" window. `nyx-dev start` removes both when it exits.
- Claude Code sets `ELECTRON_RUN_AS_NODE=1`. `launch.js` and `nyx-dev` strip it; clear it yourself before running `electron` directly.
- PowerShell is 5.1 (no `pwsh`). Keep `.ps1` files ASCII. Put PowerShell in a `.ps1` file when calling from Git Bash: bash eats `$_` in inline `-Command` text.
- npm 11 prints "install-scripts … not yet covered by allowScripts" on `npm ci`; Electron still downloads and nothing breaks.
- Git Bash rewrites a leading `/` argument as a path (`taskkill /PID` fails); pass such flags from PowerShell.
- Install only through `nyx-dev install`: `Nyx-Setup-*.exe` started from a Claude Code shell crashes inside the NSIS System plugin (0xC0000005 after 3 s), so `install` runs it silently through Task Scheduler. The owner starts the installed `Nyx.exe` and quits it from the tray; never launch it from a Claude shell, where a later kill could break vault recall.

## Architecture

- Two processes: the Electron host (pet UI, hooks, state machine, settings, chat bubble, onboarding) and the sidecar (`llama-server` behind a thin gateway on `127.0.0.1:18765`; llama-server on the first free port from 18766). All inference lives in llama-server.
- Event flow: hook/log events → `src/server.js` → `src/state.js` → IPC → `src/renderer.js`. The pet uses a render window plus an input window. The host's HTTP server listens on `127.0.0.1:23333-23337` and records its port in `~/.clawd/runtime.json`.
- Settings: `src/prefs.js` → `src/settings-controller.js` (sole writer) → `src/settings-store.js` (immutable snapshots); side effects in `src/settings-actions.js`. Route every write through the controller.
- Agent integration (hooks, log monitors, plugins) is gated per agent by `src/agent-gate.js`. Hook scripts depend only on Node built-ins and the shared helpers in `hooks/`.
- Onboarding (environment check → model download → warm-up → ready) records completion in `<userData>/minicpm-onboarding.json` (`src/minicpm-onboarding.js`).

## Conventions

- Commit messages are plain imperative sentences without type prefixes, like `git log` ("Persist Nyx memory atomically, exercise abrupt Windows exits and reduce embedding overhead").
- Use `path.join(__dirname, …)` for resource paths.
- Append to existing Claude hook arrays; overwriting them breaks the owner's other hooks.
- Edit assets from a copy in `assets/source/`. The logo is drawn in code by `clawd-on-desk/scripts/nyx-logo-art.cjs`; change it there, then run `npm --prefix clawd-on-desk run render:icons` (needs Edge or Chrome and `npm --prefix scripts/nyx-capture install`) to rewrite every icon, the About SVG, the README banner and the nyx-ui logo files. Windows icons and the tray are the red mark standing free on transparency; `icon.png`, `dock-icon.png`, `icon.icns` and the PWA icons stay full-bleed red squares so macOS and phones tile them.
- Windows builds produce separate x64 and ARM64 installers (`nsis.buildUniversalInstaller: false`).
- The gateway stays dependency-light: no torch or transformers.
- macOS: CI only (`preview/**` branches build a dmg in `preview-mac.yml`).
