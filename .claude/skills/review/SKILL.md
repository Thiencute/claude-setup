---
name: review
description: Use before merging a branch, or when asked to review code. A single-agent review of the diff.
---

# Review

Read the full diff as if someone else wrote it. Check in this order:

1. Correctness: does it meet every "done" check?
2. Edge cases: empty, repeated, slow, offline, two actions at once
3. Safety: secrets, untrusted input shown as HTML, trust placed in the client
4. Impact: which callers or saved data can break?
5. Simplicity: what can be deleted?

For each finding give `file:line`, a concrete way it fails, and its severity.
Leave out style opinions. If nothing is wrong, say so.
