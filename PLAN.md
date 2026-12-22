# Plan: finish the replacement of Big A's old back-office program

> **Explore guide:** https://claude.ai/artifact/13tLPcd8pSXwDdP1BbgUcn (slug 00671f99-38c9-4cdd-8303-fb120b90965f): your setup checklist and feature tour; mark each feature and run /explore-prototype read.
> Each item's `say` field holds the user's own words for the owner: keep it when writing a `reply`. Each section ends with a `doc-…` card; `/update-guide section <name>` writes that section's guide from it.

Goal: Big A does all its back-office work in Lumber POS, **in their own words, screens and order**, with
their real data loaded, plus the features the owner asked for. How the old program works:
`docs/OLD-SYSTEM.md`. The checklist below is the open work (there is no separate TODO file).

## How to work on this plan (read first)

1. **Look at the old screen before building one.** Every screen staff use was filmed on 2026-12-04 and
   sorted by menu in `old-system/inspirations/` (private, git-ignored):
   - `README.md` → `INDEX.md` (menu path, `.scx` file, folder) → `screens/<menu>/<screen>/screen.md`
     and its frames. `NAVIGATION.md` has the menus, the look (colors, grids, button rows) and the flows.
   - Exact labels, control positions and the SQL behind each button: `old-system/extracted/text/<screen>.scx.txt`
     and the `.scx` itself (`old-system/tools/scx.py`).
2. **Use the `rebuild-bridge` skill** for every reverse-engineering step, as `CLAUDE.md` says: it drives
   REA (skill `reverse-engineer-anything`) and the Craft Anything app (skill `craft-anything`) together and
   checks each screen against the old one (`parity_check.py`). The FoxPro part is read with the
   `old-system/tools/` scripts.
3. **It should look like their screen, but it does not have to be identical.** Keep their screen name,
   field labels, column order, layout and keys as the base, so staff feel at home. Where an owner's
   feature (Phase 1, Phase 8) or a correctness fix needs more, add it **without moving what is already
   there**: an extra column at the end, an extra button in the same button row, a new tab. Write each
   difference in **Parity** below.
4. Each feature: `domain/<x>.rs` (rules + unit tests) → `db/<x>.rs` (queries + tests) → `commands/<x>.rs` →
   `lib.rs` → `src/lib/api.ts` → `src/features/<x>/` with a `.test.tsx`; menus in `src/features/shell/menus.ts`;
   `docs/NAVIGATION.md`, `docs/FEATURES.md`, `CHANGELOG.md` in the same commit; schema changes appended to
   `MIGRATIONS` (never edit a shipped one). Every screen handles loading / empty / error+retry / busy.
5. **No client data in the repo**: frames, names, amounts and the store PC stay in `old-system/`. Tests use
   made-up rows. Describe a layout in words, never paste a frame into `docs/`.

## Where we are (2026-12-04, release v1.0.23)

Built: the old menus (Setup · Transaction · Monitoring · Report · Utility, "Soon" for what is missing),
Home, **Product Entry** (their columns, Stante, Credit / Price A / Price B), **Customer Sales Entry**
(copy of the Customer Query & Billing Window: Qty box with Select Price, INV REF NO, INV TYPE, their TERMS
list, customers typed or picked and saved, a warning when the Date is not today), **View Customer Sales
Entry** (their columns and totals, Daily / Monthly / Yearly, CSV), Purchase / Expense Entry (our own
layout, to be replaced), **Import from old system** (products, categories, customers from the real
export), Settings, About. The real export of their database is in `old-system/raw/sql/`.

Already right in ours, and wrong in theirs (keep it that way): every sale line stores its own price and
cost when it is saved, so changing a price later never changes old sales; every stock change writes a
`stock_moves` row; checkout re-prices from the database in one transaction.

## Overall checklist

Tick a phase when every box in its own checklist is ticked. Each phase below has its own checklist.

- [x] Phase 0: copied and read the old program, exported their whole database, filmed every screen; built
      the old menus, Product Entry, Customer Sales Entry, View Customer Sales Entry, Import (products,
      categories, customers); released v1.0.23
- [ ] Phase 1: the owner's first features (Stock Movement, price history, override and discount, export all data)
  (all built on `feat/phase-1`, 2026-12-05; only the release is left)
- [ ] Phase 2: their real data: all of it copied at the store, cleaned with the owner, then a fresh database on their new PC
- [ ] Phase 3: Setup menu
- [ ] Phase 4: Transaction menu
- [ ] Phase 5: Monitoring menu
- [ ] Phase 6: Report menu
- [ ] Phase 7: Utility menu and the main window
- [ ] Phase 8: the owner's later features (log on and activity log, cashier tablet, payroll, agents)
- [ ] Go-live at the store
- [ ] Phase 9: insights from their data (smart reorder levels, then other insights), after go-live
- [ ] Housekeeping: `feat/product-sort` (merge or drop), untracked `GEMINI.md` (keep, ignore or delete),
      push `main` with the next release

---

## Phase 1: the owner's first features (do these first)

**Checklist**
- [x] 1.1 Stock Movement
  - [x] `domain/stock.rs`: running balance and movement types, unit tests
  - [x] `db/stock.rs`: ledger query (the index was already there), db tests
  - [x] command + `api.ts` wrapper
  - [x] Monitoring → Stock Movement screen (item list, Display Ledger, dates, PRINT, CSV, Exit) + test
  - [x] Blue **Stock Movement** link in Customer Sales Entry opens the picked item
  - [x] Difference shown when the balance and Stock on Hand disagree
  - [x] NAVIGATION, FEATURES, CHANGELOG, Parity row
- [x] 1.2 Price history with a graph
  - [x] Migration: `price_changes` table
  - [x] Every price/cost change writes a row (Product Entry, import; later Purchase Entry, Update Pricelist)
  - [x] **Price history** button in Product Entry: graph (whole history, dots for each sale), list of changes, prices sold at
  - [x] Hint when a new item's description is almost the same as an existing one
  - [x] Tests: two changes show in order; old sales keep their price
  - [x] NAVIGATION, FEATURES, CHANGELOG, Parity row
- [x] 1.3 Override price and discount in Customer Query Details
  - [x] Migration: `sale_items.list_price_cents`, `discount_cents`, `override_reason`
  - [x] Invoice discount under TOTAL DUE (Disc, ₱ or %): shared by the lines for Cash / Credit / profit and the reports (v13 `sale_items.sale_discount_cents`); below cost asks first
  - [x] `domain/sale.rs`: override and discount rules, VAT on the charged amount, below-cost check, unit tests
  - [x] `db::sales::checkout` checks every override against the database; no reason or unconfirmed below cost refused (test)
  - [x] Clickable Uprc and a Disc column in Customer Query Details (Change price box)
  - [x] Owner, 2026-12-06: Qty, Uprc and Disc typed right in Customer Query Details; Override in the Qty box
        (typing in Price picks it); quantities shown as 2 / 0.5 (no .00), money with ₱
  - [x] Owner, 2026-12-06: Override as **New Retail Price of this item** (saved to Product Entry + Price history on
        SAVE, same transaction); **Price history** button in the Qty box
  - [x] Owner, 2026-12-06: an earlier Date prices the invoice as on that day (Price history), grid included
  - [x] Owner, 2026-12-06: Disc box in the Qty box; price graph with one step per price, labelled, scale fitted
  - [x] Owner, 2026-12-06: pencil on Unit / Retail / Credit Price in the list (Save price confirms); New Unit Price
        (cost) with a New Retail Price; graph shows both prices and the profit per piece
  - [x] Slip shows the line discount; View Customer Sales Entry: S-Price is the charged price, Tcm and profit less the discount
  - [x] Owner, 2026-12-07: **Mode of Payment** (Cash, GCash, MariBank, Bank transfer, Cheque) and **Ref No.** for a CASH
        invoice (required for all but Cash; CHARGE = paid later); shown in the confirm, the slip, View Customer Sales Entry and its CSV
  - [x] NAVIGATION, FEATURES, CHANGELOG, Parity row
