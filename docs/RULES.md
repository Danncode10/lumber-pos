# Rules for apps built from rust-template

These rules make an app safe to hand to a client and maintain from far away.
Each rule says **why**, so you can judge edge cases. They came from reviewing the
earlier rust-lab apps (Dann Notes, Follow Boost, Dann Printing Cost, the bid checkers):
what worked there is kept, and what caused trouble is fixed here.

`pnpm verify` checks the rules that a machine can check. Check the rest in review.

---

## 1. Folder structure (one job per folder)

```
src-tauri/src/
  lib.rs          wiring only: plugins, state, the list of commands
  error.rs        AppError: the one error type
  domain/         pure logic: no Tauri, no DB, no files. Unit tests here.
  db/             SQLite: open + migrations (mod.rs, migrations.rs), one file per table group
  commands/       thin Tauri commands, one file per feature
src-tauri/tests/  integration tests through the public library API
src/
  lib/api.ts      the ONLY file that calls invoke(); typed wrappers per command
  lib/errors.ts   AppError type that mirrors error.rs
  features/<x>/   one folder per feature: component, hook, test side by side
  components/     shared UI pieces (no feature logic)
  styles/         tokens.css (all raw values) + app.css
scripts/          init, version, release, release-setup, install-local
docs/             RULES.md (this), UPDATES.md, FEATURES.md
```

- **Logic flows one way:** UI → `api.ts` → command → `domain` / `db`. A command never holds
  business rules; `domain` never imports Tauri. *Why:* logic that needs no window can be
  tested in milliseconds, and moving the app (CLI, web, other UI) stays possible.
- **One feature = one file in each layer** (`domain/x.rs`, `db/x.rs`, `commands/x.rs`,
  `src/features/x/`). Split a file when it passes ~300 lines or does two jobs.
  *Why:* Follow Boost's 450-line `github.rs` / `queue.rs` were the hardest files to change.

## 2. Errors (never crash, never confuse)

- Every command returns `AppResult<T>`. Add a variant to `AppError` instead of returning `String`.
- **No `unwrap`/`expect`/`panic!`/`todo!` outside tests** (clippy denies them). Release builds
  use `panic = "abort"`: one panic closes the client's app with no message. Use `?`.
- Locks: use a helper that recovers from poisoning (`Db::conn()`), never `.lock().unwrap()`.
- Users see `user_message()`: plain words, what to do next, no paths/SQL/stack traces.
  The full detail is logged once (in `Serialize for AppError`).
- The frontend turns every failure into an `AppError` (`toAppError`) and shows it inline
  with **Try again** where retrying makes sense. Never `alert()`, never a blank screen.

## 3. Data safety (a client's data is the product)

- Schema changes = a new entry **appended** to `MIGRATIONS`. Never edit a shipped migration.
- Add columns/tables; don't rename or drop what an older release still reads.
- `Db::open` backs up the file (`app.db.bak-v<N>`) before migrating. Keep that.
- A newer database than the app knows is left alone (a client may reinstall an older build).
- User data lives only in the app data dir. Never next to the app, never in the repo.
- Writes that must all happen or none happen go in one transaction.
- SQL uses parameters (`?1`), never string formatting with user input.

## 4. Tests (in layers, cheapest first)

| Layer | Where | What it proves |
|---|---|---|
| Domain unit tests | `#[cfg(test)]` in `domain/*.rs` | rules and edge cases (empty, too long, unicode, zero, negative) |
| DB tests | `#[cfg(test)]` in `db/*.rs`, `Db::in_memory()` | queries, ordering, not-found, injection-safe |
| Migration tests | `db/mod.rs`, `db/migrations.rs` | idempotent, backup made, data survives reopen |
| Integration | `src-tauri/tests/` | real file DB through the public API, survives restart |
| Component tests | `src/**/*.test.tsx` (Vitest + Testing Library) | states: loading, empty, error + retry, input kept on failure |

- Every bug fix starts with a failing test that reproduces it.
- Test names say the behavior: `old_database_is_backed_up_before_migrating`.
- Query by role/label in UI tests (`getByRole("button", { name: "Add" })`): it also checks accessibility.
- Run in layers while working (`pnpm test:rust`, `pnpm test:web`), `pnpm verify` once at the end.

## 5. Security (least privilege)

- `capabilities/default.json` lists only permissions a feature uses. Adding one (e.g. `fs`,
  `shell`, `http`, `opener`) needs a line in this file saying which feature and why.
  - This app adds `core:webview:allow-print`: the sales slip **Print** button and Reports →
    **Print / Save as PDF** call `window.print()`, which Tauri blocks without it. It only opens
    the system print dialog; it gives no file or network access.
  - This app adds `core:window:allow-set-theme`: Settings → Appearance (Light / Dark) also
    colors the window's title bar to match. It only changes the window's light/dark look.
  - This app registers the `opener` plugin **with no permission in this file**: only Rust calls it, for
    Settings → **Send data to developer** (show the exported .zip in its folder, open a `mailto:` email to the
    developer) and Guide → **Open in web** (one file it wrote itself in the app's cache folder). JS links are not opened by it (`open_js_links_on_click(false)`), and the page can't call it.
- Keep the strict CSP in `tauri.conf.json`. Never set `"csp": null`
  (Dann Printing Cost had this). No remote scripts, no inline scripts. `connect-src 'self'` only lets the page read the
  app's own bundled files (the guide's pictures, for Open in web); nothing outside the app.
