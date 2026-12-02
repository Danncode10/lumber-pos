// Tauri refuses to bundle when the Rust crate and the npm packages are on different
// minor versions, but only `tauri build` notices. Check it in `pnpm verify` instead.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const lock = readFileSync(join(root, "src-tauri/Cargo.lock"), "utf8");
const crateVersion = (name) => lock.match(new RegExp(`name = "${name}"\\nversion = "([^"]+)"`))?.[1];
const npmVersion = (name) =>
  JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8")).version;
const minor = (v) => v?.split(".").slice(0, 2).join(".");

const pairs = [
  ["tauri", "@tauri-apps/api"],
  ["tauri-plugin-updater", "@tauri-apps/plugin-updater"],
  ["tauri-plugin-process", "@tauri-apps/plugin-process"],
  ["tauri-plugin-log", "@tauri-apps/plugin-log"],
];

let bad = 0;
for (const [crate, pkg] of pairs) {
  const c = crateVersion(crate);
  const n = npmVersion(pkg);
  if (c && minor(c) !== minor(n)) {
    console.error(`✗ ${crate} ${c} (Rust) ≠ ${pkg} ${n} (npm): put both on the same major.minor`);
    bad++;
  }
}
if (bad) process.exit(1);
console.log("✓ Tauri Rust and npm versions match");
