# Lumber POS: Claude instructions

Desktop app made from `~/dev/rust-lab/rust-template`: Tauri 2 (Rust) + React + Vite + TypeScript, pnpm.
`template.json` says whether this folder is the template itself (`"template": true`) or an app made from it.

**Read `docs/RULES.md` before changing code.** It holds the structure, error, data, test,
security, UI and speed rules (§10: never send or draw a whole table; pages newest first, more on scroll;
sums in SQL; indexes; measure on the real-size developmental database). `docs/UPDATES.md` explains auto-updates and the client maintenance loop.
`docs/NAVIGATION.md` is the guide to every menu and screen, for staff and developers.
`docs/WORKLOG.md` records every finished feature: what we did, how it works, why, and where the code is.

## This app

Point of sale for Philippine lumber and hardware stores. Rules on top of `docs/RULES.md`:
- Money is **whole centavos (`i64`)** everywhere in Rust; the screen only formats it (`src/lib/format.ts`).
- Prices are stored VAT-inclusive (12%); `domain::money::vat_breakdown` (split) and its exact inverse
  `add_vat` are the only VAT formulas. A sale rung up without VAT charges `domain::sale::unit_price(price, false)`
  (the VATable part) and stores `with_vat = 0`. A price typed without VAT in the product form gets `add_vat`
  on saving; `products.price_has_vat` only remembers how it was typed (for the edit window).
- Checkout re-prices from the database in one transaction (`db::sales::checkout`). Never trust a price from the UI.
- Expenses (`domain::expenses`, `db::expenses`): a "Stock purchase" may list products; saving adds them to
  stock (`stock_moves` reason `receive`, note `Expense #N`) in the same transaction, and deleting it takes them
  back out (`receive_undo`), refused if they were already sold.
- Stock changes always write a `stock_moves` row. Products are hidden, not deleted (old slips point at them); the admin can delete a
  hidden one forever only if it was never on any paper (`db::products::delete_forever`; the user, 2026-12-15).
- The slip must keep saying "THIS IS NOT AN OFFICIAL RECEIPT" (not BIR-accredited).
- Schema v1 (template sample `tasks`) shipped in the first release and stays.
- Sample data is for development only: Settings → Developer tools → **Load sample data** / **Clear all data** show only in
  `pnpm dev`, and `db/sample.rs` is not compiled into release builds. Clients always start empty.
