#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function git(args, env = {}) {
  const options = { cwd: ROOT, encoding: "utf8", env: { ...process.env, ...env } };
  const { status, stdout } = spawnSync("git", args, options);
  return status === 0 ? stdout.trim() : null;
}

function gitFile(name) {
  const path = git(["rev-parse", "--git-path", name]);
  return path === null ? null : resolve(ROOT, path);
}

function currentState() {
  const index = gitFile("index");
  if (!index) return null;
  const copy = `${index}.check-${process.pid}`;
  try {
    if (existsSync(index)) copyFileSync(index, copy);
    const env = { GIT_INDEX_FILE: copy };
    return git(["add", "--all"], env) === null ? null : git(["write-tree"], env);
  } finally {
    rmSync(copy, { force: true });
  }
}

function hasChanges() {
  const { base = "main" } = JSON.parse(readFileSync(join(ROOT, "harness.json"), "utf8"));
  if (git(["status", "--porcelain"]) !== "") return true;
  const ref = [`origin/${base}`, base].find((name) => git(["rev-parse", "--verify", name]));
  return !ref || git(["merge-base", ref, "HEAD"]) !== git(["rev-parse", "HEAD"]);
}

function main() {
  const { stop_hook_active: retried } = JSON.parse(readFileSync(0, "utf8"));
  if (!hasChanges()) return;
  const state = currentState();
  const memory = gitFile("harness-check-passed");
  if (state && existsSync(memory) && readFileSync(memory, "utf8") === state) return;

  const check = spawnSync(process.execPath, [join(ROOT, "scripts/check.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  if (check.status === 0) {
    if (state) writeFileSync(memory, state);
  } else if (retried) {
    console.log(JSON.stringify({ systemMessage: "The check still fails. This work is not done." }));
  } else {
    const output = `${check.stdout}${check.stderr}`.trim().split("\n").slice(-80).join("\n");
    console.error(`${output}\n\nThe check failed. Fix the cause, or tell the user what is still failing.`);
    process.exitCode = 2;
  }
}

main();
