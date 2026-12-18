#!/usr/bin/env node
// Ship what is on main to every installed copy (docs/UPDATES.md).
//
//   pnpm release          # checks, then asks before pushing
//   pnpm release --yes    # no question (for Claude, after the user said yes)
//
// Releases come from main: pushing main IS the release. This script makes that push safe:
// it refuses unless you're on a clean, up-to-date main, runs `pnpm verify`, shows what
// clients will get, then pushes. GitHub Actions builds macOS, Windows and Linux installers
// and publishes them; apps show "Update available" the next time they're online.
import { execFileSync, execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const sh = (cmd) => execSync(cmd, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  process.exit(1);
};

const conf = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8"));
const marker = JSON.parse(readFileSync(join(root, "template.json"), "utf8"));

if (marker.template) fail("This is rust-template itself; it is never released.");
if (conf.plugins.updater.pubkey.startsWith("REPLACE_")) fail("No updater key yet. Run: pnpm release:setup");
const branch = sh("git branch --show-current");
if (branch !== "main")
  fail(`You're on "${branch}". Finish it first: git rebase main && git switch main && git merge --ff-only ${branch}`);
if (sh("git status --porcelain")) fail("Commit or stash your changes first (git status is not clean).");
try {
  sh("git remote get-url origin");
} catch {
  fail("No GitHub remote. Create it first: gh repo create");
}

sh("git fetch origin --tags");
const behind = Number(sh("git rev-list --count HEAD..origin/main 2>/dev/null || echo 0"));
if (behind > 0) fail(`main is ${behind} commit(s) behind GitHub. Run: git pull --rebase`);
const unpushed = Number(sh("git rev-list --count origin/main..HEAD 2>/dev/null || git rev-list --count HEAD"));
if (unpushed === 0) fail("Nothing new to release: main is already on GitHub.");

console.log("▸ Running pnpm verify…");
execFileSync("pnpm", ["verify"], { cwd: root, stdio: "inherit" });

const version = sh("node scripts/version.mjs");
let prev = "";
try {
  prev = sh("git describe --tags --abbrev=0");
} catch {
  // first release
}
// Every release tells clients what changed (New / Improved / Fixed), in RELEASE-NOTES.md: the update window shows it.
const notesFile = join(root, "RELEASE-NOTES.md");
const notes = existsSync(notesFile) ? readFileSync(notesFile, "utf8").trim() : "";
let notesFresh = notes !== "";
if (notesFresh && prev) {
  try {
    sh(`git diff --quiet ${prev} HEAD -- RELEASE-NOTES.md`);
    notesFresh = false; // unchanged since the last release: still the old notes
  } catch {
    // changed since the last release
  }
}
if (!notesFresh)
  fail(`Write RELEASE-NOTES.md for this release first (New / Improved / Fixed, in words staff understand), commit it, then release.
  The update window shows it to every client.`);
console.log(`\n${conf.productName} ${version} (${unpushed} new commit(s))\n\n${notes}\n`);
console.log("Only *.md / docs/ / assets/ changes? Then GitHub skips the release and only stores the code.\n");

let ok = process.argv.includes("--yes");
if (!ok && process.stdin.isTTY) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  ok = /^y/i.test(await rl.question(`Push main and publish ${version} to every installed copy? [y/N] `));
  rl.close();
}
if (!ok) fail("Not released.");

execFileSync("git", ["push", "origin", "main"], { cwd: root, stdio: "inherit" });
console.log(`✓ main pushed. GitHub is testing and building ${version} (about 15-30 min): gh run watch
  When it finishes, clients get the update the next time the app is open and online.`);
