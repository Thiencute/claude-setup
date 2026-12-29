---
name: fix-bug
description: Use for any bug, error, crash or failing test. Finds the root cause and proves the fix with a test.
---

# Fix a bug

1. Reproduce it. Record the exact steps, and the expected and actual result.
2. If it cannot be reproduced, add logging or ask for details. Do not guess at a fix.
3. List possible causes and rule them out with evidence.
4. Write a test that fails because of the bug. Run it and see it fail.
   If the bug broke an invariant, test the invariant, not only this one input.
5. Fix the root cause with the smallest change.
6. Run the new test, then the related tests.
7. Search for the same mistake elsewhere and report what you find.
8. Run the `verify` skill.

Stop after two failed attempts. Report what was ruled out and the next best step.