- Never load a remote website into a window that has Tauri permissions.
- Validate every command argument in Rust (`domain`), even if the UI validates too.
  The UI is not a security boundary.
- File paths from the UI: resolve them against an allowed base folder; reject `..` escapes.
- Secrets: never in the repo, never in the frontend bundle. The updater private key lives in
  `~/.tauri/<app>.key` + GitHub secrets only.
- Network: only the updater, unless a feature needs more. Say in the README what is sent.
  - This app adds the **tablet server** (8.2, `src-tauri/src/lan/`): off until the admin turns it on in Utility →
    Connected Devices. It listens on the shop network only (private / link-local / loopback addresses, a Host
    that is an address, never a web site name), every call needs a staff's log on (random key in an HttpOnly,
    SameSite=Strict cookie, memory only) and is checked against `domain::access` like a command; POST bodies are
    JSON only; answers carry a strict CSP, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`. Nothing leaves the
    shop. It is plain HTTP, so the shop Wi-Fi needs a password.

## 6. UI design rules

**Every screen handles five states:** loading, empty (with a hint of what to do),
error (message + retry), success, and busy (controls disabled while saving).

- **Tokens only.** Colors, spacing, font sizes and radius come from `styles/tokens.css`.
  No hex values in components. Light and dark both work (system setting).
- **4px spacing grid** (`--s-1`…`--s-6`). Generous whitespace; one primary button per view.
- **Type scale** is fixed (`--text-xs`…`--text-xl`). Uppercase + letter spacing only for
  labels, buttons and small meta text, never for paragraphs.
- **Keyboard first:** every action reachable by Tab, Enter submits forms, Escape closes
  dialogs (except while an update installs), visible `:focus-visible` ring.
- **Accessible names:** inputs have a `<label>` (visually hidden is fine), icon-only
  buttons have `aria-label`, dialogs have `role="dialog"` + `aria-labelledby`,
  status changes use `role="status"`, errors use `role="alert"`.
- **Plain words.** Buttons say what happens ("Update and restart", not "OK").
  Errors say what to do next. No jargon, no codes.
- **No trips to Setup.** A box whose choices are kept in a list (bank, expense, supplier, customer, item, category)
  has "+ Add new …" in it or beside it: it adds the new one, picks it, and what was typed stays. Never a message that
  sends people to another screen first. Someone whose level may not add it reads who can. (`AddSelect`,
  `AddPartyDialog`, `AddItem`.)
- **Boxes are open.** No New / Start / Edit button before typing: an empty form is ready, a picked row's boxes can be
  typed in at once. A box that can't be used now is gray (`disabled`); a value that is only shown is plain text
  (`readOnly`), never something that looks like a box.
- **Never lose input.** Failed saves keep what the user typed. Destructive actions on
  important data get a confirm or an undo.
- **Desktop feel:** no text selection on chrome (`user-select: none` on body; inputs
  and paths stay selectable), no web-page scroll bounce on the shell, window min size set.
- **Motion** is short (`--dur` 140ms), purposeful, and off with `prefers-reduced-motion`.
- Long text wraps (`overflow-wrap: anywhere`) and never breaks the layout.

## 7. Updates and releases

See [UPDATES.md](UPDATES.md). In short:

- **`main` = what clients have.** Every code push to main is released to every installed copy.
  Work on a branch (`feat/<x>`, `fix/<x>`); merge with `git merge --ff-only` when it's done and verified.
- Push main only with `pnpm release` (clean + up to date + `pnpm verify` + confirmation). Never push
  main with unfinished work, and never hand-make release tags (CI tags `v<version>`).
- Versions are `major.minor.<commits on main since major.minor was set>` (`scripts/version.mjs`);
  they only go up. Bumping `1.0` → `1.1` in `tauri.conf.json` makes that commit `1.1.0`.
- An update must open old data: test migrations against a copy of real-shaped data.
- Clients install from the README **Download** table (fixed links to the latest release). Keep it working.
- The update dialog is in `src/features/updater/`. Keep "Later", and keep the data-safety text.
- Never regenerate the signing key for a released app. Back it up.

## 8. One codebase for macOS, Windows and Linux

Supported: **macOS 10.15+** (Apple Silicon + Intel, one universal app), **Windows 10 and 11**
(64-bit and 32-bit; ARM laptops run the 64-bit build), **Linux** (AppImage on most distros, `.deb`
for Debian/Ubuntu). Windows 7/8/8.1 are impossible: Microsoft's WebView2 and Rust both dropped them.

- Paths: always from Tauri's path API (`app_data_dir`, `download_dir`…) and `PathBuf::join`.
  Never hard-code `/`, `\`, `~`, `/Users/...` or `C:\...`.
- OS-specific code only behind `#[cfg(target_os = "...")]` in one small module per concern,
  with a fallback for the other systems. The rest of the code never checks the OS.
