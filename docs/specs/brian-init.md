# Spec: brian-init

Status: approved on 2026-12-23. Parts 1 and 2 built

## Goal and users
One command that prepares any project, new or existing, so that Claude follows the same
process every time and machines check what machines can check.
Users: one developer and Claude.

## In scope
- The `/brian-init` command
- Rules, workflow skills, one check command, hooks and CI
- Any language, through a small config file

## Out of scope
- Application code and frameworks
- Multi-agent workflows
- Deployment

## User flow
1. The user opens a project and types `/brian-init`.
2. Claude detects the language and the existing lint, test and build commands.
3. Claude asks only what it cannot detect, in one round of at most 4 questions.
4. Claude shows the files it will add or change. The user approves.
5. Claude installs them on a branch, runs the checks and reports the result.

## Files installed in a project
| File | Purpose |
|---|---|
| `CLAUDE.md` | Shared rules plus a short project section |
| `.claude/skills/` | spec, plan, investigate, fix-bug, verify, create-verification, review, learn |
| `harness.json` | Commands and limits for this project |
| `scripts/check.mjs` | Runs every check; the same command is used locally, in hooks and in CI |
| `.claude/settings.json` | Hooks that run the checks and block dangerous commands |
| `.vscode/tasks.json` | Runs `check` in VS Code and lists problems by line |
| `.github/workflows/check.yml` | Runs the same checks on every push, which also covers pull requests |

## Requirements
- R1. Works on an empty folder and on an existing project.
- R2. Never overwrites an existing file without showing the change first.
- R3. Lint, test and build commands live only in `harness.json`.
- R4. A step with no command is reported as "not configured", never as passed.
- R5. `check` fails when lint, test or build fails.
- R6. `check` fails when added lines contain a likely secret or a skipped or focused test.
- R7. `check` fails when comments exceed a set share of the added lines (default 10%).
  Changes under 20 added lines are exempt, because one useful comment would fail them.
  Licence headers, tool directives and public API docs do not count.
- R8. R6 and R7 look only at added lines, so old code does not block new work.
- R9. A hook runs `check` before Claude finishes a task that changed code. It skips a state
  that already passed, and sends Claude back once per task, so it cannot loop.
- R10. A hook blocks force-push, and direct commits, merges and pushes to `main`. It guards
  against mistakes; branch protection on GitHub is the real barrier.
- R14. `/brian-init` asks who the commit author is. A hook blocks commits by anyone else.
- R11. CI runs the same `check` command and needs no paid service.
- R12. Running `/brian-init` again updates the shared parts and keeps the project's own settings.
- R13. Project-specific rules stay separate from shared rules.

## Rule and how it is enforced
| Rule | Enforced by |
|---|---|
| Lint, test and build pass | Machine: hook and CI |
| Few comments | Machine: limit on added lines. Judgment: `review` checks that comments explain why |
| No secrets, no skipped tests | Machine: hook and CI |
| No direct work on `main` | Machine: hook, plus branch protection where available |
| Bug fix comes with a test | Judgment: `fix-bug` and `review` |
| Spec before code, evidence before done | Judgment: skills |
| Single agent, short answers | Judgment: rules |

## Edge cases
- No tests yet: reported as not configured, and Claude proposes the first test.
- Several languages in one repository: one entry per folder in `harness.json`.
- Existing `CLAUDE.md`, hooks or CI: merged after the user sees the change.
- No GitHub repository: everything except CI still works.

## Assumptions
- A2. `check.mjs` needs Node.js 20 or later but no packages. The README says so.
- A3. Hooks run in Claude Code. In other places the check command and CI are the safety net.
- A4. Private repositories on a free GitHub plan may not support branch protection.

## Done checks
- D1 (R1, R4, R5): install into an empty, a JavaScript, a Python and a Java sample; each
  check passes on good code and fails on broken code.
- D2 (R6, R7, R8): a sample secret, skipped test and comment-heavy change each fail; the same
  content in old code does not.
- D3 (R2, R12, R13): a second run keeps edited project settings and rules.
- D4 (R9, R10): each hook is triggered once and blocks as described.
- D5 (R11): the workflow runs on GitHub, one passing run and one failing run.

## Build order
1. `check.mjs`, `harness.json` and their tests
2. Hooks and CI
3. `/brian-init` command and update behavior
4. Trial on a sample project, then a short README
