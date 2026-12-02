// App version = <major.minor from tauri.conf.json>.<number of commits on main>.
//
// - Releases are built from main in CI: plain `1.2.40`.
// - Local builds on main: the same number, so your own Mac never sees a backwards update.
// - Local builds on another branch: `1.2.40-dev.3` (3 commits ahead of main). That counts as
//   OLDER than 1.2.40, so the app offers the real release instead of hiding it.
// Bump major/minor by hand in src-tauri/tauri.conf.json for big changes.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const conf = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
const base = conf.version.split(".").slice(0, 2).join(".");
const git = (cmd) => execSync(`git ${cmd}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();

let version = `${base}.0`;
try {
  const branch = process.env.GITHUB_ACTIONS ? "main" : git("branch --show-current");
  if (branch === "main" || branch === "") {
    version = `${base}.${git("rev-list --count HEAD")}`;
  } else {
    const onMain = git("rev-list --count main");
    const ahead = git("rev-list --count main..HEAD");
    version = `${base}.${onMain}-dev.${ahead}`;
  }
} catch {
  // Not a git repo yet (fresh copy), or no main branch: keep .0
}
console.log(version);
