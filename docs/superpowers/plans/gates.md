# Release gates

Checklists for the gates of the Nyx 2.0 program. Each gate lists the exact commands to run and what passing looks like. Run them from the repository root, in Windows PowerShell 5.1, on the branch being gated. Where a gate says "Expected", every backticked item is text that a script or workflow prints, copied from its source; text in plain quotes is an example whose numbers vary, and plain text is a condition to check.

## Rules that apply to every gate

- A dev Nyx is always started through `scripts/nyx-dev.ps1 start`, which uses `.nyx-dev/profile` and never `%APPDATA%\nyx`. Run one Nyx at a time. Quit it from its tray menu; a dev instance has a disposable profile, so killing it is acceptable.
- If a `start` window ends with the red ISOLATION BREACH banner (exit code 3), stop and show the owner the list it prints.
- A gate's tag is `nyx-preview-<version>`. The integrator bumps the version (`npm version <x.y.z> --no-git-tag-version` in `clawd-on-desk`) and commits; publishing needs the owner's approval. Tags are never moved.
- Installing into the owner's real profile (`nyx-dev.ps1 install -Run <id>`) happens only when the owner asks. It backs up `%APPDATA%\nyx` first. The owner quits Nyx from the tray before it runs and starts the installed Nyx afterwards; nothing here launches the installed Nyx.

## Versions