- **Developmental database (owner's rule, 2026-12-06).** `pnpm dev` keeps its own file, `developmental_database.db`
  (status bar says so); store apps use `app.db`. It is **their real data from the old PC, cleaned**, never a
  stand-in or made-up sample: real item codes, categories, Um, Stante, prices, cost, Stock on Hand, customers
  (and their history once imported). Build it from the copies we already have (`old-system/data/bigA.sqlite`,
  `old-system/raw/sql/*.txt`); don't ask for the USB unless something is really missing there.
  Cleaning rules: one item per name (NEW / NEW 1 / OLD and "1-1/2" vs "1 1/2" merged; same name in two units keeps
  the real one), tidy codes, categories and units, no minus stock (blank, minus or untrustworthy stock = NaN, not
  counted yet), reorder levels set. **Dates in their data may be off** (see `old-system/notes/dates.md`): keep them
  as they are for now; they are corrected in the real cleanup (PLAN.md → Phase 2), never guessed. It must look like the finished store data: the owner judges the app on it.
  The cleaning script (`old-system/tools/`) is what later turns the full copy from the store into their real
  `app.db`, so every rule goes into that script, never a one-off edit. Private: never in git, tests or docs.
- **"Run the dev app": ask which database first (the user, 2026-12-18).** Two dev databases, each in its own data folder:
  - **test** = the developmental database we build and explore features on:
    `pnpm tauri dev --config '{"identifier":"com.dann.lumberpos.dev"}'`
  - **real** (the user says "correct data" or "real data") = the newest store export cleaned by `/store-data`
    (`old-system/store-release/app.db`, copied as `developmental_database.db` into the `com.dann.lumberpos.real`
    folder): `pnpm tauri dev --config '{"identifier":"com.dann.lumberpos.real"}'`. Only for checking the cleaning and
    what the company will see: never load sample data, test or try features on it.
  Never plain `pnpm dev` (it shares the installed app's folder).
- **Everything copied from the store is organized, loaded and shown (owner's rule, 2026-12-06).**
  `old-system/DATA-INVENTORY.md` lists every table we copied: what it is, rows, years, and **IN APP** (loaded into
  the developmental database, which screen shows it) or **NOT YET**. Update it after every copy and every rebuild.
  Load all of a table (every year, every row), not a sample. Never say "we have all the data" without saying what
  is loaded in the app and what isn't; when a screen needs data we copied but haven't loaded, load it (or say so)
  before showing the screen. The data itself never goes in the repo (it is public); only rules and plans do.
- Brand: Big A Lumber and Hardware. Logo sources in `assets/` (`logo-badge.svg`, `logo-mark.svg`, `app-icon.svg` → `app-icon-1024.png` → `pnpm tauri icon`); in the UI use `src/components/Logo.tsx`. Brand colors are `--brand-*` in tokens.css.

## Activity Log: every staff action is recorded (the user, 2026-12-17)

**Utility → Activity Log** must show every add, change, delete, post, log on and password or level change, with who, when
and old → new. Never a password, not even its length.
- A command that changes data writes its line: `note` (added, deleted) or `note_change` (old → new, with `db::activity::look`)
  in `commands/auth.rs`, under a name listed in `domain/activity.rs`. The test
  `every_command_that_changes_data_is_in_the_activity_log` fails for a command that doesn't.
- **Clicking a line must answer "what changed, and what was it before?"** (the user, 2026-12-17). So a line is never only a text:
  changed = `note_change` or `before.changed(&now)`; new = `look(..).added()`; deleted = `before.gone()` (looked at before deleting);
  many at once = `Said::many` with each one's old → new. A new box on a screen goes in its `Thing` in `db/activity.rs`; papers list
  their items in `lines_sql`.
- **While the user explores a section of the explore guide, do this in the background, without being asked:** go through that
  section's lesson and cards; every action it teaches must leave a clear line (the item's or customer's name, not "#12") whose window shows before and after.
  Fix what is missing or unclear, and add the section's row to the table in `docs/guide/TODO.md` → **Activity Log, lesson by
  lesson**. One short line in the reply is enough.
- When the Utility section comes, its lesson explains the Activity Log from that table.

## Rebuild their system first (replica, then our features)

**The owner's decision (2026-12-04): recreate the old back-office program exactly, then add new features later.**
- Each screen copies the old one: same screen name, same fields and their labels, same columns in the same
  order, same layout (where the search, grids, totals and buttons sit), same buttons, same keyboard flow
  and the same rules (e.g. INV REF NO required and unique, the price choices in the Qty box).
  Read the old screen first: `old-system/extracted/text/<screen>.scx.txt` (controls, captions, SQL) and the
  control positions in its `.scx` (Top / Left / Width / Height; see `old-system/tools/`), plus any photo
  in `old-system/photos/`. **How each screen looks and opens on their PC:** `old-system/inspirations/`
  (start with its `README.md` → `INDEX.md` → `screens/<menu>/<screen>/screen.md` + frames; `NAVIGATION.md`
  for menus, look and flows). Check it before building or changing any screen, and in every reverse-engineering task.
- Allowed differences: the modern look (colors, fonts, spacing from `tokens.css`), correctness fixes
  (one transaction, no lost stock on edit, exact centavos) and safety (confirm before losing work).
  Write every intended difference in the screen's row of `PLAN.md` → **Parity**.
- **Modern look (the user, 2026-12-15): `/modernize-ui <screen>` = simple to find your way in.** Everything the old screen could
  do stays, with its words and rules; its layout doesn't have to. Buttons sit beside what they act on, no dead buttons, rarely
  used details after the click. **Nobody is sent to Setup in the middle of an entry** ("+ Add new …" in the box) and **no box
  waits for New / Start / Edit** (`docs/RULES.md` §6). The user finds one problem: search the whole app for the same one and fix
  them together. Models: Setup → Employee (a form), Setup → Product Entry (a long list). Progress: `PLAN.md` →
  Modern look. New screens are built this way from the start.
- Not allowed until the owner asks: new features, extra fields, merged or renamed screens,
  wizards or any layout outside `/modernize-ui`. Something we can't build yet stays in its place, disabled,
  with "Soon".
- **The owner has asked for features (2026-12-04):** `PLAN.md` → Phase 1 (do first) and
  Phase 8. Their old screen stays the base look; a feature adds to it (extra column at the end, button in
  the same row, a tab) without moving what is there. List each difference under Parity.
- Our earlier screens that aren't in the old program (the Sell cards screen) are parked: kept in the
  code, not in the menus, until the owner wants them back.

## The store's old system (reverse engineering)

We are replacing Big A's old back-office program. What it does: `docs/OLD-SYSTEM.md`; the plan:
`PLAN.md` (its checklist is the open work).
- **This repo is public.** The copied program, its data, photos and private notes live in `old-system/`
  (ignored by git) and never leave it: no client data, no details of their computers (names, logins,
  versions, security problems), no employee or payroll data in commits, tests or docs.
- **Every reverse-engineering or rebuild task starts with the `rebuild-bridge` skill** (global). It drives
  two engines together, each with its own skill for the tool details:
  - **REA** (`morluto/rea`, skill `reverse-engineer-anything`, MCP `rea`): deep evidence: native binaries,
    .NET, JavaScript/Electron, Java, websites, recorded runtime. Installed with `pnpm add -g rea-agents` +
    `rea setup --client claude-code` (CLI at `~/Library/pnpm/bin/rea`, needs Node ≥ 26.12).
  - **Craft Anything** (the installed **Craft Anything app**, skill `craft-anything`, MCP `craft-anything`):
    the study's memory (brief, plan, hypotheses, findings with evidence ids, handoff), screenshot likeness
    and the guided study → build → check loop. Claude Code's MCP server runs the app's own CLI, so Claude
    and the app share Settings and the same study. It stays in **clean room** (Deep mode off): never turn
    Deep mode on for the old program without the owner's yes.
  - `rebuild-bridge` also brings the parity check (old screen vs ours: labels, buttons, columns in order;
    allowed differences = `PLAN.md` → Parity) and runs `update_tools.sh` at the start of a task.
  If an engine is missing, say so and give the user the setup command (`! pnpm dlx rea-agents@latest setup`,
  or `update_tools.sh --install` for Craft Anything); don't guess their tools.
- **Craft Anything keeps its study in the repo root** (`craft.json`, `feed.json`, `investigation.cany/`,
  `inbox/`, `capture/`, `agent-session.jsonl`, `usage.json`). It can hold client material, so it is
  git-ignored: never commit it.
- **The old program (`server9.exe`) is Visual FoxPro**, which REA can't read past the Windows launcher.
  Method that works: REA's PE tools for the launcher (`inspect-artifact`, `inspect-pe-imports`), then
  unpack the appended FoxPro app with `old-system/tools/vfpapp.py` and read its screens / print layouts
  as tables (`scx.py`, `screens.py`, `sql.py`: controls, captions, and the SQL text inside each button);
  data tables (`.dbf`) with a scratch Python env with `dbfread`, run with `-I`. Results go to
  `old-system/extracted/` (private); workflows without client data go to `docs/OLD-SYSTEM.md`.
  Never run the `.exe`, never decompile its compiled code (read its text only), never work around its
  copy protection.
- **Import from old system** (`domain/legacy.rs`) reads the Phase 0 export format (`STOCK_COLUMNS`). The dev
  app holds a stand-in export from `old-system/tools/make_provisional_export.py`; real data never goes in tests.
- Use the old system's words in the UI (Stante, Stock on Hand, Customer Sales Entry, PDC, …).
- Files from the store PC may carry a USB worm: check and clean a stick on the Mac before opening anything.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app (hot reload for `src/`, rebuild for `src-tauri/`) |
| `pnpm verify` | Everything CI checks: typecheck, build, fmt, clippy, all tests. Must pass before a commit. |
| `pnpm test:rust` / `pnpm test:web` | One test layer |
| `pnpm lint` / `pnpm format` | clippy `-D warnings` / cargo fmt |
| `pnpm install-app` | Build (fast local profile) and install to /Applications, relaunch |
| `pnpm release:setup` | One-time: signing key, public key, GitHub secrets |
| `pnpm release` | On main: verify, then push main. CI builds macOS/Windows/Linux and publishes the update to every client |

First Rust build takes a few minutes. Build files go to the shared `~/dev/rust-lab/.shared-target`
(via `~/dev/rust-lab/.cargo/config.toml`). Never run `cargo install`.

## Where things go

- New feature: `domain/<x>.rs` (rules + unit tests) → `db/<x>.rs` (queries + tests) →
  `commands/<x>.rs` (thin) → register in `lib.rs` and give it a level in `domain/access.rs` (log on, 8.1: a
  command without one is refused and a test fails) → typed wrapper in `src/lib/api.ts` →
  UI in `src/features/<x>/` with a `.test.tsx`.
- Schema change: append to `MIGRATIONS` in `src-tauri/src/db/migrations.rs`. Never edit a shipped one.
- New permission/plugin: add to `capabilities/default.json` only with a reason in `docs/RULES.md` §5.
- Colors/sizes: `src/styles/tokens.css` only.
- Menus and what each item opens: `src/features/shell/menus.ts` only (the old program's menus, words and order).
- Staff guide: `docs/guide/*.md` + `docs/guide/img/` (plain words, annotated screenshots of the dev app with
  sample data), shown in the app under **Guide** (top bar, `src/features/guide/`). Not written per change:
  every change staff will see adds a line to `docs/guide/TODO.md`, and `/update-guide` writes them up when
  the user asks (then clears them). `/do-phase-x N` does a phase's code and fills that list.
- Work log: `docs/WORKLOG.md`, one entry per finished feature or fix, newest first, written in the same
  commit that finishes it (format at the top of the file). Plain words with a worked example in pesos, the
  rules and exact messages, why we chose that way, the code path, tests, commit ids, open questions. It is
  what the user reads to understand the system, and what `/update-guide` reads before writing the guide.

## Navigation guide (`docs/NAVIGATION.md`)

Keep it true in the same commit as the change. Update it when you add, build or change a menu item
(its row in **Every menu item**, and **Common tasks** if staff do it often), add a screen, change what a
screen is called or where it opens, or change a shortcut. Part 1 is for store staff (plain words, the old
system's terms, no code); part 2 is for developers. `MenuBar.test.tsx` fails if a menu item is missing from
the guide or its **Soon** doesn't match `menus.ts`.

## Definition of done (every feature/fix)

1. `pnpm verify` passes.
2. Tests at the right layer; a bug fix starts with a failing test.
3. UI handles loading / empty / error+retry / busy.
4. `docs/FEATURES.md` + `CHANGELOG.md` (Unreleased) updated, and `docs/NAVIGATION.md` when a menu or screen changed.
   If staff will see or do something differently (new or changed screen, step, button, message; bug fixes
   too), add a line under **Pending** in `docs/guide/TODO.md`, naming the guide section it makes out of date
   and the `docs/WORKLOG.md` entry that explains it.
5. **When a feature or fix is finished** (its last commit): add or complete its entry in `docs/WORKLOG.md`
   (what staff see, how it works with an example, rules and messages, why, code, tests, commits, guide, open).
   Commit ids not known yet: add them in the next commit. Every finished piece of work is in the log the same day.
6. Commit with a Conventional Commit, and write the subject for the client: it becomes the release notes.

## Git: branches, auto-commit, clean history

**`main` is what every client has: each code push to main is released.** So:

- Work on a branch: `feat/<thing>` or `fix/<thing>` (`git switch -c ...` from an up-to-date main).
- **Commit automatically** (no need to ask) whenever a logical step is done and `pnpm verify` passes.
  One logical change per commit: code + tests + docs together.
- Conventional Commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`, `build:`, `ci:`.
  Subject ≤ 72 chars, imperative, lowercase after the prefix, no period. `feat:`/`fix:` subjects
  become the client's "What's new": write them for the client.
- No WIP, "fix typo" or fixup commits: amend or squash while the branch is unpushed. Never rewrite
  pushed history; never force-push main.
- Finish a branch, linear history only: `git rebase main`, `pnpm verify`,
  `git switch main && git merge --ff-only <branch>`, `git branch -d <branch>`. No merge commits.
- **Ask before pushing main** (`pnpm release`): it ships to every client. Pushing a feature branch is fine.
- **Every release has written notes (the user, 2026-12-18).** Before `pnpm release`, rewrite `RELEASE-NOTES.md` for what
  this release brings since the last one: **New / Improved / Fixed**, `•` bullets, plain words for store staff (screen
  names, what they'll see, no code). The update window shows it open; `pnpm release` refuses an unchanged file.
- An app starts with ONE commit (`chore: create <app> from rust-template`) in a fresh `git init`.
  Never copy the template's `.git`.
- Before committing: `git status` + `git diff --staged`; never `git add -A` on files you haven't looked at.

## One codebase, every OS

Builds for macOS (universal), Windows 10/11 x64 + x86, Linux (AppImage + deb). No Windows 7/8.
Follow `docs/RULES.md` §8: Tauri path APIs only, OS-specific code only behind `#[cfg(target_os)]`
in one small module, `CmdOrCtrl` shortcuts. CI checks Linux + Windows; `pnpm verify` on the Mac covers macOS.

## Never

- `unwrap`/`expect`/`panic!` outside tests (release builds abort: the client's app just vanishes).
- `"csp": null`, remote scripts, or broad permissions "just in case".
- Commit `.env*`, `*.key`, `*.db`, or real client data. The updater key is `~/.tauri/<app>.key`.
- Regenerate the signing key of a released app, or make release tags by hand (CI tags).
- Push main without the user's OK: it goes to every client.

## Template fixes

In an app (`template: false`): if you fix something in a template file (scripts, workflows,
`error.rs`, `db/mod.rs`, updater, tokens, RULES) that would help every app, tell the user in one
line ("This is a rust-template fix") and offer to apply the same generic change in
`~/dev/rust-lab/rust-template` (no app names, copy or data). In the template itself, keep the
sample feature working and `pnpm verify` green.
