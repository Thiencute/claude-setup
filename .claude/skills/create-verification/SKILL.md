---
name: create-verification
description: Use once per project, when it first runs, or when its screens change a lot. Creates the project's own verify-app skill.
---

# Create a verification skill

Create `.claude/skills/verify-app/SKILL.md` in the project with these sections:

- Check: one command that runs lint, type check, tests and build, and fails if any of them fails
- Launch: the exact command and address, and how to know the app is ready
- Doctor: quick checks that the environment works
- Drive: how to click, type and read state automatically
- Evidence: how to take screenshots and where to save them
- Cleanup: how to stop everything that was started

Add `features.md` beside it: one row per feature, with where it is, how to reach it and what
correct behavior looks like.

Prove it works: follow the new skill once from start to finish and fix any step that fails.
When a feature changes later, update its row in the same change.
