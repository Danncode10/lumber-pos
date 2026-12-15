#!/usr/bin/env node
// Pictures for the staff guide, without opening the program: the real screens (src/) in headless Chrome, with the
// made-up answers of mock.js in place of Rust. Never touches a database, so it can run while the dev app is open.
//   node scripts/guide/page-shot.mjs docs/guide/shots/lesson-01.json [only-this-picture]
// The JSON: { "shots": [{ "name", "user": "cashier|encoder|admin" (none = Log on window), "size": [w, h],
//   "theme": "light|dark", "do": [["click", target], ["type", target, "text"], ["scroll", target],
//   ["pick", dropdown, "choice"]],
//   "marks": [{ "n": 1, "at": target, "side": "left|right|top|bottom" }], "crop": [x, y, w, h] }] }
// A target is a CSS selector, or "text=Payment" for the button, link, heading or label with exactly that text.
// Writes docs/guide/img/<name>.png (1.5 pixels per point). Set CHROME for another browser path.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const SCALE = 1.5;
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const [file, only] = process.argv.slice(2);
if (!file) {
  console.error("usage: page-shot.mjs docs/guide/shots/<lesson>.json [picture]");
  process.exit(1);
}
const shots = JSON.parse(readFileSync(resolve(root, file), "utf8")).shots.filter((s) => !only || s.name === only);
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!existsSync(chrome)) {
  console.error(`Chrome not found at ${chrome}: set CHROME to its path.`);
  process.exit(1);
}

const temp = mkdtempSync(join(tmpdir(), "guide-shot-"));
let shot = shots[0];
const server = await createServer({
  root,
  cacheDir: join(temp, "vite"),
  logLevel: "error",
  server: { port: 1431, strictPort: false, hmr: false },
  plugins: [
    {
      name: "guide-mock",
      transformIndexHtml: () => [
        { tag: "script", injectTo: "head-prepend", children: `window.__SHOT__ = ${JSON.stringify(shot).replace(/</g, "\\u003c")};\n${readFileSync(join(here, "mock.js"), "utf8")}` },
      ],
    },
  ],
});
let failed = false;
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  for (shot of shots) {
    const [w, h] = shot.size ?? [1280, 820];
    const out = join(root, "docs/guide/img", `${shot.name}.png`);
    const args = (extra) => ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", `--user-data-dir=${join(temp, "chrome")}`, `--window-size=${w},${h}`, `--force-device-scale-factor=${SCALE}`, "--virtual-time-budget=15000", ...extra, url];
    // Chrome must run beside the server, so not spawnSync on this thread's event loop.
    const run = (extra) =>
      new Promise((done, fail) => {
        const p = spawn(chrome, args(extra), { stdio: ["ignore", "pipe", "ignore"] });
        let text = "";
        p.stdout.on("data", (d) => (text += d));
        p.on("error", fail);
        p.on("close", () => done(text));
      });
    const problem = /data-shot-problem="([^"]*)"/.exec(await run(["--dump-dom"]));
    if (problem) {
      console.error(`${shot.name}: ${problem[1]}`);
      failed = true;
      continue;
    }
    await run([`--screenshot=${out}`]);
    if (shot.crop) {
      const [x, y, cw, ch] = shot.crop.map((v) => Math.round(v * SCALE));
      spawnSync("python3", ["-I", "-c", "import sys;from PIL import Image;p=sys.argv[1];x,y,w,h=map(int,sys.argv[2:]);Image.open(p).crop((x,y,x+w,y+h)).save(p,optimize=True)", out, x, y, cw, ch].map(String), { stdio: "inherit" });
    }
    console.log(out);
  }
} finally {
  await server.close();
  rmSync(temp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