- [x] 1.4 Export all data
  - [x] Settings → **Export all data**: `.zip` with every table as CSV, the database file and the app version (saved in Downloads like the other exports: no new permission)
  - [x] Test: the zip holds every table; busy and error states
  - [x] FEATURES, CHANGELOG
- [ ] Release Phase 1 (ask before pushing `main`)

### 1.1 Stock Movement (Monitoring → Stock Movement, and the blue link in Customer Sales Entry)

Their screen: `inspirations/screens/03-monitoring/stock-movement/`, `ledger1.scx`. Item list on the left
(Description | Code, with a search), **Display Ledger** shows the chosen item's movement on the right,
**PRINT STOCK MOVEMENT**, Exit.

- Ledger for one item: date, reference (INV REF NO / receipt no., expense or transfer no.), type
  (sale, delivery, transfer in / out, return, adjustment, import), customer or supplier, qty in, qty out,
  **running balance**, encoded by. Newest last, like theirs. From and To dates (default: from the first
  movement).
- Source: `stock_moves` (already written for every change) joined to sales, expenses and, later,
  transfers and returns. The balance must equal the product's Stock on Hand; if not, show the difference
  (never overwrite stock silently, which theirs does when the screen opens).
- Opening it from Customer Sales Entry (the **Stock Movement** blue link) shows the highlighted item.
- PRINT STOCK MOVEMENT: our print layout in their order; CSV download like the other views.
- Data: no new table. `domain/stock.rs` (running balance, type labels), `db/stock.rs` (ledger query with
  an index on `stock_moves(product_id, created_at)`).
- Done when: for a product with sales, a stock purchase, an expense undo and an edit, every row and the
  final balance are right (db test); the screen handles an item with no movement.

### 1.2 Price history, with a graph (owner: old prices must not change when a price is edited)

Their problem: editing an item's price also changes the computation for old records, so staff create the
same item again under a slightly different description to keep the old price (that is why many
descriptions repeat). Ours already keeps each sale's own price; what is missing is the **history**.

- New table (append to `MIGRATIONS`): `price_changes (id, product_id, field, old_cents, new_cents,
  changed_at, changed_by, note)`, `field` one of cash price, cost (Unit Price), credit, price A, price B.
  Written in the same transaction as every change: Product Entry save, Purchase Entry (cost and price
  from a delivery), Update Pricelist, import (one starting row per product).
- Product Entry: a **Price history** button (same button row) opens the item's history: a line graph of
  Cash Price and cost over time (Daily / Monthly / Yearly like the other views), the list of changes
  below (date, field, old → new, who), and the prices it was actually sold at (from `sale_items`).
- Duplicates: Product Entry shows a hint when a new item's description is almost the same as an
  existing one ("Same item? Change its price instead: the old sales keep their price").
- Done when: changing a price twice shows both changes and the graph; old sales still show their old
  price (test); the import writes one starting row per product.

### 1.3 Override price and discount in Customer Sales Entry (Customer Query Details)

Owner: the price must be editable **in Customer Query Details** (the lines grid), not only through the
Qty box, and they want a **discount** option. Their screen: `inspirations/screens/02-transaction/customer-sales-entry/`
(the Qty box has Override, and **Adjust Retail Price** needs a supervisor).

- Each line in Customer Query Details gets an editable **Uprc** (override) and a **Disc** column at the
  end (peso amount or %). Changed lines are marked; Tamount and TOTAL DUE follow.
- A discount for the whole invoice under TOTAL DUE (amount or %), shown on the slip and in View Customer
  Sales Entry (Net already exists there).
- Rules (in `domain/sale.rs`, never trusted from the screen): checkout still re-prices from the database;
  an override is sent as "this line, this price, this reason", the backend checks it and stores both the
  list price and the charged price on `sale_items` (new columns `list_price_cents`, `discount_cents`,
  `override_reason`). A price below cost asks for confirmation. VAT is computed on the amount actually
  charged. Until log on exists (8.1), Override and discount record "encoded by"; with 8.1 they need the
  supervisor level, as in theirs.
- Done when: an overridden line and a discounted invoice save the right totals, VAT and profit (Cm / Tcm in
  View Customer Sales Entry use the charged price); a tampered price from the UI is refused (test).

### 1.4 Export all data (for the developer, while they use it)

Settings → **Export all data**: one `.zip` with every table as CSV plus the database file and the app
version, saved in Downloads (like the other exports). For support: the store sends it, the developer opens it to see what
went wrong. Use the existing backup code; no network.

---

## Phase 2: their real data, complete and checked

**The data path (owner's decision, 2026-12-06).** Until we have all of their data, we build and test on a
practice copy. Then, in this order:
1. **Developmental database (now).** `pnpm dev` keeps its own file, `developmental_database.db`, and the
   status bar says "Developmental database". It holds their real data, cleaned (CLAUDE.md rule); rebuilt any time.
   It is never copied to the store. Store apps keep using `app.db`.
2. **Get ALL the data at the store.** On the old PC, copy every table, complete, including every transaction
   from years ago (sales, deliveries, payments, returns, transfers, expenses: all years), not only the item list
   (`old-system/VISIT-2-GET-THE-DATA.md`). Check the counts against their screens before leaving. Clean the
   stick on the Mac first (USB worm).
3. **Clean it on the Mac**, the same way the developmental database was cleaned (2026-12-06,
   `old-system/tools/clean_dev_database.py`):
   - **One item per name.** Names that differ only by NEW / NEW 1 / OLD, or by "1-1/2" vs "1 1/2", become one
     item with the clean name (e.g. TEST BAR NEW / NEW 1 / OLD → TEST BAR). The same name in two units (an `OLD-####` copy in "pc" and the real one in bag / roll / kg) keeps
     the real one. Their old sales and deliveries move to the item that stays, so history is kept.
   - **The owner checks the merge list** (a CSV: kept item, removed items, their prices) before it is final:
     some pairs may really be different things (e.g. a box and a piece).
   - **No negative stock, and no guessed stock.** Stock that is blank, negative or doesn't add up comes in as
     **NaN (not counted yet)**, never as 0 or a minus number.
   - Customers the same way (one customer per name), and items with no price or cost listed for the owner.
   - **Dates:** dates in their data may be off (private note `old-system/notes/dates.md`). Find the offset from
     known real dates during this cleanup and correct every date by it; until then dates are kept as they are.
   Never in tests or git.
4. **Export the cleaned data** as one file in the import format.
5. **Fresh start at the store.** Install the app on their new PC (empty `app.db`), Import from Old System
   with the cleaned file (the full data: items, customers, suppliers, balances and every year of history, in the
   same format the developmental database uses), check samples against the old screens, then they start using it.
6. **After go-live: no more USB trips.** When the developer needs their data, staff click **Export all data**
   (Settings, 1.4) and email the .zip to the developer. The developer loads it into the developmental database with
   the same scripts. Make this one clear step for staff ("Send data to developer": export, then the email is ready).

**What we copied and what the app shows:** `old-system/DATA-INVENTORY.md` (private). Every table there is either
IN APP or on the checklist below.

**NaN stock (not counted yet), owner's request 2026-12-06.** An item whose stock we don't know shows **NaN**
in Stock on Hand (product list, Customer Sales Entry, Stock Movement) with a warning: "Not counted yet: count it
in the shop and enter the count". When staff log on they see how many items are NaN. Entering a count (Post
Beg. Inventory / Product Entry) turns NaN into a number, with a `stock_moves` row. Selling a NaN item is
allowed but warns, and its stock stays NaN until counted or until stock comes in: NaN then counts as 0, so 2 that arrive make
it 2 (the user, 2026-12-16). Reports skip NaN items in stock totals and say how
many were skipped.

