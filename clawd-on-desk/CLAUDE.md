@AGENTS.md

## Nyx addendum

AGENTS.md above describes the upstream app. Nyx adds to it:

- Nyx host code lives in `src/nyx-*.js` and `src/minicpm-*.js`, wired up from `src/main.js`. Put new Nyx behaviour in those files so the vendored upstream files stay close to upstream.
- `src/minicpm-chat-renderer.js:55` hardcodes `http://127.0.0.1:18765` for the sidecar. `MINICPM_PORT` does not reach the renderer, so two instances cannot run side by side.
- `npm test` runs `test/*.test.js` only. The Electron smokes (`test/nyx-voice-smoke.cjs`, `test/nyx-windows-smoke.cjs`) need `RUNNER_TEMP` set and `ELECTRON_RUN_AS_NODE` cleared; run them with `nyx-dev smoke` from the repo root (see the root CLAUDE.md).
- Run the app from source with `nyx-dev start`, never bare `npm start`: bare `npm start` opens the owner's real profile and re-registers their Claude/Codex hooks.