The program plan names G1 to G4 as tags 0.20.0, 0.21.0, 0.22.0 and 0.23.0 and G5 as 1.0.0. The program ledger decided that the whole program ships as one release from branch `feat/nyx-1-0`, versioned **2.0.0**. So G1 to G4 are checkpoints on that branch that are not tagged separately (their version in the heading is the plan's name for the checkpoint), and G5 is the release gate for 2.0.0. If the owner decides to cut the intermediate tags after all, each gate's commands are unchanged.

## Current state of the tooling

Read this before running a gate; each line says what you will see today and what must change for a clean pass.

- `nyx-perf.ps1 -Compare` exits 2 and prints a line starting `perf: ` that names the missing value, because it refuses to pass without a startup baseline, until `baseline.startupSeconds` in `docs/superpowers/specs/perf-budget.json` holds a number. The idle run with `-MeasureStartup` in step 2 writes `.nyx-dev/perf/idle.json` with `startupSeconds`; once the owner accepts that figure, the integrator copies it into the budget file. The other budget numbers are already set (baseline 1843 MB and 6.09 percent of one core, idle limit 1.10 times baseline, window open at most +120 MB, closed window within +40 MB).
- `capture.cjs --compare` compares against `clawd-on-desk/test/visual-baselines/<theme>/<key>.png`. The manifest lists only `surface-hello`, and no baseline images exist yet, so today the line reads "visual: 0 match, 0 diff, 1 missing" and the exit code is 1. Baselines are written only after the owner has looked at the screenshots: add `--update-baselines` to the same command, review the new PNGs, then commit them with the manifest keys for the windows the gate covers (`surface-<id>`).
- `clawd-on-desk/test/nyx-ui-surfaces.expected.json` lists `hello` only. `a11y.cjs` fails when a listed surface has no window, so raise the list as each gate says.
- `nyx-dev.ps1 smoke` first builds `ui-dist` (`npm run build:ui`, every run), then runs the voice loop, the voice loop in the classic chat, the vault phases, the upgrade fixture and the surface smoke (with and without the bundle). The surface smoke opens every non-external surface of `src/nyx-ui-surfaces.js` against a fake engine. The Windows job of `preview-mac.yml` runs the same smokes, and its `Check packaged UI` step proves `/ui-dist/host.html` is inside the installer.
- No gate in this document deletes the old chat, the legacy voice smoke or the plaintext reminders file: the 2.0 program keeps them as the fallback.

## First time on this PC

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 setup
npm --prefix clawd-on-desk/nyx-ui ci --no-audit --no-fund
npm --prefix scripts/nyx-capture ci
```

`setup` needs a Nyx installer under `.nyx-dev/artifacts/`; see the root `CLAUDE.md`. The second line installs the nyx-ui packages (CI does the same); the third installs Playwright, pixelmatch and pngjs for the capture and accessibility scripts.

Expected: each command ends without an error, and `Setup complete. Next: nyx-dev.ps1 start` from `setup`.

## G1 (version 0.20.0)

**Covers:** the new chat shell behind the `nyxUiChat` preference, and the design tokens applied to the classic settings. In 2.0 the chat has three sizes (Compact, Conversation, Workspace).

**1. Tests, types, bundle and smokes.** From the repo root, in PowerShell. The smokes open and close Electron windows themselves.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 test
npm --prefix clawd-on-desk run typecheck:ui
npm --prefix clawd-on-desk run test:ui
npm --prefix clawd-on-desk run build:ui
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Bundle
node --test clawd-on-desk/test/nyx-upgrade.test.js
node --test scripts/nyx-capture/*.test.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 smoke
```

Expected:

- the lines `JS  (npm test)     : ` and `PY  (uv run pytest): ` each followed by PASS
- exit code 0 from each npm --prefix line and each node --test line (Vitest and the TypeScript compiler print their own pass summary)
- `perf: bundle PASS` from `-Bundle`
- `All smokes passed.` from `smoke`, which includes the voice loop (new and classic chat), the vault migrate, restart and cleared phases, the upgrade fixture and the surface smoke
- `upgrade fixture ok: ` printed by the upgrade fixture step of the smoke

**2. Resource use (session A).** Start a dev Nyx with no extra arguments and leave it alone. In a second PowerShell window, within 30 seconds of the start, take the idle measurement; then open one new window (tray menu > Settings...), measure, close it, measure again, and compare. Quit Nyx from its tray menu afterwards and read the last line of the start window.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label idle -Seconds 60 -MeasureStartup
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label open -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label closed -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Compare -Label idle -OpenLabel open -ClosedLabel closed
```

Expected:

- `perf: PASS` from `-Compare` (see Current state: it exits 2 until the startup baseline is recorded)
- `Isolation check passed` as a line of the start window after Nyx quits

**3. The new windows (session B).** Start a dev Nyx with the debug port and the windows this gate covers (hello and chat), then run the capture and accessibility checks from a second window. Quit Nyx from its tray menu afterwards.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello,ui:chat'
node scripts/nyx-capture/capture.cjs --port 9333 --label g1 --compare clawd-on-desk/test/visual-baselines
node scripts/nyx-capture/a11y.cjs --port 9333 --label g1
```

Before this step, set `required` in `clawd-on-desk/test/nyx-ui-surfaces.expected.json` to `["hello", "chat"]`, so that `a11y.cjs` fails when one of those windows is missing. For a one-off check without editing the file, add `--require <ids>` to the `a11y.cjs` line.

Expected:

- `visual: ` with 0 diff and 0 missing, for example "visual: 1 match, 0 diff, 0 missing" (see Current state for the baselines)
- `a11y: ` with 0 blocking, for example "a11y: 2 surfaces, 0 blocking"
- `Isolation check passed` after Nyx quits

**4. CI.** Push the branch and run `/nyx-ci` (it runs the commands below). Both workflows must be green and the build run's `Check packaged UI` step must have succeeded.

```cmd
git push -u origin HEAD
gh run list --commit <head sha> --json databaseId,workflowName,status,conclusion
gh run watch <run id> --exit-status
gh run view <build run id> --json jobs --jq '.jobs[].steps[] | [.name, .conclusion] | @tsv'
```

Expected: the CI and Preview build runs conclude success, and the step list has the line `Check packaged UI` followed by a tab and success.

**By hand, in the dev profile (no command prints a pass for these):**

- In Settings > Advanced turn **Try the new chat** on (it is off by default until the integrator flips the default), then open the chat with `Ctrl+Shift+M`. Send a message and get a reply. Switch between Compact and Conversation in the header. The header status reads Ready when the engine is up.
- Press `Esc` while a reply is being written: it stops; press it again: the window closes.
- Turn **Try the new chat** off again: the classic chat opens instead.

## G2 (version 0.21.0)

**Covers:** the new Settings window, the command palette and the radial menu.

**1. Tests, types, bundle and smokes.** From the repo root, in PowerShell. The smokes open and close Electron windows themselves.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 test
npm --prefix clawd-on-desk run typecheck:ui
npm --prefix clawd-on-desk run test:ui
npm --prefix clawd-on-desk run build:ui
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Bundle
node --test clawd-on-desk/test/nyx-upgrade.test.js
node --test scripts/nyx-capture/*.test.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 smoke
```

Expected:

- the lines `JS  (npm test)     : ` and `PY  (uv run pytest): ` each followed by PASS
- exit code 0 from each npm --prefix line and each node --test line (Vitest and the TypeScript compiler print their own pass summary)
- `perf: bundle PASS` from `-Bundle`
- `All smokes passed.` from `smoke`, which includes the voice loop (new and classic chat), the vault migrate, restart and cleared phases, the upgrade fixture and the surface smoke
- `upgrade fixture ok: ` printed by the upgrade fixture step of the smoke

**2. Resource use (session A).** Start a dev Nyx with no extra arguments and leave it alone. In a second PowerShell window, within 30 seconds of the start, take the idle measurement; then open one new window (tray menu > Settings...), measure, close it, measure again, and compare. Quit Nyx from its tray menu afterwards and read the last line of the start window.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label idle -Seconds 60 -MeasureStartup
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label open -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label closed -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Compare -Label idle -OpenLabel open -ClosedLabel closed
```

Expected:

- `perf: PASS` from `-Compare` (see Current state: it exits 2 until the startup baseline is recorded)
- `Isolation check passed` as a line of the start window after Nyx quits

**3. The new windows (session B).** Start a dev Nyx with the debug port and the windows this gate covers (hello, chat, settings, palette and radial), then run the capture and accessibility checks from a second window. Quit Nyx from its tray menu afterwards.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello,ui:chat,ui:settings,ui:palette,ui:radial'
node scripts/nyx-capture/capture.cjs --port 9333 --label g2 --compare clawd-on-desk/test/visual-baselines
node scripts/nyx-capture/a11y.cjs --port 9333 --label g2
```

Before this step, set `required` in `clawd-on-desk/test/nyx-ui-surfaces.expected.json` to `["hello", "chat", "settings", "palette", "radial"]`, so that `a11y.cjs` fails when one of those windows is missing. For a one-off check without editing the file, add `--require <ids>` to the `a11y.cjs` line.

Expected:

- `visual: ` with 0 diff and 0 missing, for example "visual: 1 match, 0 diff, 0 missing" (see Current state for the baselines)
- `a11y: ` with 0 blocking, for example "a11y: 2 surfaces, 0 blocking"
- `Isolation check passed` after Nyx quits

**4. Command palette latency (session C).** The script drives the palette from the hello window, so open only that one, and do not open the palette yourself.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello'
node scripts/nyx-palette-latency.cjs --port 9333 --runs 10
```

Expected:

- `median cold open: ` followed by a number of milliseconds, at most 300 ("median cold open: 120 ms (budget 300 ms)")
- `within budget` on the next line, and exit code 0 (exit 1 means over budget, exit 2 means it could not measure)
- `Isolation check passed` after Nyx quits

**5. CI.** Push the branch and run `/nyx-ci` (it runs the commands below). Both workflows must be green and the build run's `Check packaged UI` step must have succeeded.

```cmd
git push -u origin HEAD
gh run list --commit <head sha> --json databaseId,workflowName,status,conclusion
gh run watch <run id> --exit-status
gh run view <build run id> --json jobs --jq '.jobs[].steps[] | [.name, .conclusion] | @tsv'
```

Expected: the CI and Preview build runs conclude success, and the step list has the line `Check packaged UI` followed by a tab and success.

**By hand, in the dev profile (no command prints a pass for these):**

- Tray menu > Settings... opens the new Settings window with twelve sections; Advanced > Open classic settings opens the old one.
- Settings > Shortcuts: **Change** a shortcut and press new keys; `Esc` cancels; **Reset** and **Reset all** restore the defaults listed in `docs/USER-GUIDE.md`.
- `Ctrl+Shift+Alt+Space` opens the command palette from another app; typing filters actions; `Esc` closes it.
- Press and hold the pet for half a second (or right-click it): the radial menu opens; the arrow keys move, `L` switches to the list view, `Esc` closes.

## G3 (version 0.22.0)

**Covers:** the mood engine and pets, the voice interface and the memory manager.

**1. Tests, types, bundle and smokes.** From the repo root, in PowerShell. The smokes open and close Electron windows themselves.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 test
npm --prefix clawd-on-desk run typecheck:ui
npm --prefix clawd-on-desk run test:ui
npm --prefix clawd-on-desk run build:ui
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Bundle
node --test clawd-on-desk/test/nyx-upgrade.test.js
node --test scripts/nyx-capture/*.test.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 smoke
```

Expected:

- the lines `JS  (npm test)     : ` and `PY  (uv run pytest): ` each followed by PASS
- exit code 0 from each npm --prefix line and each node --test line (Vitest and the TypeScript compiler print their own pass summary)
- `perf: bundle PASS` from `-Bundle`
- `All smokes passed.` from `smoke`, which includes the voice loop (new and classic chat), the vault migrate, restart and cleared phases, the upgrade fixture and the surface smoke
- `upgrade fixture ok: ` printed by the upgrade fixture step of the smoke

**2. Resource use (session A).** Start a dev Nyx with no extra arguments and leave it alone. In a second PowerShell window, within 30 seconds of the start, take the idle measurement; then open one new window (tray menu > Settings...), measure, close it, measure again, and compare. Quit Nyx from its tray menu afterwards and read the last line of the start window.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label idle -Seconds 60 -MeasureStartup
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label open -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label closed -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Compare -Label idle -OpenLabel open -ClosedLabel closed
```

Expected:

- `perf: PASS` from `-Compare` (see Current state: it exits 2 until the startup baseline is recorded)
- `Isolation check passed` as a line of the start window after Nyx quits

**3. The new windows (session B).** Start a dev Nyx with the debug port and the windows this gate covers (the windows of G2 plus the pet gallery), then run the capture and accessibility checks from a second window. Quit Nyx from its tray menu afterwards.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello,ui:chat,ui:settings,ui:palette,ui:radial,ui:gallery'
node scripts/nyx-capture/capture.cjs --port 9333 --label g3 --compare clawd-on-desk/test/visual-baselines
node scripts/nyx-capture/a11y.cjs --port 9333 --label g3
```

Before this step, set `required` in `clawd-on-desk/test/nyx-ui-surfaces.expected.json` to `["hello", "chat", "settings", "palette", "radial"]` (unchanged from G2), so that `a11y.cjs` fails when one of those windows is missing. For a one-off check without editing the file, add `--require <ids>` to the `a11y.cjs` line. Add `gallery` to the list only after a run in which `a11y.cjs` found its window.

Expected:

- `visual: ` with 0 diff and 0 missing, for example "visual: 1 match, 0 diff, 0 missing" (see Current state for the baselines)
- `a11y: ` with 0 blocking, for example "a11y: 2 surfaces, 0 blocking"
- `Isolation check passed` after Nyx quits

**4. Command palette latency (session C).** The script drives the palette from the hello window, so open only that one, and do not open the palette yourself.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello'
node scripts/nyx-palette-latency.cjs --port 9333 --runs 10
```

Expected:

- `median cold open: ` followed by a number of milliseconds, at most 300 ("median cold open: 120 ms (budget 300 ms)")
- `within budget` on the next line, and exit code 0 (exit 1 means over budget, exit 2 means it could not measure)
- `Isolation check passed` after Nyx quits

**5. CI.** Push the branch and run `/nyx-ci` (it runs the commands below). Both workflows must be green and the build run's `Check packaged UI` step must have succeeded.

```cmd
git push -u origin HEAD
gh run list --commit <head sha> --json databaseId,workflowName,status,conclusion
gh run watch <run id> --exit-status
gh run view <build run id> --json jobs --jq '.jobs[].steps[] | [.name, .conclusion] | @tsv'
```

Expected: the CI and Preview build runs conclude success, and the step list has the line `Check packaged UI` followed by a tab and success.

**By hand, in the dev profile (no command prints a pass for these):**

- Moods: while a reply is written the pet shows thinking, then speaking; push to talk (`Ctrl+Shift+Space`) shows listening.
- Gallery: command palette > **Browse pets** > **Load gallery** (the only time Nyx contacts petdex.dev) > **Install** a pet; it applies at once.
- Voice: the chat's mic button starts a hands-free conversation, and the voice row's settings gear (Test microphone, Test speaker) works, and the **Settings > Voice** preview plays.
- Memory manager: add, edit and delete a note, export and import, set the history length, switch **Recall recent chats**, and **Delete all memory** asks before it deletes. A **Nyx noticed** suggestion is saved only after you confirm it.
- Incognito: with it on, a chat is not listed in the Chats sidebar afterwards.

## G4 (version 0.23.0)

**Covers:** the new setup wizard, hardening and the upgrade test on the seeded 0.19.2 fixture. The real-profile install is optional and only when the owner asks.

**1. Tests, types, bundle and smokes.** From the repo root, in PowerShell. The smokes open and close Electron windows themselves.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 test
npm --prefix clawd-on-desk run typecheck:ui
npm --prefix clawd-on-desk run test:ui
npm --prefix clawd-on-desk run build:ui
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Bundle
node --test clawd-on-desk/test/nyx-upgrade.test.js
node --test scripts/nyx-capture/*.test.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 smoke
```

Expected:

- the lines `JS  (npm test)     : ` and `PY  (uv run pytest): ` each followed by PASS
- exit code 0 from each npm --prefix line and each node --test line (Vitest and the TypeScript compiler print their own pass summary)
- `perf: bundle PASS` from `-Bundle`
- `All smokes passed.` from `smoke`, which includes the voice loop (new and classic chat), the vault migrate, restart and cleared phases, the upgrade fixture and the surface smoke
- `upgrade fixture ok: ` printed by the upgrade fixture step of the smoke

**2. Resource use (session A).** Start a dev Nyx with no extra arguments and leave it alone. In a second PowerShell window, within 30 seconds of the start, take the idle measurement; then open one new window (tray menu > Settings...), measure, close it, measure again, and compare. Quit Nyx from its tray menu afterwards and read the last line of the start window.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label idle -Seconds 60 -MeasureStartup
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label open -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label closed -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Compare -Label idle -OpenLabel open -ClosedLabel closed
```

Expected:

- `perf: PASS` from `-Compare` (see Current state: it exits 2 until the startup baseline is recorded)
- `Isolation check passed` as a line of the start window after Nyx quits

**3. The new windows (session B).** Start a dev Nyx with the debug port and the windows this gate covers (the windows of G3 plus the setup wizard), then run the capture and accessibility checks from a second window. Quit Nyx from its tray menu afterwards.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello,ui:chat,ui:settings,ui:palette,ui:radial,ui:gallery,ui:onboarding'
node scripts/nyx-capture/capture.cjs --port 9333 --label g4 --compare clawd-on-desk/test/visual-baselines
node scripts/nyx-capture/a11y.cjs --port 9333 --label g4
```

Before this step, set `required` in `clawd-on-desk/test/nyx-ui-surfaces.expected.json` to `["hello", "chat", "settings", "palette", "radial", "onboarding"]`, so that `a11y.cjs` fails when one of those windows is missing. For a one-off check without editing the file, add `--require <ids>` to the `a11y.cjs` line.

Expected:

- `visual: ` with 0 diff and 0 missing, for example "visual: 1 match, 0 diff, 0 missing" (see Current state for the baselines)
- `a11y: ` with 0 blocking, for example "a11y: 2 surfaces, 0 blocking"
- `Isolation check passed` after Nyx quits

**4. Command palette latency (session C).** The script drives the palette from the hello window, so open only that one, and do not open the palette yourself.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello'
node scripts/nyx-palette-latency.cjs --port 9333 --runs 10
```

Expected:

- `median cold open: ` followed by a number of milliseconds, at most 300 ("median cold open: 120 ms (budget 300 ms)")
- `within budget` on the next line, and exit code 0 (exit 1 means over budget, exit 2 means it could not measure)
- `Isolation check passed` after Nyx quits

**5. CI.** Push the branch and run `/nyx-ci` (it runs the commands below). Both workflows must be green and the build run's `Check packaged UI` step must have succeeded.

```cmd
git push -u origin HEAD
gh run list --commit <head sha> --json databaseId,workflowName,status,conclusion
gh run watch <run id> --exit-status
gh run view <build run id> --json jobs --jq '.jobs[].steps[] | [.name, .conclusion] | @tsv'
```

Expected: the CI and Preview build runs conclude success, and the step list has the line `Check packaged UI` followed by a tab and success.

**6. Optional: install the green CI build over the owner's real profile (only when the owner asks).** The owner quits Nyx from the tray first.

```cmd
gh run list --workflow preview-mac.yml
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 install -Run <build run id>
```

Expected: the script prints `Backing up` with the profile path, installs silently through Task Scheduler and ends by printing three rollback lines. The owner starts Nyx from the Start menu and checks Settings > About for the version, that the setup wizard does not open, and that memory and chats are still there.

**By hand, in the dev profile (no command prints a pass for these):**

- Setup wizard from scratch: add `-Onboarding -Reset` to a `start` line. It walks through Welcome, About you, Engine, Model, Voice and Meet Nyx; the model step shows the download, or "The model is already on this PC."
- Upgrade: `nyx-upgrade.test.js` and the upgrade smoke (in `smoke`) prove that a 0.19.2 profile keeps its settings, notes and the recall setting, keeps the Cyber Cat pet, keeps the setup wizard closed and has update checks off.

## G5 (version 2.0.0)

**Covers:** the release gate for Nyx 2.0.0: every check of G1 to G4 on the final head, the documents, the version, a dry run of the release workflow, the owner's install and the publish. The program plan calls this gate 1.0.0 and includes deleting the old chat; the program ledger decided the release ships as 2.0.0 with the old chat kept as the fallback (Settings > Advanced), so the cutover audit (plan D Tasks 10 and 11) is not part of this gate.

**0. Version.** The integrator bumps the version before anything is built, because the installer is named after it.

```cmd
cd clawd-on-desk
npm version 2.0.0 --no-git-tag-version
cd ..
git diff --stat
```

Expected: git diff --stat lists the two files clawd-on-desk/package.json and clawd-on-desk/package-lock.json (it may also list the documents of this release; nothing else under clawd-on-desk).

**1. Tests, types, bundle and smokes.** From the repo root, in PowerShell. The smokes open and close Electron windows themselves.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 test
npm --prefix clawd-on-desk run typecheck:ui
npm --prefix clawd-on-desk run test:ui
npm --prefix clawd-on-desk run build:ui
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Bundle
node --test clawd-on-desk/test/nyx-upgrade.test.js
node --test scripts/nyx-capture/*.test.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 smoke
```

Expected:

- the lines `JS  (npm test)     : ` and `PY  (uv run pytest): ` each followed by PASS
- exit code 0 from each npm --prefix line and each node --test line (Vitest and the TypeScript compiler print their own pass summary)
- `perf: bundle PASS` from `-Bundle`
- `All smokes passed.` from `smoke`, which includes the voice loop (new and classic chat), the vault migrate, restart and cleared phases, the upgrade fixture and the surface smoke
- `upgrade fixture ok: ` printed by the upgrade fixture step of the smoke

**2. Resource use (session A).** Start a dev Nyx with no extra arguments and leave it alone. In a second PowerShell window, within 30 seconds of the start, take the idle measurement; then open one new window (tray menu > Settings...), measure, close it, measure again, and compare. Quit Nyx from its tray menu afterwards and read the last line of the start window.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label idle -Seconds 60 -MeasureStartup
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label open -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Label closed -Seconds 60
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-perf.ps1 -Compare -Label idle -OpenLabel open -ClosedLabel closed
```

Expected:

- `perf: PASS` from `-Compare` (see Current state: it exits 2 until the startup baseline is recorded)
- `Isolation check passed` as a line of the start window after Nyx quits

**3. The new windows (session B).** Start a dev Nyx with the debug port and the windows this gate covers (the windows of G4 plus the gallery and the call brief list), then run the capture and accessibility checks from a second window. Quit Nyx from its tray menu afterwards.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello,ui:chat,ui:settings,ui:palette,ui:radial,ui:gallery,ui:brief,ui:onboarding'
node scripts/nyx-capture/capture.cjs --port 9333 --label g5 --compare clawd-on-desk/test/visual-baselines
node scripts/nyx-capture/a11y.cjs --port 9333 --label g5
```

Before this step, set `required` in `clawd-on-desk/test/nyx-ui-surfaces.expected.json` to `["hello", "chat", "settings", "palette", "radial", "onboarding"]` (the windows of G4), so that `a11y.cjs` fails when one of those windows is missing. For a one-off check without editing the file, add `--require <ids>` to the `a11y.cjs` line. Add `gallery` and `brief` only after a run in which `a11y.cjs` found their windows; step 1's surface smoke already proves that every surface renders against a fake engine, but not that it passes the accessibility rules.

Expected:

- `visual: ` with 0 diff and 0 missing, for example "visual: 1 match, 0 diff, 0 missing" (see Current state for the baselines)
- `a11y: ` with 0 blocking, for example "a11y: 2 surfaces, 0 blocking"
- `Isolation check passed` after Nyx quits

**4. Command palette latency (session C).** The script drives the palette from the hello window, so open only that one, and do not open the palette yourself.

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 start -DebugPort 9333 -AppArgs '--nyx-open=ui:hello'
node scripts/nyx-palette-latency.cjs --port 9333 --runs 10
```

Expected:

- `median cold open: ` followed by a number of milliseconds, at most 300 ("median cold open: 120 ms (budget 300 ms)")
- `within budget` on the next line, and exit code 0 (exit 1 means over budget, exit 2 means it could not measure)
- `Isolation check passed` after Nyx quits

**5. CI.** Push the branch and run `/nyx-ci` (it runs the commands below). Both workflows must be green and the build run's `Check packaged UI` step must have succeeded.

```cmd
git push -u origin HEAD
gh run list --commit <head sha> --json databaseId,workflowName,status,conclusion
gh run watch <run id> --exit-status
gh run view <build run id> --json jobs --jq '.jobs[].steps[] | [.name, .conclusion] | @tsv'
```

Expected: the CI and Preview build runs conclude success, and the step list has the line `Check packaged UI` followed by a tab and success.

**6. Documents.**

```cmd
git grep -n -F "0.19" -- README.md
node -p "require('./clawd-on-desk/package.json').version"
git grep -n -E "^## \[" -- CHANGELOG.md
```

Expected: the first line prints nothing and exits 1, so the README names no 0.19 version; node -p prints 2.0.0; the changelog headings list [Unreleased] first, then [2.0.0] with a date, written as ## [2.0.0] - YYYY-MM-DD (set the date on the day it is published).

**7. Release dry run.** Do this before tagging, because tags are never moved. After `/nyx-ci` gives the build run id and the head SHA, write `.nyx-dev/release-inputs-2.0.0.json` with string values only (gh rejects JSON booleans): `run_id` (the build run id), `version` ("2.0.0"), `notes` (the 2.0.0 entry of the changelog) and `publish` ("false"). The workflow must exist on `main`; run it with `--ref main`.

```cmd
Get-Content .nyx-dev/release-inputs-2.0.0.json | gh workflow run nyx-release.yml --ref main --json
gh run list --workflow nyx-release.yml --limit 1
gh run watch <release run id> --exit-status
gh run view <release run id>
```

Expected: the run succeeds, and its summary has the heading `### Nyx ` followed by 2.0.0, a line reading "- tag nyx-preview-2.0.0: nyx-preview-2.0.0 does not exist yet" (a warning, because the tag is not pushed yet; the matching text is `does not exist yet`) and the line `- publish: ` followed by false. It publishes nothing.

**8. Owner approval, tag and publish.** After the owner approves the notes and the install check below, tag the head SHA of the build run, push the tag, run the dry run again, then publish with `publish` set to "true" in the same JSON file.

```cmd
git tag nyx-preview-2.0.0 <head sha>
git push origin nyx-preview-2.0.0
Get-Content .nyx-dev/release-inputs-2.0.0.json | gh workflow run nyx-release.yml --ref main --json
gh release view nyx-preview-2.0.0 --json isPrerelease,assets
```

Expected: the second dry run's log has `tag check: ` followed by ok, and its summary has the line "- tag nyx-preview-2.0.0: ok" and `- publish: ` followed by false. After the publish run, `gh release view` shows isPrerelease true and the assets Nyx-Setup-2.0.0-x64.exe and SHA256SUMS.txt (and the macOS dmg only if the build run made one).

**9. Real-profile install, only when the owner asks.** The owner quits Nyx from the tray. Then:

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1 install -Run <build run id>
```

Expected: the script prints `Backing up` with the profile path, installs silently through Task Scheduler and ends by printing three rollback lines. The owner starts Nyx from the Start menu and checks Settings > About for the version, that the setup wizard stays closed, that memory and chats are still there and that the pet is still Cyber Cat. Never force-kill the installed Nyx.

**By hand, in the dev profile (no command prints a pass for these):**

- **Owner only, still open:** a real Microsoft Teams or Zoho Meeting call. The offer appears, you choose a consent mode and click **Start recording**, the recording indicator stays visible, **Stop** ends it, and a brief appears with commitments you can check against what was said. Call briefs were validated on synthetic call audio and sample transcripts only.
- **Owner only, still open:** a 30-minute capture run: the recording runs the whole time without a stall, and the `audio` folder inside `nyx-calls` in the profile is empty after the brief is ready.
- **Owner only, still open:** read the four sample briefs in `docs/superpowers/specs/call-brief-samples` and say whether the commitments, quotes and email read as useful.
- Read `docs/superpowers/specs/chat-parity-checklist.md`: every limit it still lists appears under Known limits in `CHANGELOG.md`.

## Recording a gate

When a gate passes, the integrator writes one line in `docs/superpowers/LEDGER.md` with the date, the commit it ran on and any item that was waived, and commits the refreshed baselines and `required` list with it.
