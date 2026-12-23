#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\s*(\n|$))/g;
const OPTIONS_WITH_VALUE = ["-C", "-c", "--git-dir", "--work-tree", "--namespace"];

function splitCommands(source) {
  const commands = [[]];
  let word = null;
  let quote = "";
  const endWord = () => {
    if (word !== null) commands.at(-1).push(word);
    word = null;
  };
  const text = source.replace(HEREDOC, "$3").replace(/\\\r?\n/g, " ");
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === quote) quote = "";
      else if (char === "\\" && quote === '"') word += text[++i] ?? "";
      else word += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= "";
    } else if (char === "\\") {
      word = (word ?? "") + (text[++i] ?? "");
    } else if (/[;&|()\n]/.test(char)) {
      endWord();
      commands.push([]);
    } else if (/\s/.test(char)) {
      endWord();
    } else {
      word = (word ?? "") + char;
    }
  }
  endWord();
  return commands.filter((command) => command.length);
}

function parseGit(words) {
  const start = words.findIndex((word) => !/^\w+=/.test(word) && word !== "sudo");
  if (!/(^|[\\/])git(\.exe)?$/.test(words[start] ?? "")) return null;
  let folder = ".";
  let i = start + 1;
  while (words[i]?.startsWith("-")) {
    if (words[i] === "-C") folder = words[i + 1] ?? ".";
    i += OPTIONS_WITH_VALUE.includes(words[i]) ? 2 : 1;
  }
  return { folder, action: words[i], args: words.slice(i + 1) };
}

function gitOutput(cwd, ...args) {
  const { status, stdout } = spawnSync("git", args, { cwd, encoding: "utf8" });
  return status === 0 ? stdout.trim() : null;
}

function isForced(args) {
  return args.some((arg) => /^(--force|--mirror)|^-[a-zA-Z]*f|^\+./.test(arg));
}

function pushTargets(args, branch) {
  const refs = args.filter((arg) => !arg.startsWith("-")).slice(1);
  if (!refs.length) return [branch];
  return refs.map((ref) => {
    const target = ref.split(":").at(-1).replace(/^refs\/heads\//, "");
    return target === "HEAD" || target === "@" ? branch : target;
  });
}

function findProblem(command, cwd, base) {
  let switchedTo = null;
  for (const words of splitCommands(command)) {
    const git = parseGit(words);
    if (!git) continue;
    const folder = resolve(cwd, git.folder);
    const branch = switchedTo ?? gitOutput(folder, "symbolic-ref", "--short", "HEAD");
    if (git.action === "checkout" || git.action === "switch") {
      const name = git.args.filter((arg) => !arg.startsWith("-"))[0];
      if (name && !git.args.includes("--")) switchedTo = name;
    }
    if (git.action === "push") {
      if (isForced(git.args)) return "force-push rewrites shared history";
      const published = gitOutput(folder, "rev-parse", "--verify", `refs/remotes/origin/${base}`);
      if (published && pushTargets(git.args, branch).includes(base))
        return `direct push to ${base}; push a work branch instead`;
    }
    const changesBranch = ["commit", "merge", "cherry-pick", "revert"].includes(git.action);
    if (changesBranch && branch === base && gitOutput(folder, "rev-parse", "--verify", "HEAD"))
      return `direct ${git.action} on ${base}; create a branch first`;
  }
  return null;
}

const input = JSON.parse(readFileSync(0, "utf8"));
const { base = "main" } = JSON.parse(readFileSync(join(ROOT, "harness.json"), "utf8"));
const problem = findProblem(input.tool_input?.command ?? "", input.cwd ?? ROOT, base);
if (problem) {
  console.error(`Blocked: ${problem}. If it is really needed, ask the user to run it.`);
  process.exitCode = 2;
}