**Checklist**
- [x] Developmental database: own file name in `pnpm dev`, label in the status bar
- [x] Developmental database = their real items and customers, cleaned (real codes, categories, Stante, stock, reorder levels from sales; one item per name; no minus stock), rebuilt with `old-system/tools/rebuild_dev_db.sh`
- [x] NaN stock: "not counted yet" state, shown and warned on every screen with Stock on Hand, cleared by a count
      (v16 `products.stock_counted`; Home note with the count until log on (8.1) shows it there; reports with stock
      totals come in Phase 6 and skip NaN items, saying how many)
- [ ] Clean-up tool for the real data: the dev script's rules plus history moved to the item that stays, merge list for the owner
      (the developmental build already does this: merges.csv, nan-stock.csv, no-price.csv; run on the full copy at go-live)
- [ ] All their data copied at the store, counts checked against their screens (store visit)
- [ ] Clean-up list (duplicates, typos, missing prices, impossible stock), each fix decided by the owner (owner)
- [ ] Cleaned export, imported into a fresh database on their new PC (go-live)
- [x] Products, categories, customers import
- [x] Suppliers import (table `s1`), with Cust. no / Contact no / Credit Limit for customers and each sale linked
      to its customer (v17); the Supplier's Entry and Customer's Entry screens come in Phase 3
- [x] Opening balances: customers, suppliers (v18 `opening_balances`, one per party, posting again replaces it;
      their `bcbal` / `bsbal` loaded into the developmental database). Screens: Phase 7 (Post Customer / Supplier
      Balance, Forward Balance). PDC on hand comes with Payment (Phase 4), from their `cuschk`
- [x] Stock on Hand check screen (stored vs recalculated, owner picks): Settings → **Stock on Hand check**, one
      row per closing line the data load wrote; Keep theirs / Use history (a logged count)
- [x] Sales history import (`sale01`, remark `SALES`, every year) into the developmental database (`old-system/tools/import_sales_history.py`); owner wants it
- [ ] Load every NOT YET table of `old-system/DATA-INVENTORY.md` into the developmental database (each with its screen:
      done for suppliers and opening balances; the rest arrive with their screens in Phases 3–7)
