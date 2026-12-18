# Installing and updating: clients never touch git

```
 you                                GitHub                               client
 ───                                ──────                               ──────
 work on a branch, commit
 merge into main
 pnpm release ── push main ──▶ Actions: test (Linux + Windows)
                               build macOS · Windows 64/32 · Linux
                               sign, publish release v1.2.40
                                                      ◀── first time: opens your repo page in a
                                                          browser, clicks "Download" for their OS
                                                      ◀── later: app opens / comes online and
                                                          checks latest.json
                                                      ──▶ "My App 1.2.40 is available."
                                                          [Later] [Update and restart]
```

**`main` is what clients have.** Every push to `main` that changes code becomes a release
(pushes that only touch `*.md`, `docs/` or `assets/` don't). Work happens on branches, so
unfinished work never reaches a client.

## Supported systems (one codebase)

| System | File | Updates itself |
|---|---|---|
| Windows 10 and 11, 64-bit (also ARM laptops, via emulation) | `<app>-windows-x64-setup.exe` | yes |
| Windows 10, 32-bit (old PCs) | `<app>-windows-x86-setup.exe` | yes |
| macOS 10.15+, Apple Silicon and Intel (one universal app) | `<app>-mac.dmg` | yes |
| Linux, most distributions | `<app>-linux.AppImage` | yes |
| Linux, Debian/Ubuntu package | `<app>-linux.deb` | no: download the new .deb again |

**Windows 7, 8 and 8.1 can't run these apps:** Microsoft stopped WebView2 (the browser engine the
window uses) for them in 2023, and Rust dropped Windows 7. The Windows installer adds WebView2 by
itself when a Windows 10 PC lacks it, and needs no admin password (installs for the current user).

## How a client installs (first time only)

Send them the GitHub page. Its README has a **Download** table (written by `pnpm template:init`)
with links like `https://github.com/<owner>/<repo>/releases/latest/download/<app>-windows-x64-setup.exe`.
Those links never change and always give the newest version. The README also shows the
one-time security prompts for each system:

- **Windows:** "Windows protected your PC" → **More info → Run anyway**.
- **Mac:** drag to Applications and open it from there (never from the `.dmg` window: it can't update itself there). First open is blocked → **Done** (not Move to Trash) → **System Settings → Privacy & Security → Open Anyway**.
  (The app is ad-hoc signed, so macOS doesn't call it "damaged"; without a paid Apple Developer ID
  it is still "unidentified".)
- **Linux AppImage:** allow running it as a program, then double-click it.

Updates installed from inside the app don't show those prompts again.

## How updates work

- `tauri-plugin-updater` checks `latest.json` (endpoint in `src-tauri/tauri.conf.json`) on launch,
  every 6 hours, and **as soon as the internet comes back**.
- Every update is signed with your private key and checked against the public key inside the app,
  so nobody else can push code to your clients.
- On Windows the update installs in "passive" mode (a small progress window, no questions).
- User data stays in the app data folder. If an update changes the database, `Db::open` saves a
  backup first (`app.db.bak-v<N>`).

## One-time setup per app

1. Create the GitHub repo: `gh repo create dann-new/<app> --public --source=. --push`
   (or `--private`, see 2).
2. **Releases must be public** (the app and the client's browser download without logging in):
   - **Public code repo:** nothing more to do. The Download table is in its README.
   - **Private code repo (client work):** create the app with
     `pnpm template:init ... --release-repo dann-new/<app>-releases`. `pnpm release:setup` creates
     that public repo with the Download README. Then make a fine-grained token with
     *Contents: read and write* on it: `gh secret set RELEASE_TOKEN --repo dann-new/<app>`.
     Send clients the **releases** repo page. Only installers are public there, never your code.
3. `pnpm release:setup`: signing key (`~/.tauri/<app>.key`, password in the Keychain), public key in
   `tauri.conf.json`, GitHub secrets. Commit `tauri.conf.json`.
4. **Back up `~/.tauri/<app>.key` and its password.** Lose it and installed apps can't accept
   updates any more: every client must reinstall by hand.
5. `pnpm release` → the first release. Send the client the Download page.

## Fixing a client's problem

1. Client: **About → Copy log folder**, zip it, send it.
2. You: branch (`git switch -c fix/<what>`), reproduce it in a failing test, fix, `pnpm verify`, commit.
3. `git rebase main && git switch main && git merge --ff-only fix/<what>`
4. `pnpm release` (checks everything, then pushes main), then `gh run watch` (about 15-30 min).
5. Client: "Open the app with internet on and click **Update and restart**."

## Things to know

- **No downgrades.** To undo a bad release, revert on main and release again (higher number).
- **Versions** are `major.minor.<commits on main since the last major/minor bump>`. Bump
  major/minor in `tauri.conf.json` by hand: that commit is `x.y.0`, the next `x.y.1`, and so on.
  Local builds on a branch are `x.y.z-dev.N`, which counts as older than the release.
- **GitHub Actions minutes:** public repos are free. On a private repo a release costs roughly
  200+ of the 2,000 free minutes/month (macOS minutes count 10x, Windows 2x). If you release
  often from a private repo, make the code repo public or buy minutes.
- **Paid code signing** (Apple Developer ID $99/yr + notarization; a Windows certificate) removes
  the first-install warnings. Worth it once there are several paying clients.
- **Breaking data changes** run on every client's real data the moment they update: test the
  migration on a copy of realistic data first.
- **Release notes = `RELEASE-NOTES.md`**, written before every release in words staff understand, grouped
  **New / Improved / Fixed** (plain text, `•` bullets). The update window shows it open, and the GitHub release
  page uses it too. `pnpm release` refuses to run until it has changed since the last release. If CI ever finds it
  unchanged, it falls back to the commit subjects grouped the same way (feat → New, perf/refactor → Improved, fix → Fixed).
- `pnpm install-app` (local, macOS) is unsigned and never makes update files. Only CI uses the key.
