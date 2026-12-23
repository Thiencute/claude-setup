#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const STEPS = ["lint", "test", "build"];

const SECRETS = [
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["GitHub token", /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/],
  ["API key", /\bsk-[A-Za-z0-9_-]{32,}/],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{16,}/],
];
const ASSIGNED_SECRET =
  /(?:password|passwd|secret|token|api[_-]?key)["']?\s*[:=]\s*["']([^"'\s]{12,})["']/i;
const PLACEHOLDER = /example|placeholder|change-?me|your[_-]|x{4,}|\*{3,}|[<>{}$]/i;

const TEST_FILE =
  /(^|\/)(tests?|__tests__|specs?)\/|[._-](test|spec)\.\w+$|(^|\/)test_[^/]*\.py$|Tests?\.(java|kt|cs)$/;
const DISABLED_TEST = [
  /\b(it|test|describe|suite|context)\.(skip|only|todo)\b/,
  /\b(xit|xtest|xdescribe|fit|fdescribe)\s*\(/,
  /\b(skip|only)\s*:\s*true\b/,
  /@(Disabled|Ignore)\b/,
  /@?(pytest\.mark\.skip|unittest\.skip)|\bpytest\.skip\s*\(|\bself\.skipTest\s*\(/,
  /\bt\.Skip(Now|f)?\s*\(/,
  /#\[ignore\b/,
];

const C_STYLE = { line: "//", open: "/*", close: "*/" };
const HASH = { line: "#" };
const MARKUP = { open: "<!--", close: "-->" };
const DASH = { line: "--", open: "/*", close: "*/" };
const LANGUAGES = [
  [C_STYLE, "js mjs cjs jsx ts mts cts tsx java kt kts c h cc cpp hpp cs go rs swift dart php scss less css groovy gradle scala"],
  [HASH, "py rb sh bash yml yaml toml"],
  [MARKUP, "html vue svelte xml"],
  [DASH, "sql"],
];
const SYNTAX = new Map(LANGUAGES.flatMap(([s, list]) => list.split(" ").map((e) => ["." + e, s])));
const DIRECTIVE =
  /^[/*#<!\-\s]*(!\/|eslint|prettier|biome|@ts-|@vite-ignore|webpack|istanbul|c8 |noqa|type:\s*ignore|pylint|mypy|ruff|nolint|shellcheck|noinspection|[-*\s]*coding[:=])/i;
const LICENCE = /licen[cs]e|copyright|SPDX/i;
const PUBLIC_API = /^\s*(export|public|protected|pub)\b/;

class SetupError extends Error {}

function loadConfig() {
  const file = join(ROOT, "harness.json");
  if (!existsSync(file)) throw new SetupError("harness.json is missing");
  let config;
  try {
    config = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new SetupError(`harness.json is not valid JSON: ${error.message}`);
  }
  const onlyKeys = (value, allowed, where) => {
    if (typeof value !== "object" || value === null || Array.isArray(value))
      throw new SetupError(`${where} must be an object`);
    const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
    if (unknown.length) throw new SetupError(`unknown setting in ${where}: ${unknown.join(", ")}`);
  };
  onlyKeys(config, ["base", "author", "projects", "comments", "ignore"], "harness.json");
  const { base = "main", projects, comments = {}, ignore = [] } = config;
  if (typeof base !== "string" || !base) throw new SetupError("base must be a branch name");
  if (config.author && !/^[^<>]+ <[^<>\s]+@[^<>\s]+>$/.test(config.author))
    throw new SetupError('author must look like "Name <email>"');
  if (!Array.isArray(projects) || !projects.length)
    throw new SetupError("projects must list at least one folder");
  for (const project of projects) {
    onlyKeys(project, ["path", ...STEPS], "projects");
    const folder = join(ROOT, project.path ?? ".");
    if (!existsSync(folder) || !statSync(folder).isDirectory())
      throw new SetupError(`project folder not found: ${project.path}`);
    for (const step of STEPS)
      if (typeof (project[step] ?? "") !== "string")
        throw new SetupError(`${step} must be a command in quotes`);
  }
  onlyKeys(comments, ["maxPercent", "minAddedLines"], "comments");
  const { maxPercent = 10, minAddedLines = 20 } = comments;
  if (![maxPercent, minAddedLines].every((n) => Number.isFinite(n) && n >= 0))
    throw new SetupError("comments settings must be numbers of 0 or more");
  if (!Array.isArray(ignore) || !ignore.every((glob) => typeof glob === "string"))
    throw new SetupError("ignore must be a list of path patterns");
  return { base, projects, maxPercent, minAddedLines, ignore: ignore.map(globToRegExp) };
}

function globToRegExp(glob) {
  const source = glob
    .replace(/[.+^${}()|[\]\\?]/g, "\\$&")
    .replace(/\*\*\/|\*\*|\*/g, (m) => ({ "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*" })[m]);
  return new RegExp(`^${source}$`);
}

function git(...args) {
  const result = spawnSync("git", ["-c", "core.quotepath=off", ...args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  return { ok: result.status === 0, out: result.stdout ?? "", error: result.stderr ?? "" };
}

function findBase(branch) {
  const isCommit = (ref) => git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`).ok;
  if (!isCommit("HEAD")) return EMPTY_TREE;
  const requested = process.env.CHECK_BASE;
  if (/^0+$/.test(requested ?? "")) return EMPTY_TREE;
  const candidates = requested ? [requested] : [`origin/${branch}`, branch];
  const ref = candidates.find(isCommit);
  if (!ref) throw new SetupError(`cannot find the base to compare with: ${candidates.join(" or ")}`);
  const merge = git("merge-base", ref, "HEAD");
  if (!merge.ok) throw new SetupError(`no shared history with ${ref}; fetch the full history`);
  return merge.out.trim();
}

function parseDiff(diff) {
  const files = new Map();
  let current = null;
  let removed = 0;
  let added = 0;
  let line = 0;
  for (const text of diff.split("\n")) {
    if (added > 0 && text.startsWith("+")) {
      current?.push(line++);
      added--;
    } else if (removed > 0 && text.startsWith("-")) {
      removed--;
    } else if (text.startsWith("+++ ")) {
      const path = text.slice(4).replace(/[\t\r]+$/, "");
      current = path === "/dev/null" ? null : [];
      if (current) files.set(path.replace(/^b\//, ""), current);
    } else {
      const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text);
      if (!hunk) continue;
      removed = Number(hunk[1] ?? 1);
      line = Number(hunk[2]);
      added = Number(hunk[3] ?? 1);
    }
  }
  return files;
}

function changedFiles(config) {
  const diff = git(
    "diff", "--unified=0", "--no-color", "--no-ext-diff", "--no-textconv", "--find-renames",
    "--relative", "--src-prefix=a/", "--dst-prefix=b/", findBase(config.base), "--",
  );
  if (!diff.ok) throw new SetupError(`git diff failed: ${diff.error.trim()}`);
  const files = parseDiff(diff.out);
  const untracked = git("ls-files", "--others", "--exclude-standard", "-z").out;
  for (const path of untracked.split("\0").filter(Boolean)) files.set(path, null);

  const changes = [];
  for (const [path, numbers] of files) {
    const file = join(ROOT, path);
    if (config.ignore.some((glob) => glob.test(path)) || !existsSync(file)) continue;
    if (!statSync(file).isFile()) continue;
    const content = readFileSync(file, "utf8");
    if (content.includes("\0")) continue;
    const lines = content.split(/\r?\n/);
    const wanted = numbers ?? lines.map((_, index) => index + 1);
    changes.push({ path, lines, added: wanted.filter((n) => n <= lines.length) });
  }
  return changes;
}

function findSecrets(changes) {
  const found = [];
  for (const { path, lines, added } of changes) {
    if (/^\.env(\..+)?$/.test(basename(path)) && !/\.(example|sample|template)$/.test(path))
      found.push(`${path}: environment file must not be committed`);
    for (const n of added) {
      const text = lines[n - 1];
      const known = SECRETS.find(([, pattern]) => pattern.test(text));
      const assigned = ASSIGNED_SECRET.exec(text);
      if (known) found.push(`${path}:${n}: possible ${known[0]}`);
      else if (assigned && !PLACEHOLDER.test(assigned[1]))
        found.push(`${path}:${n}: possible hard-coded secret`);
    }
  }
  return found;
}

function findDisabledTests(changes) {
  return changes
    .filter(({ path }) => TEST_FILE.test(path))
    .flatMap(({ path, lines, added }) =>
      added
        .filter((n) => DISABLED_TEST.some((pattern) => pattern.test(lines[n - 1])))
        .map((n) => `${path}:${n}: skipped or focused test`),
    );
}

function commentGroups(lines, syntax) {
  const groups = [];
  let group = null;
  let inBlock = false;
  lines.forEach((raw, index) => {
    const text = raw.trim();
    const opens = !inBlock && syntax.open && text.startsWith(syntax.open);
    const isLine = !inBlock && syntax.line && text.startsWith(syntax.line);
    if (!inBlock && !opens && !isLine) {
      group = null;
      return;
    }
    if (!group || opens) groups.push((group = []));
    group.push(index + 1);
    if (opens || inBlock) {
      const from = opens ? syntax.open.length : 0;
      inBlock = !text.slice(from).includes(syntax.close);
    }
  });
  return groups;
}

function countedComments(lines, syntax) {
  const counted = new Set();
  for (const group of commentGroups(lines, syntax)) {
    const first = lines[group[0] - 1].trim();
    const text = group.map((n) => lines[n - 1]).join("\n");
    const before = lines.slice(0, group[0] - 1).every((l) => !l.trim() || l.startsWith("#!"));
    if (before && LICENCE.test(text)) continue;
    const next = lines.slice(group.at(-1)).find((l) => l.trim() && !/^\s*(@|#\[)/.test(l)) ?? "";
    if (/^\/(\*\*|\/\/)/.test(first) && PUBLIC_API.test(next)) continue;
    for (const n of group) if (!DIRECTIVE.test(lines[n - 1])) counted.add(n);
  }
  return counted;
}

function measureComments(changes) {
  let total = 0;
  const comments = [];
  for (const { path, lines, added } of changes) {
    const syntax = SYNTAX.get(extname(path).toLowerCase());
    if (!syntax) continue;
    const counted = countedComments(lines, syntax);
    for (const n of added) {
      if (!lines[n - 1].trim()) continue;
      total++;
      if (counted.has(n)) comments.push(`${path}:${n}: comment counted towards the limit`);
    }
  }
  return { total, comments };
}

function checkComments(changes, { maxPercent, minAddedLines }) {
  const { total, comments } = measureComments(changes);
  if (total < minAddedLines)
    return { status: "passed", note: `only ${total} added code lines, limit not applied` };
  const percent = (comments.length / total) * 100;
  const note = `${comments.length} of ${total} added lines (${percent.toFixed(1)}%, limit ${maxPercent}%)`;
  if (percent <= maxPercent) return { status: "passed", note };
  return { status: "failed", note, details: comments };
}

function runCommands({ projects }) {
  return projects.flatMap((project) =>
    STEPS.map((step) => {
      const folder = project.path ?? ".";
      const name = folder === "." ? step : `${step} (${folder})`;
      const command = project[step]?.trim();
      if (!command) return { name, status: "not configured" };
      console.log(`\n> ${name}: ${command}`);
      const { status } = spawnSync(command, { cwd: join(ROOT, folder), shell: true, stdio: "inherit" });
      return { name, status: status === 0 ? "passed" : "failed" };
    }),
  );
}

function runDiffChecks(config) {
  if (!git("rev-parse", "--is-inside-work-tree").ok)
    return ["secrets", "disabled tests", "comments"].map((name) => ({
      name, status: "not configured", note: "not a git repository",
    }));
  const changes = changedFiles(config);
  const listed = (name, details) => ({ name, status: details.length ? "failed" : "passed", details });
  return [
    listed("secrets", findSecrets(changes)),
    listed("disabled tests", findDisabledTests(changes)),
    { name: "comments", ...checkComments(changes, config) },
  ];
}

function report(results) {
  console.log("\nCheck results");
  for (const { name, status, note, details = [] } of results) {
    console.log(`  ${status.toUpperCase().padEnd(14)} ${name}${note ? `: ${note}` : ""}`);
    for (const detail of details.slice(0, 20)) console.log(`      ${detail}`);
    if (details.length > 20) console.log(`      and ${details.length - 20} more`);
  }
  const count = (status) => results.filter((r) => r.status === status).length;
  console.log(
    `\n${count("passed")} passed, ${count("failed")} failed, ${count("not configured")} not configured`,
  );
  return count("failed") ? 1 : 0;
}

try {
  const config = loadConfig();
  process.exitCode = report([...runDiffChecks(config), ...runCommands(config)]);
} catch (error) {
  if (!(error instanceof SetupError)) throw error;
  console.error(`Setup problem: ${error.message}`);
  process.exitCode = 2;
}