- [x] "Send data to developer": Export all data, then an email to the developer ready with the .zip (after go-live)
      (Settings; the developer's email is typed in Store details at install, never in the code)
- [ ] Deliveries, stock transfers and payments history (`sale01` Dlvry / STK, `spntry`, `stktrns`, `chpymnt`, `shpymnt`) into the developmental database, so Stock Movement and AR show the past
- [ ] Acceptance: sample items (stock, cost, prices) and sample customer balances match theirs
- [ ] Real data loaded on the test laptop

- Import the real export into the dev app and the test laptop: products, categories, customers (done),
  then **suppliers** (table `s1`, read by Supplier's Entry) and **opening balances** (customer and supplier balances, PDC).
- **Stock on Hand check:** their stored stock drifts (editing or deleting a sale never gives stock back).
  Compute Post Beg. Inventory + lines in − lines out (skipping `DELETED`) per item, show the differences,
  the owner chooses which to keep.
- **Sales history** (optional, owner decides): import `sale01` lines with remark `SALES` so View Customer
  Sales Entry, Stock Movement and price history show the past. Checked against their screen totals
  (Cash, Credit, Cost, Profit per day matched for a sample day).
- Acceptance: for a sample of items stock, cost and prices equal theirs; for a sample of customers the
  balance equals their AR Ledger and Statement of Account.

## Phase 3: Setup menu

**Checklist**
- [x] Supplier's Entry (Setup → Supplier)
- [x] Customer's Entry (Setup → Customer), with credit limit; Avail. Balance and PDC filled since Payment (Phase 4)
- [x] Stock Maintenance layout for Product Entry
- [x] Bank Name - Supplier
- [x] Bank Name - Customer
- [x] Setup Location (Stante list and Category: add, rename with their items, delete; Unit Measurement view only)
- [x] Invoice Control (booklets of 50; the save dialog of Customer Sales Entry names the booklet and warns when a
      numeric INV REF NO is in none: a warning, not a refusal; ask the owner if theirs refused)
- [x] Expense Description (Expense Header; used by Expense Entry in Phase 4)
- [x] Employee (with 8.1): Username Entry
- [x] Menus, NAVIGATION, FEATURES, CHANGELOG, Parity rows (release waits for the owner's OK to push main)

Inspirations: `screens/01-setup/`. Master entry screens share one layout: boxes on top, **black grid with
green text** below, buttons **Add New, Cancel, Save, Edit, Update, Delete, Exit**.

| Item | Their screen | Build |
|---|---|---|
| Supplier | Supplier's Entry (`asntry.scx`): Cust. no, Company, Address, Contact no; grid Supplier / Code / Address / Contact No | new `suppliers` table (code, company, address, contact) |
| Customer | Customer's Entry (`acntry.scx`): + Credit Limit; grid Customer / Code / Address / Avail. Balance / PDC / Credit Limit | extend `customers` (code, contact, credit limit); balance and PDC from Phase 4 payments |
| Product Entry | Stock Maintenance (`aprod.scx`) | switch ours to their layout (boxes on top, grid below) + 1.2's Price history button |
| Bank Name - Supplier / - Customer | `bntry.scx`, `cbntry.scx` | bank list; supplier banks keep the next check no. |
| Setup Location | `stloc1/2.scx` | the Stante list (today free text) |
| Invoice Control | `invctrl.scx` | invoice booklets (from / to numbers); INV REF NO checked against them |
| Update Description | greyed in theirs | stays greyed |
| Expense Description | Expense Header (`pref4.scx`): Description box, list "Expense", Start / Save / Edit / Update / Remove / Cancel / Exit | expense description list, used by Expense Entry |
| Employee | not filmed (`pass1.scx` Username Entry) | built with 8.1 log on |

## Phase 4: Transaction menu

**Checklist**
- [x] Edit/Delete Cust. Sales Entry (stock and AR follow)
- [x] Purchase Entry (Product Delivery Entry), replacing our purchase expense (the old Stock purchase expenses stay
      as they are; the menu now opens Product Delivery Entry)
- [x] Edit/Delete Purchase
- [x] Payment ▸ Customer
- [x] Payment ▸ Supplier (next check no. per bank)
- [x] Edit/Delete Payment ▸ Customer / Supplier
- [x] Payment Adjustment ▸ Customer / Supplier (Adjustment + / - / Edit/Delete)
- [x] Stock Transfer - Delivery Item In
- [x] Stock Transfer - Item Out
- [x] Edit /Delete Stock Transfer
- [x] Sales Return + Edit Delete Sales Return
- [x] Purchase Return + Edit Delete Purchase Return
- [x] Expense Entry (Voucher), replacing our expense form
- [x] Payment submenus (▸) in `menus.ts` (they open under their item)
- [x] Menus, NAVIGATION, FEATURES, CHANGELOG, Parity rows (release waits for the owner's OK to push main)

Inspirations: `screens/02-transaction/`. Entry screens with lines share: item grid on top, entry fields,
**REFRESH, REMOVE DETAIL, SAVE, CLOSE**. Edit/delete screens share: Ref. Invoice Number box, white grid,
entry row, **Edit, Update, Delete Item, Delete All, Cancel, Exit**. Ours must **give stock back** when a
line is edited or deleted (theirs does not).

| Item | Their screen | Build |
|---|---|---|
| Edit/Delete Cust. Sales Entry | Edit Delete Sales Entry (`edcntry1.scx`) | find by INV REF NO; edit qty / price / line, delete line or invoice, stock and AR follow, writes price/stock history |
| Purchase Entry | Product Delivery Entry (`dlvntry.scx`): like the billing window with red Cost Price / Retail Price; Date, INV TYPE, INV REF NO, P.O. Number, Due Date, TERMS (Days), SUPPLIER, ADDRESS, TOTAL DUE / TOTAL FR | replaces our purchase expense: adds stock, sets cost (and price if changed, into 1.2 history), opens a payable with due date |
| Edit/Delete Purchase | `edcntry3.scx` | like Edit Delete Sales Entry |
| Payment ▸ Customer / Supplier | `cpymnt01.scx`, `spaymnt2.scx`: list left, unpaid invoices right (Select all), **red band** title, Date of Payment, Mode of Payment, Bank, Check Number, Check Date, OR Number, Payment ID, TOTAL AMOUNT | payments table; check date in the future = PDC; O.R. no. unique; supplier checks take the bank's next check no. |
| Edit/Delete Payment ▸ Customer / Supplier | `edpymnt1.scx`, `edpymnts.scx` | edit / delete a payment, balances follow |
| Payment Adjustment ▸ Customer / Supplier ▸ Adjustment + / - / Edit/Delete | `adjpyc1/2`, `adjpys1/2`, `edaplc1`, `edapls1` | adjustments as their own ledger entries |
| Stock Transfer - Delivery Item In | Display / Deliveries Entry - For Retail (`stktrns1.scx`), INV TYPE DELIVER | transfer in: stock plus |
| Stock Transfer - Item Out | Stock Transfer Qty-out (`stktrns0.scx`), INV TYPE STK TRA | transfer out: stock minus |
| Edit /Delete Stock Transfer | `edstrns1.scx` | |
| Sales Return / Edit Delete | `sreturn.scx`, `edsrtrn1.scx` | stock plus, credit on the customer's ledger |
| Purchase Return / Edit Delete | `prreturn.scx`, `edprtrn1.scx` | stock minus, credit on the payable |
| Expense Entry | **Voucher** (`cshvoucher1.scx`): Transaction Date, Ref. no, Expense for, Received by, Amount, M O P, Check no, Check Date, Particulars; New / Cancel / Save / Exit | replaces our expense form (keep our data); daily summary feeds Print Daily Expense |

Menus: Payment, Edit/Delete Payment and Payment Adjustment become real submenus (▸) as in theirs.

## Phase 5: Monitoring menu

Inspirations: `screens/03-monitoring/`. Views: dates on top, Display / Display by Description, a grid,
blue total boxes, PRINT and Exit; ours adds CSV and a click on a row for its slip.

**Checklist**
- [x] Stock Movement (done in 1.1)
- [x] AR Ledger - Customer (`s1.scx`: customer list left, Display Ledger, CREDIT LIMIT, Total PDC)
- [x] AR Ledger - Supplier (`slgr1.scx`)
- [x] View Customer Sales Entry
- [x] View Sales Per Item (`vhsale7.scx`; today our Reports)
- [x] View Supplier Purchase Entry (`vhsale1.scx`)
- [x] View Stock Delivery / Stock Transfer (`vstktrns.scx`)
- [x] View Paid and Unpaid (`vspdunpd.scx`: PAID / UNPAID tabs, Credit total)
- [x] View Paid and Unpaid - Supplier (`vppdunpd.scx`)
- [x] View History Customer Purchases (`hcpntry`)
- [x] View History Supplier Purchases (`hspntry`: FROM / TO in red, Display Purchase Entry, Display Purchase Item Entry)
- [x] View Sales Return (`vsreturn`)
- [x] View Purchase Return (`vpreturn`)
- [ ] View Customer Sales-Agent (`vhsale002`: SALES AGENT, ENCODER): waits for sales agents (Phase 8)
- [x] View Expense by Description (`expdsc`)
- [x] View Supplier's DueDate (`vsdue1`)
- [x] Menus, NAVIGATION, FEATURES, CHANGELOG, Parity rows (release waits for the owner's OK to push main)

## Phase 6: Report menu

Inspirations: `screens/04-report/`. Print layouts are their `.frx` files (read with the tools).

**Checklist**
- [x] Collected Cheque (yellow grid: Date Issue / Check Date / Due Date filters, customer, check, bank, O.R. no., remarks)
- [x] Statement of Account - Customer (`cstoac01`)
- [x] Print Inventory by Location (`pdfinv1`: location, Display, Reset, Print Short / Print Long)
- [x] Print Inv. Master List (`pmlist1`)
- [x] Print Daily Expense (`sumxpns1`: Date From / To, Total Expense)
- [x] Print layouts from their `.frx` files, plain paper on their printers (shared PrintList: Summary of Daily Expense, Collected Cheque, Inventory by Location / Master List on short or long bond, Statement of Account)
- [x] Menus, NAVIGATION, FEATURES, CHANGELOG, Parity rows (release waits for the owner's OK to push main)

## Phase 7: Utility menu and the main window

Inspirations: `screens/05-utility/`, `screens/00-main/`.

**Checklist**
- [x] New Item
- [x] Post Customer Balance (`pcbal`)
- [x] Post Supplier Balance (`psbal`)
- [ ] Forward Balance - Customer (`fbal1`): waits for the owner (Questions 11)
- [ ] Forward Balance - Supplier (`fsbal1`): waits for the owner (Questions 11)
- [x] Post Beg. Inventory (`pdinv1`: by location, Post)
- [x] Update Pricelist (Setup Price List `splist4`: Stante, Freight, Base / Retail Price, 30 / 60 Days, Post; writes 1.2 history)
- [x] Maintenance (opens Settings; theirs is developer buttons)
- [x] View Deleted Items (`vditem`)
- [x] View Deleted Item-individual (`vdldgr1`)
- [x] Exit (F12)
- [x] Check Issue list on Home (after Phase 4 checks), or their panel if the owner wants it
- [x] Menus, NAVIGATION, FEATURES, CHANGELOG, Parity rows (Forward Balance waits for the owner: Questions 11; release waits for the owner's OK to push main)

Main window: theirs keeps a **Check Issue** panel behind every screen (Check Issue / Display all Check
Issue, grid Date Issue / Customer / Inv no. / Check Amt / Check no. / Check Date / Bank Name / O.R. no.,
blue total). Ours keeps Home; add the Check Issue list to Home once checks exist (Phase 4), and ask the
owner if they want their panel instead.

## Phase 8: the owner's later features

**Checklist**
- [x] 8.1 Log on and levels
  - [x] Users and levels (admin, cashier, encoder); Employee / Username Entry screens
  - [x] Log on window; each level's menu; every command checks the level
  - [x] **Encode by** filled automatically with the logged-on user (owner, 2026-12-06): not typed, not
        changeable, in Customer Sales Entry and every entry screen; the admin sees it in the activity log
  - [x] Override and discount need the supervisor level (a cashier's: an encoder or the admin types their log on at SAVE)
  - [x] Activity log table + admin view (who, when, what)
- [x] 8.2 Cashier tablet
  - [x] Design: the store PC serves tablets on the shop Wi-Fi (below); the owner can still change it (Question 15)
  - [x] Tablet sell screen, stock deducted at once; Utility → Connected Devices lists the tablets
  - [x] Connected Devices: how to connect, and every device that has logged on (user, 2026-12-15)
  - [ ] Try it on a real Android tablet, a phone and the store's Windows PC
- [ ] 8.5 What each level sees, on the PC and the tablet (owner interview, 2026-12-18)
  - [x] Tablet, every level: Stock Movement and Stock on Hand (how many of each item are left)
  - [x] Tablet: Sell first (the cashier's main page); every item shows UM, Stock on Hand (low / out / NaN warning),
        Unit Price and Retail; **Stock** tab: count and edit Stock on Hand (cashiers too); **Receive** tab: a delivery
        from a supplier (cashiers too, + Add supplier) (owner, 2026-12-18)
  - [x] Admin only, on the PC and the tablet: profit, daily sales, adding a new employee (profit columns and totals,
        Insights, Home's sales tiles, Sales Summary and Charts; the tablet shows neither). Encoders: everything else
  - [x] Home: a "Tablets can connect" switch, on by default (today it is off until the admin turns it on
        in Utility → Connected Devices)
- [ ] 8.3 Payroll (after asking what they compute today; admin only)
- [ ] 8.4 Sales agents and commission; several PCs; printers
  - [x] SALES AGENT on each sale (Edit Delete Sales Entry) and Monitoring → View Customer Sales-Agent
  - [ ] Commission (their program has none: rate and rules from the owner, Question 16)
  - [ ] Several PCs (one store PC serves the others like the tablets, or each PC its own copy: Question 16)
  - [ ] Printers (which printer prints what: Question 7)

- **8.1 Log on, levels and activity log.** Users with a level: **admin**, **cashier**, **encoder**
  (tagalista); each level sees only its menu items and actions (like their level 3 / 5 menus), enforced in
  the backend commands, not only hidden in the menu. Log on window like theirs (`00-main/log-on`).
  **Encoded by** becomes the logged-on user. An **activity log** (who, when, what: sale saved, line deleted,
  price changed, override, stock adjusted) with its own view for the admin.
- **8.2 Cashier tablet with automatic stock deduction.** A tablet at the counter rings up sales (our
  parked Sell screen is the start) and stock goes down at once. Needs several devices on one store's data
  (one main PC serving the others on the shop network): design and decide before building.
  **Built (2026-12-08):** the store PC keeps the one database. The admin turns tablets on in
  **Utility → Connected Devices** (off by default; port 8787); the PC then serves a tablet page and a small API on
  the shop network only (private / link-local addresses; a Host that names a web site is refused). A tablet opens
  the address shown there (`http://<PC address>:8787`) in its browser, logs on with a staff's Username and
  Password, and gets a random key in an HttpOnly, SameSite=Strict cookie (kept in memory: a restart of the
  program logs every tablet off; idle 12 h = log on again; at most 20 devices; 5 wrong passwords from one address
  = wait a minute). Every call checks the staff's level like the PC does, and the sale goes through the same
  checkout (prices from the database, stock down at once, Encode by = the tablet's staff, activity log). The
  tablet sells CASH or CHARGE at the Cash Price with INV REF NO, CUSTOMER and TERMS; no override, discount or
  price levels yet (those stay on the PC). Connected Devices shows each device (name from its browser, address,
  staff, connected at, last seen, Online / Away) with **Disconnect**; the top bar shows **Tablets: N**.
  Plain HTTP on the shop Wi-Fi: it needs a Wi-Fi password (WPA2); HTTPS is a later question.
- **8.3 Payroll.** Employees, rates, days, deductions, payslips. Personal data: admin level only, never in
  logs or exports sent outside. Plan it with the owner first (what they compute today).
- **8.4** Sales agents and commission; several PCs; printers.

## Go-live checklist (per store PC)

- [ ] Windows 10 / 11 PC (or the test laptop), install from the README link, it updates itself.
- [ ] Settings: store name, address, TIN; Import from old system (products, categories, customers,
   suppliers, balances), Stock on Hand check done.
- [ ] One week side by side with the old program; compare daily totals in View Customer Sales Entry.
- [ ] Owner says go; the old program stays read-only for looking things up.

## Phase 9: insights from their data (after go-live)

Owner's idea (2026-12-06): use their years of data, with statistics or machine learning, to set the best **Warn when
stock is at or below** and find other insights. Placed after go-live on purpose: it needs (1) the full history cleaned,
with dates corrected (Phase 2), (2) deliveries loaded, to know how long each supplier takes to deliver, and (3) a few
months of real use in the new app, to check the predictions against what really happened. Until then the reorder level
is the simple rule from Phase 2 (two weeks of a year's average sales).

Start with a discussion sub-phase (9.0): which data we have, which questions are worth answering, and how we'll know a
suggestion was right. Then build only what the owner picks.

**Checklist**
- [ ] 9.0 Discuss with the owner: the questions worth answering, the data each needs, how to check it worked
- [ ] 9.1 Smart reorder level per item: sales speed and its ups and downs (season, rainy months, holidays), supplier
      delivery time, a safety margin; shown as a suggestion next to the current level, staff accept or change it
- [ ] 9.2 Other insights the owner picks in 9.0 (e.g. slow movers tying up money, items often bought together, price
      changes that hurt sales, best and worst months per category)
- [ ] Runs on the store PC, offline, from its own data; explains each suggestion in plain words; never changes a price
      or a level without staff accepting it

## Modern look (`/modernize-ui`, the user, 2026-12-15)

Simple to find your way in (the user, 2026-12-15): everything the old program could do, with its words, in a layout where the
next step is obvious. Models: Employee (a form), Product Entry (a long list). One line at a time:

- [x] Setup → Employee
- [x] Setup → Customer, Supplier
- [x] Setup → Bank Name (Supplier, Customer), Setup Location, Expense Description
- [x] Setup → Invoice Control
- [x] Setup → Product Entry
- [ ] Transaction → Customer Sales Entry (stays dense)
- [x] Transaction → Edit/Delete Cust. Sales Entry
- [x] Transaction → Purchase Entry
- [x] Transaction → Edit/Delete Purchase
- [x] Transaction → Payment Adjustment + / -
- [x] Transaction → Payment (Customer & Supplier; 2026-12-17)
- [x] Transaction → Edit/Delete Payment, Edit/Delete Adjustment (2026-12-17)
- [x] Transaction → Stock Transfer (In, Out, Edit/Delete; 2026-12-17)
- [x] Transaction → Sales Return, Purchase Return (and their Edit/Delete; 2026-12-17)
- [x] Transaction → Expense Entry
- [x] Monitoring → View Customer Sales Entry, Sales-Agent (2026-12-17); Stock Movement pending
- [x] Monitoring → AR Ledgers, View Sales Per Item + Insights, and all Monitoring/Report/Utility views (`ViewScreen`; 2026-12-17)
- [x] Report → Statement of Account, inventory lists, Print Daily Expense, Collected Cheque (2026-12-17)
- [x] Utility → Activity Log (2026-12-17; ours, not in the old program)
- [x] Utility → Post Balance, Post Beg. Inventory, Update Pricelist (2026-12-17); deleted items, Connected Devices pending
- [ ] Home → Check Issue panel

## Parity: where ours differs from theirs (keep up to date)

| Their screen | Ours | Difference |
|---|---|---|
| Log on (`pass3`), Username Entry (`pass1`, Setup → Employee), their three menus | copy (8.1) | Modern look; their Log on window (BIG A, Lumber & Hardware, User Validation, Username, Password, OK, Exit); the first start asks for the administrator in the same window. Passwords are stored as Argon2 hashes (theirs: as text). Username Entry adds **Level** (theirs sets `slvl` somewhere we can't read) and a staff list under the boxes; its boxes are always open and no button is greyed out (theirs: locked until New or Edit; the user, 2026-12-15). Modern look: boxes left, retrieve and list right, Level as three buttons, capital labels in normal letters. Levels: Admin = their full menu + Employee, Activity Log, Maintenance, the Utility posts; Encoder = their second menu (edits, deletes, returns, banks, expense lists, items and prices); Cashier = their short menu (no edits, deletes, returns, banks, expense lists, some views). Every action is also checked in the program itself, not only hidden in the menu (Questions 14). Ours adds **Log off** (top bar) and the **Activity Log** (Utility, admin) |
| Utility → Exit (F12) | copy (Phase 7) | Asks "Exit the program?" first (theirs closes at once), with a warning when Customer Sales Entry has items not saved; F12 works anywhere. It is last in Utility, after our Import from Old System and About and Updates |
| View Delete item (View Deleted Items), Stock Movement-Deleted Items (View Deleted Item-individual) | copy (Phase 7), on the View screen / Stock Movement | Modern look; their two tabs, Trandate From / to, the totals and PRINT. Ours deletes a sale line for real (theirs marks it DELETED), so View Deleted Sales Entry is built from the stock line every deletion writes: the date is when it was deleted (theirs: the sale's date) and there is no Cash / Credit / Profit (the invoice is gone); their Edit / Update / Delete / Cancel boxes on deleted lines stay out. View Deleted Items has no dates. Stock Movement-Deleted Items is our Stock Movement listing only hidden items; its ledger shows every movement of the item |
| Setup Price List (Update Pricelist) | copy (Phase 7), the plan's part | Modern look; their Description and Stante boxes, Display, Reset, date, the colored price columns (Base Price, Retail Price, 30 Days, 60 Days; ours adds W S Price), the list to post, Cancel / Remove / POST / Exit. Ours changes the items' own prices (theirs keeps a separate price list table, MPL01, and numbers each posted list); every change goes into Price history (1.2) so old sales keep their old prices; prices are typed VAT-included. Not built yet, waiting for the owner: Freight (we don't keep it), their Compute % / Discount for … / Accept / Apply Discount panel (percent prices: Dealer 1–3, Promo 1–3) and the printed numbered price list (`mstrpl01.frx`) |
| Post inventory by location (Post Beg. Inventory) | copy (Phase 7) | Modern look; their Stante Location, Display, Reset, date, items grid, the box to type into, the list to post, Cancel / Remove / Post / Exit and "Post Beg. Inventory?" / "POSTING SUCCESSFUL". The box is labelled Counted; no Select all (it would post every item unchanged) and no Print (Report → Print Inventory by Location prints); adding an item again replaces its line; Post is one transaction (all or none) and each count is logged in Stock Movement with the date in the note (their BPROD kept the date); a whole-unit item refuses a fraction, like Products; Exit asks when lines aren't posted |
| Post Customer / Supplier Beginning Balance | copy (Phase 7) | Modern look; "+ Add customer / supplier" beside Find; their Date, the list (Customer \| Code \| Cust. Balance), the list to post, Remove / Cancel / Post Beg. Balance / Exit. Ours adds a find box and pages of 100; no Start (ready at once) and no Select All (it would post every balance unchanged); click a name, type the balance, Add; adding a name again replaces its line; Post asks first and posts every line in one transaction; Exit asks when lines aren't posted. A new customer / supplier still starts at 0 on the day it is saved, like their Save |
| Statement of Account - Customer | copy (Phase 6) | Modern look; their customer list (with a find box), Company, From / to, the two tabs, Select all / Add, the statement grid, Cancel / Remove / Compute / Print / Exit and "Print This Statement?". The statement is worked out in SQL from the invoices picked (theirs copies them into stoact1), so it is always up to date, and Compute only works it out again; From starts on the oldest unpaid invoice (theirs on today); Payment counts returns, like Payment and AR Ledger. Their Unpaid tab's Description column and the history's Remark aren't kept by us; their **Update Balance** (types a balance over the invoice's) is left out on purpose: balances come from payments, returns and adjustments (use Adjustment). One Print (theirs has two buttons for the same layout). The notes say checks are payable to the store's name (theirs still names an old store) |
| Print Inventory by location, Print Inventory Master list | copy (Phase 6), one screen | Modern look; their Stante Location, Display, Reset, date, the items grid, Select all / Add, the list to print, Cancel / Remove / Print Short / Print Long / Exit and "Print this Stante?". The items grid pages (more while scrolling); Select all shows one line ("All N items of …") instead of copying every item; Add refuses an item already on the list; Qty is blank when not counted; the master list's hidden-item filter (their rem01) isn't known, so it lists every active item; their Post (Beg. Inventory) stays in Products → Post Beg. Inventory. Prints on plain short / long bond through the system print dialog |
| Expense Header (Print Daily Expense), Collected Cheque | copy (Phase 6), on the View screen | Modern look (Collected Cheque isn't yellow); their dates, Display buttons, tabs and blue total; newest first, more while scrolling, totals of the whole range from SQL. Expense Header: Edit asks only the Cash Return (their Expense Details' Amount Received is the voucher's Amount; change the rest by deleting and entering the voucher again), Delete asks first; Print = their Summary of Daily Expense (`pxpns1.frx`) on plain paper; their Lock by Administrator, DCR Exp no. and Validated wait for log on (Phase 8). Collected Cheque: Name of Customer picks one customer; Remarks are the payment's (not shown: ours has none per check yet); a click shows the sale's slip. Both add Download CSV |
| View Supplier Delivery Entry, View Sales Per Item, View Stock Delivery / Transfer Entry, View Sales Return, View Purchase Return, View Expense Description, View Supplier Due Date, View Paid unpaid Invoice (+ Supplier), History of Customer / Suppliers Purchases Summary | copy (Phase 5), one shared screen | Modern look; their Trandate From / To, Display buttons, Select… boxes, tabs (UNPAID / PAID, Due Date / Date Issue, Display Purchase Entry / Display Purchase item Entry) and blue totals; columns from their SELECTs in our words; newest first and more while scrolling (theirs: one order, all at once), totals of the whole range from SQL; typed dates show at once; ours adds Download CSV and a click on a sale's line shows its slip. Their Edit / Update / Delete boxes on these views stay out (Edit Delete screens do that). History's Display Ledger: use Monitoring → AR Ledger. Paid / Unpaid counts returns as paid, like Payment |
| Customer AR Ledger, Supplier - AR Ledger | copy (Phase 5) | Modern look; same list left (Customer, Code, find box), Display Ledger, name label, CREDIT LIMIT and Total PDC; the ledger's columns are ours from their data (Date, Inv. No., Description, Debit, Credit, Avail Bal., M O P, Bank, Check No., Check Date, OR No.) because their grid's headings are set while running; newest first with more while scrolling (theirs: oldest first, all at once); double-click or Enter also displays; returns and adjustments show as their own lines |
| Main window (Check Issue panel) | Home + the same menus; their Check Issue panel on Home (Phase 7) | Home is ours. The panel copies theirs: Check Issue / Display all Check Issue, the grid (Date Issue, Inv no., Check Amt, Check no., Check Date, Bank Name, O.R. no.; their "Customer" heading says Supplier, because these are the checks the store gave suppliers), the blue total. Check Issue = Check Date from today to 30 days ahead (theirs sets its range in code we can't read: Questions 13); Display all = the last ten years and a year ahead; 200 at a time with Show more |
| (none: their program has no help) | Guide (top bar) | Ours, asked for 2026-12-05: the staff guide (`docs/guide/`) with pictures, built into the app; a button next to Settings, the menus are unchanged |
| Customer Query & Billing Window | Customer Sales Entry (copy) | Modern look; Qty box: Terms prices set in place, Other terms by days or due date, a terms price turns the invoice to CHARGE (the user, 2026-12-16); one transaction; confirm before CLOSE or leaving through a menu loses lines; customers added on SAVE (owner); warning when Date is not today. Stock Movement link opens it on top. Added (owner): Disc column at the end of Customer Query Details; Qty, Uprc and Disc are typed right in the grid (a new price without a reason, or below cost, opens Change price for the reason / the tick); Override in the Qty box: typing in Price picks it; a cashier's override or discount needs an encoder or the admin to type their log on at SAVE (theirs: supervisor log on for Adjust Retail Price); with log on (8.1) the supervisor is any encoder or the admin. Override can be marked "New Retail Price of this item" (Product Entry changes on SAVE; theirs changes prices only in Stock Maintenance / Update Pricelist); Price history button at the top right of the Qty box and a Disc box under Price (theirs has neither). A pencil on the list's Unit / Retail / Credit Price changes it after "Save price" (theirs changes prices only in Stock Maintenance). Quantities show without .00 (2, 0.5) and money with ₱ (theirs: 2.00, no sign). Encode by shows the logged-on staff (8.1), filled in by the program, never typed. Added (owner): **Disc** under TOTAL DUE for a discount on the whole invoice (₱ or %, Subtotal shown beside it, tick when below cost); their screen has none. Added (owner, 2026-12-07): a **MODE OF PAYMENT** / **REF NO.** row under Encode by (theirs asks how it was paid only in Payment Entry); View Customer Sales Entry gets the two columns at the end. Added (owner, 2026-12-18, like their delivery receipt QTY / UNIT): a **Unit** column after Qty in Customer Query Details, the unit beside the Qty box, and Qty starts at 1. Coming: Invoice Control, Freight, log on |
| Stock Maintenance | Product Entry | Simplified (`/modernize-ui`, the user, 2026-12-15): Find and the list on the left, the picked item with its prices and buttons on the right; Credit, Price A and Price B are in that panel, not columns. Add New / Edit open our item window (lumber price, VAT, stock count, reorder boxes theirs lacks), which has Save and Cancel, so the row has no Cancel / Save / Update; Delete hides; Category filter, Show hidden, Stock on Hand column at the end, Add stock. Added (owner): Price history button per item (graph over the whole history, changes, sold at) and the "Same item?" hint; "who" stays empty until log on (8.1). Stock Code, Description, Um and Unit Price can't be left empty (the user, 2026-12-15). Delete forever on a hidden item never used, the admin only (the user, 2026-12-15) |
| View Customer Sales Entry | copy | Modern look; no Display button: a typed Trandate shows at once and greys Daily / Monthly / Yearly; Display by Description is an on / off sort; newest day first (theirs oldest first); Download CSV; click a row for its slip; Daily / Monthly / Yearly; newest 200 lines first, more while scrolling; Total Cost = Cash + Credit − Profit (matches theirs) |
| Stock Movement | copy (1.1) | Modern look; never overwrites stock when viewed, shows the difference instead; Show (All / year / month / week / today / Custom From-To); Stock on Hand column and beside the name; newest line on top on screen, print and CSV (Beg. Bal at the bottom); Table / Graph of Avail Bal.; Price history of the item, who changed the stock, and names under the graph (the user, 2026-12-16); Type column; Download CSV; newest 1,000 lines on screen (older ones in Beg. Bal); opens on top of Customer Sales Entry from its link; Agent stays empty until sales agents (8.4) |
| Supplier's Entry | copy (Phase 3) | Modern look (`/modernize-ui`); Cust. no. is called **Code** and can be typed and changed, never the same one twice (the user, 2026-12-15; theirs: given, locked); boxes on top in two rows, always open (theirs: locked until Add New / Edit), empty after Save of a new one; Enter in a box saves (asks first); a **Find** box over the grid and 50 rows a page; Delete hides (old purchases keep the name), and adding a hidden name again brings it back; the same name twice is refused |
| Customer's Entry | copy (Phase 3) | As Supplier's Entry; Avail. Balance = what the customer owes now (opening balance + CHARGE invoices − payments), PDC = their checks dated later than today; Credit Limit can't be below zero. Their hidden Location / Address Grp boxes are left out (hidden in theirs too) |
| Bank Name Entry / Customer Bank Name Entry | copy (Phase 3) | Simplified (`/modernize-ui`, 2026-12-15): one list; **Add New** = their Start, the pencil on a row = their Edit → Update, with Save / Cancel / Delete in a small window (the user, 2026-12-15: a pop-up, the list must not move); a line under Starting Bank Account No. says it is the next check's number; Find box; Delete hides (cheques that name the bank keep it) and saving the name again brings it back |
| Setup Location | copy (Phase 3) | Simplified (`/modernize-ui`, the user, 2026-12-15): three lists, each with Add New and a pencil on the row pointed at, as Bank Name Entry; Exit at the top right. Theirs fails to open (database error); ours works. Renaming a Stante or a Category moves its items to the new name; a Category with items can't be deleted; Lumber keeps its name (board-foot price). Unit Measurement: view only (our Um list is fixed in the app) |
| Expense Header | copy (Phase 3) | Modern look (`/modernize-ui`), as Bank Name Entry; Find box; Remove hides, like theirs (`actv` N) |
| Invoice Control | copy (Phase 3) | Modern look; no Start: the boxes are open right away, Go is beside them and Remove shows on the booklet picked (the user, 2026-12-15); saved booklets listed below (theirs shows only the ones being added); a booklet that clashes with a saved one is refused. Customer Sales Entry: the save dialog names the booklet and warns (doesn't refuse) when a numeric INV REF NO is in no booklet; most of their invoice numbers predate their booklets, so theirs can't have refused (owner to confirm) |
| Product Delivery Entry | Purchase Entry (copy, Phase 4) | Modern look; Inv Type starts with CASH, and says what CASH and CHARGE mean (the user, 2026-12-16); "+ Add new item" and "+ Add supplier" right there (the user, 2026-12-15; also + Add new item in Customer Sales Entry, in place of their empty list box, and in Stock Transfer); the Qty box (Qty, Price, Selling Price, Freight, Total) sets the Retail Price for every line; beside it Select Selling Price (Same Retail Price / New price), what the store earns, how much the cost changed, and Price history (the user, 2026-12-16); their item list on top and form below are now side by side: find left, delivery right, Save and the totals always in view; click a line to change it or Remove Detail (theirs: pick the line, then REMOVE DETAIL); Refresh shows once there is something to clear; Location hides on windows under 1400 wide and Code under 1100 (both are in the Qty box), so **Adjust Retail Price** (theirs: a supervisor log on, then a box) isn't a separate button yet (comes with log on, 8.1); SUPPLIER must be one of Setup → Supplier (typed with suggestions); INV REF NO checked as soon as it is typed ("Already Exist"); every price change goes into price history; one transaction. Our earlier "Stock purchase" expenses stay as they were |
| Utang (Charge) | ours (the user, 2026-12-16) | Not in the old program: all CHARGE invoices in one list, Mark as paid on the row, Utang to collect on Home; Payment Entry - Customer stays |
| Payment Entry - Customer / Supplier | copy (Phase 4) | Modern look (2026-12-17): Find + list on the left, unpaid invoices + invoices to pay + payment details top to bottom on the right (replaces the red band); Mode of Payment defaults to Cash (Cash / Check toggle); Payment ID and TOTAL AMOUNT shown as text; Payment split computes live as you add invoices or type TOTAL PAYMENT (no Compute button needed); menu hints distinguish Payment from Utang (Charge); "+ Add new bank…" in Bank (the user, 2026-12-15), here and in Edit / Delete Payment; the list on the left also shows each one's Balance; Due column in the invoices (red when past due); TOTAL PAYMENT starts at the TOTAL AMOUNT; OR Number required for customers and never used twice; Mode of Payment Cash / Check only, like theirs (GCash etc. if the owner wants); a check dated later than the payment is marked PDC. Submenus open under their item in the dropdown (theirs fly out to the side) |
| Purchase Return, Edit Delete Purchase Return | copy (Phase 4) | Same screens as Sales Return (one shared screen): the delivery's items with Qty delivered and Returned; Price starts at its cost; never more than delivered less returned, and a counted item never goes below 0; the amount comes off what the store owes on that delivery; a returned item can't be cut or deleted in Edit/Delete Purchase Entry; Edit finds by REF. NO (PRT…) or the delivery's Inv. Ref. No. Their Adjust Price box is left out (the Price box does it); supervisor log on comes with 8.1 |
| Sales Return, Edit Delete Sales Return | copy (Phase 4) | Modern look; the invoice's items show with Qty sold and Returned, and the Qty box offers what is left (never more than sold less returned); Price starts at what one unit was sold for; the return's amount comes off the invoice's balance for CASH and CHARGE alike (on a CASH sale it is the refund); a returned item can't be cut or deleted in Edit/Delete Cust. Sales Entry; Edit finds by REF. NO (SRT…) or the sale's Inv. Ref. No.; Date and Reason have Edit Header / Update Header. Their Change Customer / Change Desc buttons are left out (a return belongs to its invoice). Their supervisor log on comes with 8.1; their old SRTRN headers aren't loaded as returns (the stock lines are) |
| Display / Deliveries Entry - For Retail, Stock Transfer Qty-out, Edit Delete Stock Transfer | copy (Phase 4) | Modern look; INV TYPE is fixed by the menu item (DELIVER / STK TRA); the Qty box refuses taking out more than a counted item has (no minus stock); Supplier is a list you can also type in; no prices on a transfer (their grid's Unit Price / Price columns are left out: a transfer moves stock, not money); Edit finds by Ref no or Inv No, and the header (Date, Inv No, Reason, Supplier) has its own Edit Header / Update Header; an item's Description (Code and Um come with it), Qty In, Qty Out and Note can be changed like theirs (the store, 2026-12-22), but only one of Qty In / Qty Out has a number; Inv. Type and Terms can't be changed (their Update doesn't save them either); their supervisor log on comes with 8.1. Their old stktrns headers are not loaded yet (the stock lines are, in Stock Movement) |
| Adjust Payment + / Less, Edit / Delete Adjust Payment | copy (Phase 4) | Modern look; no Start or Edit: boxes open right away; "+ Add customer / supplier" beside the name (the user, 2026-12-15); the name box lists matches as you type (theirs: a drop-down list), the code shows beside it; each box says what is missing (theirs: "Please Check your Entry"); Edit/Delete's grid adds an Adjust Type column at the end, newest first with Search; the customer / supplier of a saved adjustment stays (delete and add again); their Update question said "Customer Purchase Entry" by mistake, ours says "this Entry". An adjustment changes Avail. Balance, not an invoice, so it isn't in Payment's unpaid list (theirs neither) |
| Edit / Delete Customer / Supplier Payment | copy (Phase 4) | Modern look; no Edit button: click a row and type (the user, 2026-12-15; same in every Edit Delete screen); grid newest first, 50 a page (theirs: everything by date), Search also matches OR and check number; Remarks shows PDC; the customer / supplier and invoice can't be changed (delete the row and pay again: balances stay right); Trandate, Mode, Bank, Check and O.R. No. are shared by every invoice of the same Payment ID (theirs too when it was a check); Amount can't be more than the invoice's balance; Update and Delete ask first; their "Check Number Already Exist" also applies in Payment Entry |
| Edit Delete Purchase Entry | copy (Phase 4) | Modern look; white grid Stock Code, Description, Um, Qty, Unit Price, Freight, Amount; stock follows (Dlvry edited / Dlvry deleted) and taking back stock that was already sold is refused; an edit doesn't change the item's saved Cost / Retail Price; Add Item and Change Desc (theirs) not yet. Modern look (2026-12-16): a list of the saved deliveries on the left (theirs: only the number), found by number, supplier or item; an item opens in a small box with its Stock Code and Um; Balance works, and Remarks says Paid / Unpaid by itself (theirs: PD/UP) Added (the user, 2026-12-17): boxes to select several, Change date and Delete selected |
| Edit Delete Sales Entry | copy (Phase 4) | Modern look; white grid shows Stock Code, Description, Um, Qty, Unit Price (S-Price) and Amount (theirs: Price - Cash, Price - Credit, Freight); stock always follows an edit or delete (theirs doesn't), each with a Stock Movement line (SALES edited / SALES deleted); totals, VAT and the invoice discount's shares are worked out again; Delete Item refuses the only item (Delete All instead); a deleted invoice's slip number is never given again. Not yet: Add Item (its button is off the screen until it works). Modern look (2026-12-16): the saved invoices on the left, found by number, customer or item (theirs: only the number); an item opens in a small box; Balance works, and Remarks says Paid / Unpaid by itself (theirs: PD/UP) Added (the user, 2026-12-17): boxes to select several, Change date and Delete selected |
| Expense Entry (Voucher) | copy (Phase 4) | Modern look; same boxes and Cancel / Save / Exit; the boxes are open right away (no New) and the check boxes show only for Check; "+ Add new expense…" in Expense for (the user, 2026-12-15); saved as an expense, so the Expense lists and reports read it; Expense for from Setup ▸ Expense Description; Ref. no required and never used twice (theirs: "Already Exist"); Received by picks from names on earlier vouchers (their Employee list and "Save new Employee's Name?" come with 8.1); their second check box is labelled Bank (their `bnk`); the amount in words and the printed voucher come with Print (Phase 6); Cancel asks before clearing typed boxes. Our old expense form (stock purchase with items) is parked: Purchase Entry does that now |
| View Customer Sales-Agent; SALES AGENT in Edit Delete Sales Entry | copy (8.4) | Same grid, totals, PRINT-Summary and Exit as our View Customer Sales Entry (theirs: Trandate, Inv. no, Customer, Description, Unit Cost, S-Price, Cash, Credit, Freight); Sales Agent is set by itself to who is logged on (the user, 2026-12-17; theirs is picked by hand); Edit Delete Sales Entry offers current staff only; the View's SALES AGENT and ENCODER lists hold the staff, then names found only on old sales (theirs: the staff of one level); "(everyone)" shows all lines; Daily / Monthly / Yearly kept, Display by Description and CSV left out (theirs has none). Picking a SALES AGENT in Edit Delete Sales Entry saves it for the whole invoice at once. Customer Sales Entry has no agent box (theirs is hidden under the search bar) |
| Connected Devices, cashier tablet | ours (8.2, the owner's request) | Not in their program. Utility → Connected Devices (admin) at the end of the Utility menu; the tablet page is our own touch layout (search, tap to add, CASH / CHARGE, INV REF NO, SAVE with their "Are you sure…" question); no override, discount or price levels on the tablet |
| Edit / delete screens | not yet | Ours gives stock back on edit and delete |

## Questions for the owner

1. Who may use Terms 30 Days (Credit), Terms 60 Days (Price A) and Whole Sale (Price B)? (1.3)
2. Discount: built per line (Disc column) and for the whole invoice (Disc under TOTAL DUE). Is there a limit before a supervisor is needed? (1.3, with log on 8.1)
3. Are stored prices VAT-inclusive; do they issue VAT invoices? (1.3, Phase 6)
4. Negative stock: allow it like today, or refuse the sale? (Phase 4)
5. Stock on Hand: stored number or the recalculated balance where they differ? (Phase 2)
6. Import the sales history, and from which year? (Phase 2)
7. Which printer prints what; paper size of their invoice. (Phase 6)
8. Log on from day one; which staff get which level? (8.1)
9. Their main window panel or our Home? (Phase 7)
10. What payroll do they compute today (daily rate, overtime, deductions)? (8.3)
11. Forward Balance - Customer / - Supplier: when do they use it, and how is a forwarded balance paid? Theirs adds the
    beginning balance as an unpaid invoice line (so Payment can take it). Ours already counts the beginning balance in
    the balance, AR Ledger and Statement, but Payment pays invoices only (a beginning balance is cleared with
    Adjustment). Options: (a) Payment lists the Beg. Bal as a line it can pay; (b) Forward Balance makes a payable
    entry like theirs. Either needs the owner's word before we build it (Phase 7).
12. Print Inv. Master List leaves out items with a mark (`rem01`) we can't read: which items should it leave out? (Phase 6)
13. The main window's **Check Issue** button: which checks should it show? Ours shows checks to suppliers with a Check Date from today to 30 days ahead; Display all Check Issue shows all of them. (Phase 7)
14. Levels: Admin, Encoder, Cashier copy their three menus as far as we can read them. Should a cashier also post
    beginning balances / inventory or update the price list (their short menu seems to keep them; ours keeps them for
    the admin)? Which staff gets which level? (8.1)
15. Tablets (8.2): which device do they want at the counter (Android tablet, iPad, phone)? Should a tablet also
    give discounts or price levels (now: Cash Price only, overrides on the PC)? Is the shop Wi-Fi password-protected?
16. Sales agents (8.4): how is an agent's commission worked out (percent of sales, of profit, per item; paid when
    the customer pays?), and who are the agents now? Several PCs: should other PCs use the store PC's data over the
    shop network (like the tablets) or stay on their own?
