# claude-setup

A base for starting projects with Claude: shared rules, workflow skills and one check command.
See the [spec](docs/specs/brian-init.md) for the full plan.

Status: the check command, hooks, CI and VS Code task are built. `/brian-init` is not built yet.

## Requirements
- [Node.js](https://nodejs.org) 20 or later, in every project that uses the check command, whatever its language
- Git

Check with `node --version` and `git --version`. No npm packages are needed.

## Check command
Until `/brian-init` exists, copy everything in `template/` into a project, fill in the commands in
`harness.json`, then run:

```
node scripts/check.mjs
```

| Setting in `harness.json` | Meaning |
|---|---|
| `base` | Branch that changes are compared with |
| `author` | Name and email that Claude must commit with, as `Name <email>`. Empty means no check |
| `projects` | Folders, each with its own `lint`, `test` and `build` command |
| `comments.maxPercent` | Highest share of comment lines among added lines |
| `comments.minAddedLines` | Smaller changes skip the comment limit |
| `ignore` | Paths left out of the secret, disabled test and comment checks, such as `vendor/**` |

Exit codes: 0 passed, 1 a check failed, 2 the setup is wrong.
An empty command is reported as "not configured", never as passed.

## Where it runs
| Place | How |
|---|---|
| Any terminal | `node scripts/check.mjs` |
| VS Code, Cursor | Terminal > Run Task > check. Problems appear by line in the Problems tab |
| Claude Code | Before Claude finishes a task. Force-push and direct changes to `main` are blocked |
| GitHub | On every push. Add steps to `check.yml` that install what the project needs |

To make a failed check block merging, protect `main` in the GitHub repository settings and require the
`check` job. Private repositories may need a paid plan for this.

## Develop
This repository uses its own template. After editing `template/`, copy the changes to the root;
a test fails if they differ.

```
node --test tests/*.test.mjs
```
