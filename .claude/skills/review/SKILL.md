---
name: review
description: Use before merging a branch, or when asked to review code. A single-agent review of the diff.
---

# Review

Read the full diff as if someone else wrote it. Check in this order:

1. Correctness: does it meet every "done" check?
2. Invariants: for each one, point to the test that proves it or give a counterexample
3. Edge cases: empty, repeated, slow, offline, two actions at once
4. Safety: secrets, untrusted input shown as HTML, trust placed in the client
5. Impact: which callers or saved data can break?
6. Simplicity: what can be deleted?

For each finding give `file:line`, a concrete way it fails, and its severity.
Leave out style opinions. If nothing is wrong, say so.
