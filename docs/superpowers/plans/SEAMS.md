# Nyx 1.0 seams (Wave 0)

Shared files the integrator owns, and the conventions that let each team work in its own files. Where a team plan says otherwise, this file wins.

## Rule for teams

Do not edit `src/main.js`, `src/prefs.js`, the pref validators in `updateRegistry` (`src/settings-actions.js`), `src/nyx-ui-surfaces.js`, `src/nyx-ui-domains.js`, the core domains `src/nyx-ui-{app,settings,store}.js`, `src/preload*.js`, `nyx-ui/src/main.tsx`, `nyx-ui/src/App.tsx`, `nyx-ui/src/surfaces/registry.ts`, `nyx-ui/src/lib/bridge.ts`, `clawd-on-desk/package.json` or `nyx-ui/package.json` (and their lockfiles). Plan steps that say "add a line to main.tsx" are replaced by the surface directory convention below. List the change you need under "Requests to the integrator" in your plan or report. Your surface's entry in `nyx-ui-surfaces.js` already exists; ask for a change rather than editing it.

## Host domain modules (main process)

A file `clawd-on-desk/src/nyx-ui-<name>.js` is loaded automatically when `<name>` is in `CONVENTION_DOMAINS` (`memory, tasks, palette, radial, engine, personality, voiceSetup, advanced, onboarding, chat, mood, pets, brief`; camelCase names map to kebab files, so `voiceSetup` is `nyx-ui-voice-setup.js`). A new name is a request to the integrator.

```js
"use strict";
function create(deps) {
  return {
    handlers: {                       // nyx.invoke("<name>", "list", payload)
      list: (payload, { sender }) => deps.store.read().tasks,
    },
    start() {},                       // optional: once, after app ready (never at registration)
    dispose() {},                     // optional: on quit
    toggle() {},                      // optional API for main.js: nyxUi.modules.<name>.toggle()
  };
}
module.exports = { create };          // module-level start(deps)/dispose(deps) also work
```

- `create(deps)` runs at registration, before the app is ready and before main.js has created the chat, onboarding and menu. Keep `deps` and read late values inside handlers or `start()`; do not destructure them in `create`. Do no I/O, timers, event subscriptions or calls into `deps` in `create`; put them in `start()`.
- A missing file is skipped silently. A module that throws on load or in `create`, or returns no `handlers` object, is logged and skipped; the app keeps running. Errors in `start`/`dispose` are logged.
- Handlers return plain cloneable data (no BrowserWindow, no functions). Throwing rejects the renderer's promise with the message.
- This supersedes the plans' `register(registry, deps)` form for team domains. The integrator wires the plans' main.js calls through `nyxUi.modules.<name>` (for example `nyxUi.modules.palette?.toggle()`).
- Tests: `registerAll(registry, deps, { exists, load, log })` takes an injected loader; see `test/nyx-ui-domains.test.js`.

**deps** (one bag, built in main.js): `host` and `nyxUiHost` (the same object: `open(id)`, `close(id)`, `isOpen(id)`, `hold(id, reason) -> release()`, `broadcast`, `closeForSender`, `getSurfaceForSender`), `settingsController`, `settingsWindowRuntime`, `store` (`read()`, `update(mutator)`), `app`, `shell`, `screen`, `powerMonitor`, `getPetBounds()`, `getWorkAreaFor(rect)`, `minicpmChat` (getter, null until created), `onboarding` (getter), `getMenu()`, `getMenuCtx()`, `broadcast(domain, event, payload)`, `log(...args)`, `getPrefs()` (settings snapshot), `codexPetMain` and `shortcutRuntime` (getters, set after registration). Write settings only through `deps.settingsController`. The host also has `send(id, domain, event, data)` (a push to one open surface) and `minimizeForSender(webContents)`.

Core domains: `app` (`getInfo`, `closeSurface`, `minimize`, `openSurface({ id, section? })`, `openExternal({ url })`), `settings` (`getSnapshot`, `command({ action, payload })`, `update({ key, value })`, `resetToDefaults()`, `getShortcutFailures()`, `enterShortcutRecording({ actionId })`, `exitShortcutRecording()`; `tgMigration` and `autoApproveAllPermissions` are refused), `store` (`read`, `patch(ops)`).

- `app.openSurface({ id, section })`: a new window opens with `?section=<section>`; an open one is focused and gets the push `app:section` `{ section }` (Settings listens for it). `section` is a lowercase id (`/^[a-z][a-z0-9-]{0,39}$/`).
- `app.openExternal({ url })` opens `https://github.com/...` links only (no other host, scheme, port or credentials) and rejects anything else.
- `settings.resetToDefaults()` writes `RESET_PREF_KEYS` (`src/nyx-ui-settings.js`) back to the prefs.js defaults, then `resizePet` and `resetAllShortcuts`; the first refusal stops it and answers `{ status: "error", message, key|action }`. It never touches `nyxProfile`, `lang`, the pet theme, onboarding or memory. `nyx-ui/src/surfaces/settings/resetDefaults.ts` mirrors the list; the UI asks for confirmation.
- `settings.enterShortcutRecording({ actionId })` unregisters that action's global shortcut for the calling window while the page records keys itself; `exitShortcutRecording()` or closing the window registers it again unless the binding changed.
- Pushes: `pets:drop` (the dropped files) reaches an already open drop card on a second drop.

