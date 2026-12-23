# claude-setup

A base for starting projects with Claude: shared rules, workflow skills and one check command.
See the [spec](docs/specs/brian-init.md) for the full plan.

Status: part 1 of 4, the check command, is built. Hooks, CI and `/brian-init` are not built yet.

## Requirements
- [Node.js](https://nodejs.org) 20 or later, in every project that uses the check command, whatever its language
- Git

Check with `node --version` and `git --version`. No npm packages are needed.

## Check command
Copy `template/harness.json` and `template/scripts/check.mjs` into a project, fill in its commands, then run:

```
node scripts/check.mjs
```

| Setting in `harness.json` | Meaning |
|---|---|
| `base` | Branch that changes are compared with |
| `projects` | Folders, each with its own `lint`, `test` and `build` command |
| `comments.maxPercent` | Highest share of comment lines among added lines |
| `comments.minAddedLines` | Smaller changes skip the comment limit |
| `ignore` | Paths left out of the secret, disabled test and comment checks, such as `vendor/**` |

Exit codes: 0 passed, 1 a check failed, 2 the setup is wrong.
An empty command is reported as "not configured", never as passed.

## Develop
```
node --test tests/*.test.mjs
```
