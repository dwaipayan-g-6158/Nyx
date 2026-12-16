---
name: nyx-ci
description: Push this branch, watch CI (unit tests and Windows installer build) to green, then offer to install the build.
disable-model-invocation: true
---

# Push and watch CI

1. **Branch.** Work on a `feat/`, `fix/` or `chore/` branch; `main` only moves by fast-forward, so ask the owner before pushing it. Show `git status --short` if the tree is dirty and ask before committing.
2. **Push.** `git push -u origin HEAD`, then `git rev-parse HEAD` for the head SHA.
3. **Find the runs.** Two workflows start for that SHA: `CI` (`ci.yml`, about 3 min) and `Preview build` (`preview-mac.yml`, 5–7 min; its macOS job is skipped off `preview/**` branches). Run `gh run list --commit <sha> --json databaseId,workflowName,status,conclusion` until both appear (up to a minute).
4. **Watch both** in parallel as background tasks: `gh run watch <id> --exit-status`.
5. **Failure.** For each failed run, `gh run view <id> --log-failed | tail -n 80`. Report workflow, job, step and that tail. Point at the local repro: `nyx-dev test` for `CI`, `nyx-dev smoke` for a smoke step in the build (`nyx-dev` is defined in the root CLAUDE.md). Fix and push only when asked.
6. **Green.** Report both run ids; the `Preview build` id is the *build run*. Offer, without running them:
   - `nyx-dev install -Run <build run id>`: the owner quits Nyx from the tray first; it backs up `%APPDATA%\nyx`, then installs silently through Task Scheduler (about 30 s) and checks the version. The owner starts Nyx from the Start menu afterwards.
   - `/nyx-release <version>` to publish it.

Done when both runs have concluded and the report above is given.
