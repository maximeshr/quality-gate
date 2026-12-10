---
"quality-gate": patch
---

`release-notes` finds the pull requests of the range in one `gh pr list` query instead of one API call per commit, so a first release (no tag yet, the whole history) takes seconds instead of an hour, and the commit list keeps the 100 most recent commits to fit GitHub's body limit. The release workflow writes the notes outside the checkout, so they no longer land in the release commit as `notes.md` (delete it if a release added it).
