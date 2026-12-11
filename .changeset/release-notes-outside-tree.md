---
"quality-gate": patch
---

The release workflow no longer commits its release notes: `reusable-release.yml` writes them to `$RUNNER_TEMP/notes.md`, outside the working tree, so `chore(release)` commits no `notes.md` that fails the project's format check. A first release (no tag yet) takes its notes from the merged release pull request instead of the whole history, and `release-notes` reads the merged pull requests in one `gh pr list` call instead of one API call per commit.
