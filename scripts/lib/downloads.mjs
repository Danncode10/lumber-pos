// Fixed download names + the "Download" section for README files.
// Used by release.yml (scripts/ci/upload-stable-assets.mjs), init.mjs and release-setup.mjs.

/** Stable file name for one built installer, or null if it isn't one users download. */
export function stableAssetName(slug, label, file) {
  if (file.endsWith(".sig") || file.endsWith(".tar.gz")) return null; // updater-only files
  if (label === "mac" && file.endsWith(".dmg")) return `${slug}-mac.dmg`;
  if (label.startsWith("windows-") && file.endsWith("-setup.exe")) return `${slug}-${label}-setup.exe`;
  if (label === "linux" && file.endsWith(".AppImage")) return `${slug}-linux.AppImage`;
  if (label === "linux" && file.endsWith(".deb")) return `${slug}-linux.deb`;
  return null;
}

export const DOWNLOAD_START = "<!-- download:start -->";
export const DOWNLOAD_END = "<!-- download:end -->";

/** Markdown "Download" section with links that always point at the newest release. */
export function downloadSection({ slug, product, releaseRepo }) {
  const url = (file) => `https://github.com/${releaseRepo}/releases/latest/download/${file}`;
  return `${DOWNLOAD_START}
## Download ${product}

| Your computer | Download |
|---|---|
| **Windows 10 / 11** (almost every PC) | [${product} for Windows](${url(`${slug}-windows-x64-setup.exe`)}) |
| Windows 10, 32-bit (old PCs only) | [${product} for Windows 32-bit](${url(`${slug}-windows-x86-setup.exe`)}) |
| **Mac** (Apple Silicon and Intel, macOS 10.15+) | [${product} for Mac](${url(`${slug}-mac.dmg`)}) |
| **Linux** (most distributions, updates itself) | [${product} AppImage](${url(`${slug}-linux.AppImage`)}) |
| Linux Debian / Ubuntu package (no self-update) | [${product} .deb](${url(`${slug}-linux.deb`)}) |

Not sure which Windows? Settings → System → About → "System type". Choose 32-bit only if it says "32-bit operating system".

**Installing the first time**

- **Windows:** open the downloaded file. If a blue "Windows protected your PC" box appears, click **More info → Run anyway**. No admin password needed.
- **Mac:** open the \`.dmg\` and drag the app into **Applications**. The first time you open it, macOS blocks it: open **System Settings → Privacy & Security**, scroll down, click **Open Anyway**, then confirm.
- **Linux (AppImage):** right-click the file → Properties → Permissions → allow running it as a program (or \`chmod +x\`), then double-click it.

After that, the app tells you when an update is ready: click **Update and restart**. Your data is kept.
${DOWNLOAD_END}`;
}

/** Put the section into a README (replacing an old one, or after the first heading). */
export function withDownloadSection(readme, section) {
  const start = readme.indexOf(DOWNLOAD_START);
  const end = readme.indexOf(DOWNLOAD_END);
  if (start !== -1 && end > start) return readme.slice(0, start) + section + readme.slice(end + DOWNLOAD_END.length);
  const firstBreak = readme.indexOf("\n\n");
  if (firstBreak === -1) return `${readme}\n\n${section}\n`;
  return `${readme.slice(0, firstBreak)}\n\n${section}\n${readme.slice(firstBreak)}`;
}
