#!/usr/bin/env node
// One-time setup so this app can auto-update (docs/UPDATES.md). Safe to re-run.
//
//   pnpm release:setup          # key + pubkey only, then asks before touching GitHub
//   pnpm release:setup --yes    # also set the GitHub secrets without asking
//
// 1. Creates the updater signing key at ~/.tauri/<name>.key (REUSES it if it exists:
//    a new key would stop every installed copy from accepting updates).
// 2. Saves the key password in the macOS Keychain.
// 3. Writes the public key into src-tauri/tauri.conf.json.
// 4. Sets the GitHub Actions secrets the release workflow needs.
// 5. Private code: creates the public <app>-releases repo with the Download page.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { downloadSection } from "./lib/downloads.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const yes = process.argv.includes("--yes");
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", ...opts }).trim();

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const confPath = join(root, "src-tauri/tauri.conf.json");
const conf = JSON.parse(readFileSync(confPath, "utf8"));
const marker = JSON.parse(readFileSync(join(root, "template.json"), "utf8"));
if (marker.template) {
  console.error("✗ Run this in an app made from the template, not in rust-template itself.");
  process.exit(1);
}

const name = pkg.name;
const keyPath = join(homedir(), ".tauri", `${name}.key`);
const keychainService = `${conf.productName} updater signing key password`;

// 1-2. Key + password
let password;
if (existsSync(keyPath)) {
  console.log(`• Reusing existing signing key ${keyPath}`);
  try {
    password = run("security", ["find-generic-password", "-a", name, "-s", keychainService, "-w"]);
  } catch {
    console.error(`✗ Key exists but its password isn't in the Keychain ("${keychainService}"). Add it, then re-run.`);
    process.exit(1);
  }
} else {
  mkdirSync(join(homedir(), ".tauri"), { recursive: true });
  password = randomBytes(24).toString("base64url");
  run("pnpm", ["tauri", "signer", "generate", "--ci", "-p", password, "-w", keyPath], { cwd: root, stdio: "pipe" });
  run("security", ["add-generic-password", "-U", "-a", name, "-s", keychainService, "-w", password]);
  console.log(`✓ Created signing key ${keyPath} (password saved in Keychain: "${keychainService}")`);
  console.log("  BACK IT UP (password manager / external drive). If it is lost, installed copies can never auto-update again.");
}

// 3. Public key → tauri.conf.json
const pubkey = readFileSync(`${keyPath}.pub`, "utf8").trim();
if (conf.plugins.updater.pubkey !== pubkey) {
  conf.plugins.updater.pubkey = pubkey;
  writeFileSync(confPath, JSON.stringify(conf, null, 2) + "\n");
  console.log("✓ Public key written to src-tauri/tauri.conf.json (commit this)");
}

// 4. GitHub secrets
const repo = marker.repo;
const releaseRepo = marker.releaseRepo || repo;
let ok = yes;
if (!ok && process.stdin.isTTY) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  ok = /^y/i.test(await rl.question(`Set the signing secrets on GitHub repo ${repo}? [y/N] `));
  rl.close();
}
if (!ok) {
  console.log(`• Skipped GitHub. Later: pnpm release:setup --yes (repo ${repo} must exist first).`);
  process.exit(0);
}
run("gh", ["secret", "set", "TAURI_SIGNING_PRIVATE_KEY", "--repo", repo], { input: readFileSync(keyPath, "utf8") });
run("gh", ["secret", "set", "TAURI_SIGNING_PRIVATE_KEY_PASSWORD", "--repo", repo, "--body", password]);
console.log(`✓ Secrets set on ${repo}`);

if (releaseRepo !== repo) {
  // Public repo that holds only installers + the Download page clients open in a browser.
  const readme =
    `# ${conf.productName}\n\nInstallers and automatic updates for ${conf.productName}. ` +
    `The source code is private.\n\n${downloadSection({ slug: name, product: conf.productName, releaseRepo })}\n`;
  let sha = "";
  try {
    sha = run("gh", ["api", `repos/${releaseRepo}/contents/README.md`, "--jq", ".sha"]);
  } catch {
    try {
      run("gh", ["repo", "view", releaseRepo, "--json", "name"]);
    } catch {
      run("gh", ["repo", "create", releaseRepo, "--public", "--add-readme", "-d", `Downloads for ${conf.productName}`]);
      console.log(`✓ Created public releases repo ${releaseRepo}`);
    }
    sha = run("gh", ["api", `repos/${releaseRepo}/contents/README.md`, "--jq", ".sha"]);
  }
  run("gh", [
    "api", "-X", "PUT", `repos/${releaseRepo}/contents/README.md`,
    "-f", "message=docs: download page",
    "-f", `content=${Buffer.from(readme).toString("base64")}`,
    "-f", `sha=${sha}`,
  ]);
  console.log(`✓ Download page written: https://github.com/${releaseRepo}`);
  run("gh", ["variable", "set", "RELEASE_REPO", "--repo", repo, "--body", releaseRepo]);
  console.log(`✓ Variable RELEASE_REPO=${releaseRepo} set on ${repo}`);
  console.log(`  One manual step left: create a fine-grained token with Contents: read & write on
  ${releaseRepo} (github.com/settings/personal-access-tokens), then run:
  gh secret set RELEASE_TOKEN --repo ${repo}`);
}