- File names a user types: sanitize for the strictest system (Windows forbids `<>:"/\|?*`
  and names like `CON`), and compare case-insensitively where it matters (macOS/Windows).
- Line endings: don't assume `\n` when reading user files (Windows writes `\r\n`).
- Keyboard shortcuts: use `CmdOrCtrl`, and show ⌘ on Mac, Ctrl elsewhere.
- Fonts: the system font stack in `tokens.css`; never a font only one OS has.
- CI runs every check on Linux and Windows; your Mac's `pnpm verify` covers macOS.
- Test by installing the real build on each OS before handing a big change to a client.

## 9. Code style

- `cargo fmt`, clippy with `-D warnings`, TypeScript `strict` + `noUncheckedIndexedAccess`.
- Doc comment (`//!`) at the top of every Rust module saying what it owns.
- Comments explain **why**, not what.
- Small functions with clear names beat comments.
- `unsafe` is denied. If a platform API needs it, `#[allow(unsafe_code)]` on that one
  item with a `// SAFETY:` comment.
- Commands that touch disk or network are `async` (sync commands run on the main thread
  and freeze the window).
- Logging: `log::info!/warn!/error!`, never `println!`. Logs go to the file shown in About.
  Never log user content or secrets.
- Dependencies: prefer std and existing crates. Before adding a crate, check it is
  maintained and needed. Keep tauri/serde/rusqlite versions the same as other rust-lab
  apps (the shared build folder reuses them).

## 10. Speed: fast with years of data

A store's database grows to hundreds of thousands of lines. Every screen must stay instant with all of it.

- **Measure first, then fix the slow part.** Time the query (and `EXPLAIN QUERY PLAN`) on a database of real size,
  then the transfer to the screen, then the drawing. Usually the database is fast and the screen is slow
  (owner, 2026-12-06: a year of sales took 83 ms to read but lagged because 5,000 rows were sent and drawn).
- **Never send or draw a whole table.** Lists come from the database in pages, newest first: 50–200 rows, the
  next page when the user scrolls near the bottom (an `IntersectionObserver` on a sentinel, plus a "Show more"
  button) or a pager. A search box asks for at most a few hundred matches. Commands that return lists take
  `offset` / `limit` and clamp the limit.
- **Totals, counts and sums are computed where the data is** (SQL, or one pass in Rust), sent as numbers, never
  added up in React from rows.
- **Filter, sort and group in SQL**, never in TypeScript on big arrays. Every `WHERE` / `ORDER BY` on a big table
  has an index that matches it (check `EXPLAIN QUERY PLAN`: `SEARCH ... USING INDEX`, not `SCAN`); a new index
  is a migration.
- **No stale answers, no extra requests.** Each screen counts its loads and drops an answer that arrives after a
  newer request (‹ › clicked quickly); typing in a search waits ~150 ms before asking.
- **Keep the one database connection free.** Queries are short; big jobs (import, export, rebuild) run in one
  transaction with prepared statements, in an `async` command so the window never freezes.
- **Cache only after measuring**, and only with a clear moment when the cache is thrown away (e.g. after a sale is
  saved). A fast query beats a cache that can show old numbers.
- **Draw less:** stable `key`s, no work in render for every row, no state change per keystroke that redraws a
  whole list.
- **Test at real size:** check every new list in the developmental database (the store's real data) with its
  widest range (Yearly, All) before calling it done; first rows on screen in well under a second.

## 11. Definition of done

1. `pnpm verify` passes (typecheck, build, fmt, clippy, all tests).
2. New behavior has tests at the right layer (section 4).
3. All five UI states are handled (section 6), and lists stay fast with real-size data (section 10).
4. `docs/FEATURES.md` describes it in user words. `CHANGELOG.md` has a line under Unreleased.
   `docs/WORKLOG.md` has a dated entry (newest first): what changed, how it works with an example,
   the rules and messages, why this way, where the code is, tests, commits and what is still open.
5. Committed with a Conventional Commit (`feat:`, `fix:`…). Subjects become the client's
   "What's new", so write them for the client: `fix: report export works with long names`.
6. History stays clean: one logical change per commit, no WIP/fixup commits (amend or
   squash before pushing), never rewrite pushed history. See CLAUDE.md "Git: clean history".

## Removing the sample

The task list shows the full pattern. When the app has its first real feature, delete:
`src-tauri/src/domain/tasks.rs`, `src-tauri/src/db/tasks.rs`, `src-tauri/src/commands/tasks.rs`,
`src-tauri/tests/tasks_flow.rs`, `src/features/tasks/`, the `tasks*` entries in
`lib.rs`/`mod.rs`/`api.ts`. **Before the first release only**, replace the v1 migration
with your own. After a release, add new migrations instead (section 3).
