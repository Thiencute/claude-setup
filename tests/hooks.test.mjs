import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function sample(t, branch = "work", testCommand = "") {
  const root = mkdtempSync(join(tmpdir(), "hooks-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(REPO, "template"), root, { recursive: true });
  const project = {
    write: (path, content) => writeFileSync(join(root, path), content),
    read: (path) => readFileSync(join(root, path), "utf8"),
    git(...args) {
      const identity = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"];
      const result = spawnSync("git", [...identity, ...args], { cwd: root, encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    },
    hook(script, input) {
      const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, "scripts", script)], {
        cwd: root,
        encoding: "utf8",
        input: JSON.stringify({ cwd: root, ...input }),
      });
      return { code: status, out: stdout + stderr };
    },
    guard: (command) => project.hook("guard.mjs", { tool_name: "Bash", tool_input: { command } }),
    stop: (retried = false) => project.hook("stop-check.mjs", { stop_hook_active: retried }),
  };
  project.write("harness.json", JSON.stringify({ projects: [{ path: ".", test: testCommand }] }));
  project.git("init", "-qb", "main");
  project.git("add", "-A");
  project.git("commit", "-qm", "start");
  project.git("update-ref", "refs/remotes/origin/main", "HEAD");
  if (branch !== "main") project.git("checkout", "-qb", branch);
  return project;
}

const BLOCKED_ON_WORK = [
  "git push --force",
  "git push -f origin work",
  "git push -uf origin work",
  "git push --force-with-lease",
  "git push origin +work",
  "npm test && git push --force",
  "git -C . push --force",
  "git push origin main",
  "git push origin work:main",
  "git push origin HEAD:refs/heads/main",
  "git checkout main && git merge work",
  "git switch main; git commit -m x",
];
const ALLOWED_ON_WORK = [
  "git push -u origin work",
  "git push origin HEAD",
  "git commit -m 'never git push --force; git push origin main'",
  "git status && git log --oneline",
  "cat > a.md <<'EOF'\ngit push --force\nEOF",
  "echo git push --force",
  "git fetch --force",
  "git checkout -- main",
];
const BLOCKED_ON_MAIN = ["git commit -m x", "git push", "git push origin HEAD", "git merge work"];
const ALLOWED_ON_MAIN = ["git checkout -b fix && git commit -m x", "git pull", "git status"];

for (const [branch, blocked, allowed] of [
  ["work", BLOCKED_ON_WORK, ALLOWED_ON_WORK],
  ["main", BLOCKED_ON_MAIN, ALLOWED_ON_MAIN],
])
  test(`guard on ${branch} blocks risky git commands and allows the rest`, (t) => {
    const project = sample(t, branch);
    for (const command of blocked) {
      const { code, out } = project.guard(command);
      assert.equal(code, 2, command);
      assert.match(out, /^Blocked: /);
    }
    for (const command of allowed) {
      const { code, out } = project.guard(command);
      assert.equal(code, 0, `${command}: ${out}`);
    }
  });

test("guard allows the first commit and first push of a new repository", (t) => {
  const project = sample(t, "main");
  project.git("update-ref", "-d", "refs/remotes/origin/main");
  assert.equal(project.guard("git push -u origin main").code, 0);
  project.git("checkout", "-q", "--orphan", "fresh");
  project.git("branch", "-D", "main");
  project.git("symbolic-ref", "HEAD", "refs/heads/main");
  assert.equal(project.guard("git commit -m first").code, 0);
});

test("guard blocks commits by anyone but the configured author", (t) => {
  const project = sample(t);
  const author = "Ann Lee <ann@example.com>";
  project.write("harness.json", JSON.stringify({ author, projects: [{ path: "." }] }));
  project.git("config", "user.name", "Claude");
  project.git("config", "user.email", "bot@example.com");
  const blocked = project.guard("git commit -m x");
  assert.equal(blocked.code, 2);
  assert.match(blocked.out, /git config author\.name "Ann Lee"/);
  assert.equal(project.guard(`git commit --author="${author}" -m x`).code, 0);
  project.git("config", "author.name", "Ann Lee");
  project.git("config", "author.email", "ann@example.com");
  assert.equal(project.guard("git commit -m x").code, 0);
  assert.equal(project.guard("git -c author.name=Bot commit -m x").code, 2);
  assert.equal(project.guard("GIT_AUTHOR_NAME=Bot git commit -m x").code, 2);
  assert.equal(project.guard("git commit --author 'Bot <b@example.com>' -m x").code, 2);
});

test("stop hook stays quiet when nothing changed", (t) => {
  assert.deepEqual(sample(t, "work", "exit 1").stop(), { code: 0, out: "" });
});

test("stop hook sends Claude back once, then warns the user", (t) => {
  const project = sample(t, "work", "exit 1");
  project.write("a.js", "let a;\n");
  const first = project.stop();
  assert.equal(first.code, 2);
  assert.match(first.out, /FAILED\s+test[\s\S]*The check failed/);
  const second = project.stop(true);
  assert.equal(second.code, 0);
  assert.match(JSON.parse(second.out).systemMessage, /still fails/);
});

test("stop hook skips a state that passed and checks again after a change", (t) => {
  const project = sample(t, "work", "node count.mjs");
  project.write(".gitignore", "runs\n");
  project.write("runs", "");
  project.write("count.mjs", 'import { appendFileSync } from "node:fs";\nappendFileSync("runs", "x");\n');
  assert.equal(project.stop().code, 0);
  project.stop();
  assert.equal(project.read("runs"), "x");
  project.write("a.js", "let a;\n");
  project.stop();
  assert.equal(project.read("runs"), "xx");
  assert.equal(project.git("diff", "--cached", "--name-only"), "");
});

test("stop hook also checks work that is already committed", (t) => {
  const project = sample(t, "work", "exit 1");
  project.write("a.js", "let a;\n");
  project.git("add", "-A");
  project.git("commit", "-qm", "work");
  assert.equal(project.stop().code, 2);
});

test("the VS Code task finds file, line and message in the check output", (t) => {
  const project = sample(t);
  project.write("a.js", `const a = "${"ghp_" + "a1B2".repeat(9)}";\n`);
  const { pattern } = JSON.parse(project.read(".vscode/tasks.json")).tasks[0].problemMatcher;
  const lines = project.stop().out.split("\n");
  const match = lines.map((line) => new RegExp(pattern.regexp).exec(line)).find(Boolean);
  assert.deepEqual(match.slice(1), ["a.js", "1", "possible GitHub token"]);
});

test("this repository uses the current template files", () => {
  const files = ["scripts/check.mjs", "scripts/guard.mjs", "scripts/stop-check.mjs"];
  files.push(".claude/settings.json", ".github/workflows/check.yml", ".vscode/tasks.json");
  for (const file of files)
    assert.equal(readFileSync(join(REPO, file), "utf8"), readFileSync(join(REPO, "template", file), "utf8"), file);
});
