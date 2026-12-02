// CI only (release.yml). Uploads a copy of each installer under a name that never changes,
// so README download links like .../releases/latest/download/<app>-windows-x64-setup.exe
// always give the newest version. The versioned files from tauri-action stay too (the
// updater uses them through latest.json).
//
// env: ARTIFACTS (JSON array from tauri-action), LABEL (mac | windows-x64 | windows-x86 | linux),
//      SLUG (package.json name), TARGET (owner/repo), RELEASE_ID
import { execFileSync } from "node:child_process";
import { basename } from "node:path";
import { stableAssetName } from "../lib/downloads.mjs";

const { ARTIFACTS, LABEL, SLUG, TARGET, RELEASE_ID } = process.env;
const files = JSON.parse(ARTIFACTS || "[]");

let uploaded = 0;
for (const file of files) {
  const name = stableAssetName(SLUG, LABEL, basename(file));
  if (!name) continue;
  execFileSync(
    "gh",
    [
      "api",
      "-X",
      "POST",
      `https://uploads.github.com/repos/${TARGET}/releases/${RELEASE_ID}/assets?name=${encodeURIComponent(name)}`,
      "-H",
      "Content-Type: application/octet-stream",
      "--input",
      file,
      "--silent",
    ],
    { stdio: "inherit" },
  );
  console.log(`✓ ${basename(file)} → ${name}`);
  uploaded++;
}
if (!uploaded) {
  console.error(`✗ No installers found for ${LABEL} in: ${files.join(", ")}`);
  process.exit(1);
}
