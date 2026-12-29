---
name: verify
description: Use after every code change and before saying a task is done. Runs the real app and collects evidence.
---

# Verify

1. If the project has its own `verify-app` skill, follow it. If not, find how to run the app
   and suggest the `create-verification` skill.
2. Start the real app from the current code.
3. Use the changed behavior as a user would, on a phone-sized screen if it has a UI.
4. Try one edge case: empty input, repeated taps, a reload, or no network.
5. Check the console and logs for new errors.
6. Run the related tests, then the project's check command if it has one.
7. Capture evidence: test output, a screenshot, or both. Look at the screenshot.

Report in Vietnamese:
- Tested: each check and its result
- Not tested: anything skipped, and why
- Evidence: where to see it

If a check fails, the task is not done. Never weaken a test to pass.