## Surfaces

- Window options: one entry per id in `src/nyx-ui-surfaces.js`: `width, height, frame, transparent, alwaysOnTop, anchor ("pet"|"center"|"cursor"), idleCloseMs, material`, optional `resizable, minWidth, minHeight`. Entries exist for `hello, chat, settings, onboarding, palette, radial, dropcard, gallery`. `classic-settings` is `{ external: true }`: `host.open("classic-settings")` calls the opener main.js registered (the vanilla settings window) and creates no nyx-ui page, so window-level smokes must skip external entries.
- Keep a surface alive while busy: `const release = host.hold(id, "streaming")`; call `release()` when done. Every hold must be released; closing the window drops its holds.
- Renderer: create `nyx-ui/src/surfaces/<id>/index.tsx` with a default-export component `({ bridge }: { bridge: NyxBridge })`. `surfaces/registry.ts` finds it with `import.meta.glob` (`SURFACE_REGISTRY`) and Vite splits it into its own chunk. No shared file changes.
- The shell wraps every surface in a `TooltipProvider`; a surface that shows toasts mounts its own `<Toaster />` from `@/components/ui/sonner`. A transparent surface (palette, radial, dropcard) makes the page transparent from its own CSS, for example `body:has([data-nyx-surface="palette"]) { background: transparent; }`, because `globals.css` paints `body` with the theme background.
- The shell renders it inside `<div data-nyx-surface="<id>">`, shows a loading status while the chunk loads, and closes the window on Escape unless an element called `preventDefault()` (onboarding never closes on Escape). Theme: `<html data-theme="light|dark">` and the `--nyx-*` tokens through the shadcn variables.
- Shared dependencies are installed: react-markdown, remark-gfm, lowlight, highlight.js, cmdk, lucide-react, sonner, axe-core (dev), and these shadcn components under `@/components/ui`: accordion alert avatar badge button card checkbox command context-menu dialog dropdown-menu hover-card input label popover progress radio-group scroll-area select separator sheet skeleton slider sonner switch tabs textarea toggle toggle-group tooltip. `sonner.tsx` reads the theme from `<html data-theme>` (no next-themes).
- Dev open: `nyx-dev start -AppArgs '--nyx-open=ui:<id>'` opens a nyx-ui surface; bare `chat`, `settings`, `dashboard` open the old windows.

## Screenshots (visual gate)

```
npm --prefix clawd-on-desk/nyx-ui run build
node clawd-on-desk/nyx-ui/tools/shot.mjs --surface <id> --theme light|dark [--size 420x640] [--fixture path.json] [--out file.png]
    [--query key=value]... [--click "css selector"]... [--dist dir]
```

Options: `--query key=value` (repeatable; appended after `surface=<id>`, for example `--query section=memory` opens that Settings section), `--click "css selector"` (repeatable; clicked in order once the surface has rendered, to open a menu or dialog before the shot) and `--dist dir` (serve another build instead of `ui-dist`; `npm --prefix clawd-on-desk/nyx-ui exec vite -- build --outDir <dir>` makes one without touching `ui-dist`).

It serves `ui-dist`, opens `host.html?surface=<id>` in headless Edge or Chrome (playwright-core from `scripts/nyx-capture`; run `npm --prefix scripts/nyx-capture install` once) and writes `.nyx-dev/shots/ui/<id>-<theme>.png`. The fixture is a JSON object keyed `"domain.method"`; `invoke` resolves the value, or `undefined` for absent keys; `on()` never fires. Example: `nyx-ui/tools/fixtures/hello.json`. Open the PNGs and fix what looks wrong before reporting.

## Adding a pref

Ask the integrator. The integrator adds the key to `SCHEMA` in `src/prefs.js` (type, default, `enum` or `validate`), the matching validator to `updateRegistry` in `src/settings-actions.js` (the controller rejects keys without one), and tests in `test/prefs.test.js` and `test/settings-actions.test.js`. A changed default for existing profiles needs a migration (bump `CURRENT_VERSION`). Read prefs with `deps.getPrefs()` or `bridge.settings.getSnapshot()`; write with `bridge.settings.update(key, value)`.

Nyx keys now in the schema: `nyxProfile` (lightweight|balanced|performance, balanced), `nyxPersonality` (companion|professional|architect|creative|minimalist|custom, companion), `nyxPersonalityCustom` (string up to 600, ""), `nyxTheme` (system|light|dark), `nyxHighContrast`, `nyxReducedMotion`, `nyxLowResource`, `nyxSitOnTaskbar`, `nyxCursorFollow` (false), `nyxIdleStretch` (true), `nyxHistoryDays` (integer 1..365, 30), `nyxUiChat` (false). The id lists are exported from prefs.js as `NYX_PROFILE_IDS` and `NYX_PERSONALITY_IDS`; `nyx-profile.js` and `nyx-personality.js` should import them. Prefs v12: upgraders get `autoUpdateCheck: false` and keep cybercat when no theme was stored; new profiles default `autoUpdateCheck: false`.
