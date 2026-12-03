// App version = <major.minor from tauri.conf.json>.<commits on main since major.minor was set>.
//
// - Releases are built from main in CI. The commit that bumps major.minor is `x.y.0`, the next
//   commit `x.y.1`, and so on. (Before the first bump, every commit counts, as it always did.)
// - Local builds on main: the same number, so your own Mac never sees a backwards update.
// - Local builds on another branch: main's number + `-dev.3` (3 commits ahead of main). That
//   counts as OLDER than main's next release, so the app offers the real release instead.
// Bump major/minor by hand in src-tauri/tauri.conf.json for big changes (e.g. 1.0.0 → "1.1.0").
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const CONF = "src-tauri/tauri.conf.json";
const git = (cmd) => execSync(`git ${cmd}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
const baseOf = (json) => JSON.parse(json).version.split(".").slice(0, 2).join(".");
/** major.minor of tauri.conf.json at a commit, or null if it isn't there. */
const baseAt = (ref) => {
  try {
    return baseOf(git(`show ${ref}:${CONF}`));
  } catch {
    return null;
  }
};

/** `major.minor.patch` of a commit on main: patch counts commits since major.minor became what it is. */
function versionAt(ref, base) {
  const changes = git(`log --format=%H -G"\\"version\\"" ${ref} -- ${CONF}`).split("\n").filter(Boolean);
  for (const c of changes) {
    const before = baseAt(`${c}^`);
    if (before === base) continue; // this change kept major.minor (or a patch-only edit)
    if (before === null) break; // reached the commit that created the file: never bumped
    return `${base}.${git(`rev-list --count ${c}..${ref}`)}`;
  }
  return `${base}.${git(`rev-list --count ${ref}`)}`;
}

let version = `${baseOf(readFileSync(new URL(`../${CONF}`, import.meta.url), "utf8"))}.0`;
try {
  const branch = process.env.GITHUB_ACTIONS ? "main" : git("branch --show-current");
  if (branch === "main" || branch === "") {
    version = versionAt("HEAD", baseAt("HEAD") ?? version.slice(0, -2));
  } else {
    const onMain = versionAt("main", baseAt("main") ?? version.slice(0, -2));
    version = `${onMain}-dev.${git("rev-list --count main..HEAD")}`;
  }
} catch {
  // Not a git repo yet (fresh copy), or no main branch: keep .0
}
console.log(version);
