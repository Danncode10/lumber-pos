# Store data: extract from old PC → clean into real `app.db` → load onto shop PC

Guide the user through extracting the store's latest data from the old back-office PC onto a USB stick, cleaning it safely on this Mac into the **real production database (`app.db`, never `developmental_database.db`)**, and loading it onto the shop PC so staff can start working right away.

**Public repo rule:** never copy any private paths, PC names, credentials, client names, or numbers from `old-system/` into git commits, tests, or docs. Keep all real data and checklists inside `old-system/` (git-ignored).

Arguments (optional): `$ARGUMENTS` — `prep` (before/at the old PC), `clean` (after plugging the USB back into the Mac), or `load` (copy the cleaned `app.db` onto a freshly erased USB for the shop PC). If omitted, auto-detect from `/Volumes/`!

---

## Auto-detect what step we're on

1. Run a quick read-only check of `/Volumes/` (ignoring `Macintosh HD` and any external dev SSD like `Dann SSD`) and check whether `old-system/store-release/app.db` already exists.
2. Pick the mode:
   - If the user passed `prep`, `clean`, or `load`, run that mode.
   - Else if a USB stick is mounted in `/Volumes/` AND contains a `sql/` folder with `stock_mstr.txt` → run **Mode 2 (`clean`)** right away!
   - Else if a USB stick is mounted WITHOUT `sql/` AND `old-system/store-release/app.db` is newer than today's raw export → ask whether they want **`prep`** (put `EXPORT.BAT` on the stick) or **`load`** (put the cleaned `app.db` onto the stick).
   - Else → run **Mode 1 (`prep`)**.

---

## Mode 1 (`prep`): Prepare USB & exact steps for the old shop PC

1. Read `old-system/VISIT-2-GET-THE-DATA.md` and `old-system/VIRUS-NOTE.md` silently (never print sensitive credentials or internal PC details if not needed for the step).
2. If a USB stick is plugged in right now, check if `EXPORT.BAT` is already on it; if not, offer to copy `old-system/stick/EXPORT.BAT` onto the stick (after reminding the user to erase it as MS-DOS FAT / MBR if it has anything else on it).
3. Give the user a short, numbered, phone-readable checklist of **exactly what to click and type on the old shop PC**:
   - Plug in the USB stick → if AutoPlay pops up, press **Cancel**. **Never double-click the USB folder** (that triggers the USB worm).
   - **Start → Run…** → type `cmd` → **OK**.
   - Find the stick's drive letter in **My Computer** (e.g. `E:` or `F:`).
   - In the black Command Prompt window, type:
     ```
     E:
     EXPORT.BAT
     ```
     (replace `E:` with the stick's actual letter).
   - Wait until it prints `===== DONE =====` (do not close the window; big tables take ~1 minute).
   - Type `exit` → **Safely Remove Hardware** → unplug the stick.
   - Plug the stick into this Mac and run `/store-data` again.

---

## Mode 2 (`clean`): Detect USB, remove worm, clean data, build real `app.db`

1. Find the mounted USB volume under `/Volumes/` that has `sql/` (if more than one removable volume exists, show their names and ask which one).
2. **Clean the USB worm FIRST (before touching anything else):**
   - List root files on the stick and delete any worm artifacts (`RECYCLER`, `autorun.inf`, `*.lnk`, `*.exe`, `*.scr`, `*.vbs`).
   - Run `find "$STICK" \( -iname '*.exe' -o -iname '*.lnk' -o -iname '*.scr' -o -iname '*.vbs' -o -iname 'autorun.inf' \)` and confirm it prints **nothing**. Delete any matches inside `sql/` too.
3. **Archive old copy & copy fresh export into `old-system/raw/sql/`:**
   - If `old-system/raw/sql/` already has files, move/copy them to `old-system/raw/sql-backup-$(date +%F-%H%M%S)/`.
   - Copy `"$STICK/sql/"` into `old-system/raw/sql/`.
   - Confirm `stock_mstr.txt` and `category.txt` are present and non-empty.
4. **Build the real store database (`app.db`, NOT `developmental_database.db`):**
   - Run `bash old-system/tools/build_store_db.sh`.
   - It automatically:
     - Loads all tables into `old-system/data/bigA.sqlite`.
     - Merges duplicate items (`NEW` / `NEW 1` / `OLD`, `1-1/2` vs `1 1/2`), tidies codes/categories/units, marks negative or unreadable stock as **`NaN`** (so **Home** and **Product Entry** show staff exactly what to count in the shop), sets 2-week reorder levels, and generates `merges.csv`, `nan-stock.csv`, and `no-price.csv`.
     - Builds **`old-system/store-release/app.db`** with the latest Lumber POS schema, loads all history (sales + agents/encoders, stock movement, deliveries, expenses, balances, setup lists, customer payments), verifies zero `users` (so first launch prompts to create the Admin login), checkpoints + `VACUUM`s into one self-contained file, and verifies `PRAGMA integrity_check = ok`.
     - Generates `old-system/store-release/LOAD-STORE-DATA.BAT` and `README-STORE-CHECKLIST.txt`.
5. **Audit & report to the user (concise):**
   - Show the **Store Data Readiness Report** counts (active items, merged duplicates, `NaN` items to count, `₱0` price items, Stock on Hand check items, customers, suppliers, sales, deliveries, payments, expenses, date range check).
   - Update `old-system/DATA-INVENTORY.md` with today's copy date and row counts.
   - Ask the user: *"Ready to copy `app.db` onto a freshly erased USB stick? Erase the stick in Disk Utility (MS-DOS FAT) first so zero worm files ever go back, then say go (or run `/store-data load`)."*

---

## Mode 3 (`load`): Put clean real `app.db` on USB & load onto shop PC

1. Detect the clean USB stick in `/Volumes/`. Verify it has NO worm files (`RECYCLER`, `*.lnk`, `*.exe`, `autorun.inf`) and NO old `EXPORT.BAT` / `sql/` folder left behind (if it still does, stop and ask the user to erase it in Disk Utility first!).
2. Copy ONLY:
   - `old-system/store-release/app.db`
   - `old-system/store-release/LOAD-STORE-DATA.BAT`
   - `old-system/store-release/README-STORE-CHECKLIST.txt`
   - `old-system/store-release/checklists/` (`merges.csv`, `nan-stock.csv`, `no-price.csv`)
   onto the USB stick, verify `app.db` byte size matches, and remind the user to eject the stick safely.
3. Give the user the exact 4-step shop PC checklist:
   1. Download and install the latest **Lumber POS** Windows installer from the GitHub Releases page (if already installed, make sure it is **closed**).
   2. Plug in the clean USB stick and double-click **`LOAD-STORE-DATA.BAT`** (backs up any existing `app.db` and copies the clean `app.db` into `%APPDATA%\com.dann.lumberpos\app.db`).
   3. Open **Lumber POS** → create the Admin username & password → verify **Home** shows real store data (and NO yellow "Developmental database" tag in the bottom-right status bar).
   4. Point staff to the built-in cleanup tools: **Home → Open Product Entry** (red `NaN` stock items to count in the shop) and **Utility → Maintenance → Stock on Hand check**.
