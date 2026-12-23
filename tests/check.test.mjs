import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const TEMPLATE = resolve(dirname(fileURLToPath(import.meta.url)), "../template");
const { NODE_TEST_CONTEXT, CHECK_BASE, ...ENV } = process.env;
const codeLines = (count) => Array.from({ length: count }, (_, i) => `let v${i} = ${i};`).join("\n") + "\n";
const comments = (count) => "// restates the code\n".repeat(count);
const secret = "ghp_" + "a1B2".repeat(9);

function sample(t, { commands = {}, files = {}, git = true, config = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), "check-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(TEMPLATE, root, { recursive: true });
  const project = {
    root,
    write(path, content) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    },
    git(...args) {
      const identity = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"];
      const result = spawnSync("git", [...identity, ...args], { cwd: root, encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
    },
    commit() {
      project.git("add", "-A");
      project.git("commit", "-qm", "change");
    },
    check(env = {}) {
      const options = { cwd: root, encoding: "utf8", env: { ...ENV, ...env } };
      const result = spawnSync(process.execPath, ["scripts/check.mjs"], options);
      return { code: result.status, out: result.stdout + result.stderr };
    },
  };
  project.write("harness.json", JSON.stringify({ projects: [{ path: ".", ...commands }], ...config }));
  for (const [path, content] of Object.entries(files)) project.write(path, content);
  if (git) {
    project.git("init", "-qb", "main");
    project.commit();
    project.git("checkout", "-qb", "work");
  }
  return project;
}

function expectFailure({ code, out }, pattern) {
  assert.equal(code, 1, out);
  assert.match(out, pattern);
}

test("empty commands are reported as not configured, never passed", (t) => {
  const { code, out } = sample(t).check();
  assert.equal(code, 0, out);
  assert.match(out, /NOT CONFIGURED\s+lint/);
  assert.match(out, /3 passed, 0 failed, 3 not configured/);
});

for (const step of ["lint", "test", "build"])
  test(`a failing ${step} command fails the check`, (t) => {
    expectFailure(sample(t, { commands: { [step]: "exit 3" } }).check(), new RegExp(`FAILED\\s+${step}`));
  });

const STACKS = {
  javascript: {
    commands: { lint: "node --check sum.mjs", test: "node --test sum.test.mjs" },
    files: {
      "sum.mjs": "export const sum = (a, b) => a + b;\n",
      "sum.test.mjs":
        'import assert from "node:assert";\nimport { test } from "node:test";\nimport { sum } from "./sum.mjs";\ntest("sum", () => assert.equal(sum(1, 2), 3));\n',
    },
    broken: ["sum.mjs", "export const sum = (a, b) => a - b;\n"],
  },
  python: {
    commands: { lint: "python3 -m py_compile calc.py", test: "python3 -m unittest -q test_calc" },
    files: {
      "calc.py": "def add(a, b):\n    return a + b\n",
      "test_calc.py":
        "import unittest\nfrom calc import add\n\nclass T(unittest.TestCase):\n    def test_add(self):\n        self.assertEqual(add(1, 2), 3)\n",
    },
    broken: ["calc.py", "def add(a, b):\n    return a - b  # changed\n"],
  },
  java: {
    commands: { build: "javac -d out Sum.java", test: "javac -d out Sum.java && java -cp out Sum" },
    files: {
      "Sum.java":
        "class Sum {\n  static int sum(int a, int b) { return a + b; }\n  public static void main(String[] x) { if (sum(1, 2) != 3) System.exit(1); }\n}\n",
    },
    broken: ["Sum.java", "class Sum {\n  public static void main(String[] x) { System.exit(1); }\n}\n"],
  },
};
const available = (command) => spawnSync(command, ["--version"], { shell: true }).status === 0;
for (const [name, { commands, files, broken }] of Object.entries(STACKS)) {
  const tool = { javascript: "node", python: "python3", java: "javac" }[name];
  test(`${name} project passes when good and fails when broken`, { skip: !available(tool) }, (t) => {
    const project = sample(t, { commands, files });
    const good = project.check();
    assert.equal(good.code, 0, good.out);
    project.write(...broken);
    expectFailure(project.check(), /FAILED\s+test/);
  });
}

test("several project folders each run their own commands", (t) => {
  const projects = [{ path: "api", test: "exit 0" }, { path: "web", test: "exit 1" }];
  const { code, out } = sample(t, { files: { "api/a": "", "web/a": "" }, config: { projects } }).check();
  assert.equal(code, 1);
  assert.match(out, /PASSED\s+test \(api\)/);
  assert.match(out, /FAILED\s+test \(web\)/);
});

test("an added secret fails and its value is not printed", (t) => {
  const project = sample(t);
  project.write("config.js", `const a = "${secret}";\n`);
  const result = project.check();
  expectFailure(result, /config\.js:1: possible GitHub token/);
  assert.ok(!result.out.includes(secret));
});

test("hard-coded passwords and .env files fail, placeholders pass", (t) => {
  const project = sample(t);
  project.write("a.js", 'const password = "your_password_here";\n');
  project.write(".env.example", "KEY=\n");
  assert.equal(project.check().code, 0);
  project.write("a.js", 'const password = "' + "hunter2hunter2" + '";\n');
  expectFailure(project.check(), /hard-coded secret/);
  project.write("a.js", "");
  project.write(".env", "KEY=1\n");
  expectFailure(project.check(), /\.env: environment file/);
});

test("skipped and focused tests fail only in test files", (t) => {
  const project = sample(t);
  project.write("notes.js", 'text = "it.skip(";\n');
  assert.equal(project.check().code, 0);
  for (const [path, line] of [
    ["a.test.js", "it.only('x', f);"],
    ["test_a.py", "@pytest.mark.skip"],
    ["src/ATest.java", "@Disabled"],
  ]) {
    project.write(path, line + "\n");
    expectFailure(project.check(), /skipped or focused test/);
    rmSync(join(project.root, path));
  }
});

test("comments pass at 10 percent and fail above it", (t) => {
  const project = sample(t);
  project.write("a.js", comments(3) + codeLines(27));
  const atLimit = project.check();
  assert.equal(atLimit.code, 0, atLimit.out);
  project.write("a.js", comments(4) + codeLines(27));
  expectFailure(project.check(), /FAILED\s+comments: 4 of 31/);
});

test("block comments count, including lines added inside an old block", (t) => {
  const project = sample(t, { files: { "a.js": "/*\nold\n*/\n" } });
  project.write("a.js", "/*\nold\n" + "new\n".repeat(5) + "*/\n" + codeLines(20));
  expectFailure(project.check(), /5 of 25/);
});

test("licence headers, directives and public API docs do not count", (t) => {
  const project = sample(t);
  const licence = "/*\n * Copyright Someone\n * line\n * line\n */\n";
  const docs = "/**\n * Adds.\n * @returns the sum\n */\nexport const add = 1;\n";
  project.write("a.js", licence + "// eslint-disable-next-line no-var\n" + codeLines(20) + docs);
  const { code, out } = project.check();
  assert.equal(code, 0, out);
  assert.match(out, /0 of 31/);
});

test("doc comments on private code do count", (t) => {
  const project = sample(t);
  project.write("a.js", codeLines(20) + "/**\n * Adds.\n * More.\n */\nconst add = 1;\n");
  expectFailure(project.check(), /4 of 25/);
});

test("problems in old code do not block new work", (t) => {
  const old = `const a = "${secret}";\n` + comments(40);
  const project = sample(t, { files: { "old.js": old, "a.test.js": "it.only('x', f);\n" } });
  project.write("old.js", old + codeLines(25));
  project.write("a.test.js", "it.only('x', f);\nlet b;\n");
  const { code, out } = project.check();
  assert.equal(code, 0, out);
});

test("committed work on the branch is checked", (t) => {
  const project = sample(t);
  project.write("a.js", `const a = "${secret}";\n`);
  project.commit();
  expectFailure(project.check(), /a\.js:1/);
});

test("an added line that looks like a diff header does not hide later lines", (t) => {
  const project = sample(t, { files: { "a.sql": "select 1;\n" } });
  project.write("a.sql", `select 1;\n++ b/fake\n-- ${secret}\n`);
  expectFailure(project.check(), /a\.sql:3/);
});

test("ignored paths are left out", (t) => {
  const project = sample(t, { config: { ignore: ["vendor/**"] } });
  project.write("vendor/deep/a.js", `const a = "${secret}";\n`);
  assert.equal(project.check().code, 0);
});

test("a repository without commits is checked in full", (t) => {
  const project = sample(t, { git: false });
  project.git("init", "-qb", "main");
  project.write("a.js", `const a = "${secret}";\n`);
  expectFailure(project.check(), /a\.js:1/);
});

test("a folder without git reports the diff checks as not configured", (t) => {
  const { out } = sample(t, { git: false, commands: { test: "exit 0" } }).check();
  assert.match(out, /NOT CONFIGURED\s+secrets: not a git repository/);
});

test("a first push with an all-zero base checks everything", (t) => {
  const project = sample(t, { files: { "a.js": `const a = "${secret}";\n` } });
  expectFailure(project.check({ CHECK_BASE: "0".repeat(40) }), /a\.js:1/);
});

test("setup mistakes stop the check instead of passing", (t) => {
  const cases = [
    [{ config: { base: "missing" } }, {}, /cannot find the base/],
    [{ config: { author: "Someone" } }, {}, /author must look like/],
    [{ commands: { tests: "exit 0" } }, {}, /unknown setting in projects: tests/],
    [{ config: { comments: { maxPercent: "10" } } }, {}, /must be numbers/],
    [{}, { CHECK_BASE: "missing" }, /cannot find the base/],
  ];
  for (const [options, env, message] of cases) {
    const { code, out } = sample(t, options).check(env);
    assert.equal(code, 2, out);
    assert.match(out, message);
  }
});
