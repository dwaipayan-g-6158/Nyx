---
name: nyx-ci
description: Push this branch, watch CI (unit tests and Windows installer build) to green, then offer to install the build.
disable-model-invocation: true
---

# Push and watch CI

1. **Branch and tree.** Work on a `feat/`, `fix/` or `chore/` branch; `main` only moves by fast-forward, so ask the owner before pushing it (`nyx-dev ci` refuses `main`). If `git status --short` shows changes, say they are not in the push and ask before committing them.
2. **Run it.** `nyx-dev ci` (`nyx-dev` is defined in the root CLAUDE.md). It pushes with `git push -u origin HEAD`, waits for the two runs of that commit (`CI`, about 3 min, and `Preview build`, 5–7 min; its macOS job is skipped off `preview/**` branches), polls them to the end and reports. It blocks for up to 25 minutes, so start it as a background task and keep working.
3. **Red.** The output names each failed workflow, job and step and ends with the last 60 lines of the failed log, then the local repro (`nyx-dev test` for `CI`, `nyx-dev smoke` for a smoke step in the build). Report that. Fix and push only when asked.
4. **Green.** It prints the `CI` run id and the `Preview build` run id, which is the *build run*. Offer, without running them:
   - `nyx-dev install -Run <build run id>`: the owner quits Nyx from the tray first; it backs up `%APPDATA%\nyx`, then installs silently through Task Scheduler (about 30 s) and checks the version. The owner starts Nyx from the Start menu afterwards.
   - `/nyx-release <version>` to publish it.

Done when both runs have concluded and the report above is given.
