---
name: nyx-release
description: Publish a Nyx pre-release (tag plus GitHub release; Windows installer and, when the build has one, the macOS arm64 dmg) from a green CI build. Usage - /nyx-release <version>
argument-hint: <version>
disable-model-invocation: true
---

# Publish a Nyx pre-release

`<version>` is e.g. `0.19.1`. The release is tag `nyx-preview-<version>` plus the installer, the Apple Silicon dmg when the run built one, and `SHA256SUMS.txt` from a green `preview-mac.yml` run, created by `nyx-release.yml` (which must exist on `main`: GitHub only dispatches workflows from the default branch).

1. **Green build at this version.** `clawd-on-desk/package.json` `version` must equal `<version>`, because the installer is named after it. If not, bump it on a branch, commit, then follow `.claude/skills/nyx-ci/SKILL.md` (the owner can also type `/nyx-ci`) and wait for green. A push builds Windows only; for a release that includes Mac, also run `gh workflow run preview-mac.yml --ref <branch>`: the manual run builds Windows and the unsigned arm64 dmg (about 13 min, roughly 130 plan-minutes at the macOS rate) from one commit, and its run id is the *build run*. Note the build run id and the head SHA it built. Stop if `git ls-remote --tags origin nyx-preview-<version>` already lists the tag.
2. **Notes, then approval.** Find the previous tag with `git tag --list 'nyx-preview-*' --sort=-v:refname` (first line) and list `git log --oneline <previous tag>..<head SHA>`. Draft notes in the style of `gh release view <previous tag> --json body`: what is new in plain words, a backup warning when the vault or profile format changed, and the line "Built from commit <sha> by Actions run <id>. Unsigned." When the dmg is included, say it is Apple Silicon only, ad-hoc signed and not notarized (right-click Open, or clear quarantine), and that the Mac build has no voice or vault smokes in CI. **Show the notes to the owner and wait for their approval or edits.** Nothing is tagged or published before that.
3. **Tag.** `git tag nyx-preview-<version> <head SHA>` then `git push origin nyx-preview-<version>`. No workflow fires on `nyx-preview-*` tags.
4. **Dry run.** Write the inputs as JSON with string values only (`"run_id"`, `"version"`, `"notes"`, and `"publish": "false"`; gh rejects JSON booleans) and run `gh workflow run nyx-release.yml --ref main --json < inputs.json`. Find the run with `gh run list --workflow nyx-release.yml --limit 1` and `gh run watch <id> --exit-status`. Report the SHA-256 of each asset and the tag check from the job summary (`gh run view <id>` and the log).
5. **Publish, with the owner's OK.** Same inputs with `publish` true. Then `gh release view nyx-preview-<version> --json isPrerelease,assets` must show `isPrerelease: true` and every asset (installer, dmg if built, `SHA256SUMS.txt`).

Done when step 5's check passes and the release URL is reported. A failed dry run means nothing was published: fix the cause and rerun step 4.
