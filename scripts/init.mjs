#!/usr/bin/env node
// Turn a fresh COPY of rust-template into a new app (renames everything in one go).
//
//   pnpm template:init --name bid-viewer --product "Bid Viewer" \
//     [--identifier com.dann.bidviewer] [--repo dann-new/bid-viewer] [--release-repo dann-new/bid-viewer-releases]
//
// --repo          GitHub repo for the code (default dann-new/<name>)
// --release-repo  where installers + latest.json are published (default = --repo).
//                 Use a separate PUBLIC repo when the code repo is private (docs/UPDATES.md).
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { downloadSection, withDownloadSection } from "./lib/downloads.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const { values: args } = parseArgs({
  options: {
    name: { type: "string" },
    product: { type: "string" },
    identifier: { type: "string" },
    repo: { type: "string" },
    "release-repo": { type: "string" },
  },
});

const fail = (msg) => {
  console.error(`✗ ${msg}`);
  process.exit(1);
};

const marker = JSON.parse(readFileSync(join(root, "template.json"), "utf8"));
if (!marker.template) fail("This app was already initialized (template.json → template: false).");
if (basename(root.replace(/\/$/, "")) === "rust-template")
  fail("This is the template itself. Copy it first (see the /new-rust-app command), then run init in the copy.");

const name = args.name;
if (!name || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) fail("--name must be kebab-case, e.g. bid-viewer");
const product =
  args.product || name.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
const identifier = args.identifier || `com.dann.${name.replace(/-/g, "")}`;
if (!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(identifier)) fail("--identifier must look like com.dann.myapp");
const repo = args.repo || `dann-new/${name}`;
const releaseRepo = args["release-repo"] || repo;
const snake = name.replace(/-/g, "_");

const edit = (file, fn) => {
  const p = join(root, file);
  if (!existsSync(p)) return;
  const before = readFileSync(p, "utf8");
  const after = fn(before);
  if (after !== before) writeFileSync(p, after);
};
const editJson = (file, fn) => edit(file, (s) => JSON.stringify(fn(JSON.parse(s)), null, 2) + "\n");

edit("package.json", (s) => s.replace('"name": "rust-template"', `"name": "${name}"`));
edit("src-tauri/Cargo.toml", (s) =>
  s
    .replace('name = "rust-template"', `name = "${name}"`)
    .replaceAll("rust_template_lib", `${snake}_lib`)
    .replace('description = "Desktop app built from rust-template"', `description = "${product}"`)
    .replace(/^# `pnpm template:init`.*\n/m, ""),
);
edit("src-tauri/Cargo.lock", (s) => s.replace('name = "rust-template"', `name = "${name}"`));
edit("src-tauri/src/main.rs", (s) => s.replaceAll("rust_template_lib", `${snake}_lib`));
for (const f of readdirSync(join(root, "src-tauri/tests"))) {
  edit(`src-tauri/tests/${f}`, (s) => s.replaceAll("rust_template_lib", `${snake}_lib`));
}
editJson("src-tauri/tauri.conf.json", (c) => {
  c.productName = product;
  c.identifier = identifier;
  c.version = "0.1.0";
  for (const w of c.app.windows) w.title = product;
  c.plugins.updater.endpoints = [`https://github.com/${releaseRepo}/releases/latest/download/latest.json`];
  return c;
});
edit("index.html", (s) => s.replace(/<title>.*<\/title>/, `<title>${product}</title>`));
// The repo page is what clients open to install, so the README starts with the Download table.
writeFileSync(
  join(root, "README.md"),
  withDownloadSection(
    `# ${product}

<!-- One sentence for clients: what ${product} does for them. -->

## For developers

Built from rust-template: Tauri 2 (Rust) + React + TypeScript, one codebase for macOS, Windows and Linux.

\`\`\`bash
pnpm install
pnpm dev        # run the app
pnpm verify     # every check CI runs
pnpm release    # on main: verify, then push = update every installed copy
\`\`\`

Rules: [docs/RULES.md](docs/RULES.md) · Updates and installing: [docs/UPDATES.md](docs/UPDATES.md) · Features: [docs/FEATURES.md](docs/FEATURES.md)

## Privacy

The only network request is the update check (it sends the app version and OS). Your data stays on your computer.
`,
    downloadSection({ slug: name, product, releaseRepo }),
  ),
);
edit("CLAUDE.md", (s) => s.replace(/^# .*$/m, `# ${product}: Claude instructions`));
writeFileSync(join(root, "CHANGELOG.md"), "# Changelog\n\n## Unreleased\n\n- Project created from rust-template\n");

let templateCommit = "unknown";
try {
  templateCommit = execSync("git -C " + JSON.stringify(join(root, "../rust-template")) + " rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
    .toString()
    .trim();
} catch {}
editJson("template.json", () => ({
  template: false,
  createdFrom: "rust-template",
  templateCommit,
  createdAt: new Date().toISOString().slice(0, 10),
  repo,
  releaseRepo,
}));

console.log(`✓ ${product} (${name}) initialized
  identifier   ${identifier}
  code repo    ${repo}
  updates from ${releaseRepo}
Next: pnpm install && pnpm verify, then git init. Run pnpm release:setup before the first release.`);
