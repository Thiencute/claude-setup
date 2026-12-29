---
name: plan
description: Use before a change that touches several files, or before each part of an approved spec. Turns a request into a small, checkable plan.
---

# Plan

1. Restate the request in your own words, in one or two sentences.
2. Read the code involved. Note which callers and screens the change can affect.
3. List what is in scope and what is not.
4. List the invariants the change must keep, and how each one will be tested.
5. Define "done" as 3 to 6 checks a user could perform.
6. Split the work into parts that can each be run and tested alone.
7. Name the riskiest assumption. If a quick prototype can settle it, do that first.

Show the plan in Vietnamese in under 15 lines. Wait for approval only when the work is
large, costly or hard to undo. Otherwise continue.
