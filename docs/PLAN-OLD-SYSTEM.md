# Plan: replace the old back-office system

Goal: Big A's back office does its daily work in Lumber POS, **in their own words and in the order
they work today**, but with our look (tokens, components, loading / empty / error / busy states),
fast keyboard entry, and **their real data already loaded**. How the old system works:
`docs/OLD-SYSTEM.md`.

**Replica first (owner, 2026-12-04):** rebuild their screens exactly (names, fields, columns, layout,
buttons, keyboard flow, rules), then add new features only when the owner asks. Rules: `CLAUDE.md` →
"Rebuild their system first". Every intended difference is listed in **Parity** below.

Decisions so far (2026-12-04):
- **Nothing is changed on the store PC.** We only read from it.
- One PC first (the back office); several PCs sharing the data later.
- Their terms win over ours in the UI (Stante, Stock on Hand, Customer Sales Entry, PDC, …).
- The test laptop gets all their products before they try it.
- We don't decompile `server9.exe` or work around its copy protection. Its embedded screens and print
  layouts, the program's SQL commands, the data and the screen photos are the blueprint
  (`docs/OLD-SYSTEM.md` → How each workflow works).

## Phase 0: get the real data (next visit, about 15 minutes, read-only)

The copied folder has no products, customers or sales: they are in **SQL Server** on the store PC.
We export every table to a USB stick with SQL Server's own read-only tools (`osql` to list the
databases, tables and columns; `bcp … out` to write one text file per table), typed into a Command
Prompt and guided step by step with photos. The BIG A program can stay open; reading does not block
it. The exact commands (server, database, login) are in the private notes, `old-system/ANALYSIS.md`.

1. Photo of the installed SQL Server tools (which version, whether `osql` / `bcp` are there).
2. List servers and databases; save the table and column list to the stick.
3. Export **products and categories with a fixed column list** (`bcp "SELECT stock_code, stock_desc, …" queryout
   stock_mstr.txt`, the columns of `domain::legacy::STOCK_COLUMNS`; `category.txt` = catcode, catdesc): exactly
   what **Import from old system** reads.
4. Export every other table as it is, one text file per table (customers, suppliers, ledgers, sales lines,
   beginning inventory), for the next phases and to check our numbers.
5. Clean the stick on the Mac before opening anything, copy to `old-system/raw/sql/`.

Fallback if the tools are missing: Excel on that PC (Data → From Other Sources → From SQL Server),
one table at a time, products, customers and suppliers first.

## Phase 1: "Import from old system" (loads the cleaned data)

**Status (2026-12-04): products and categories built** (`domain/legacy.rs`, `db/legacy.rs`,
Settings → Import from old system, with preview). The dev app is loaded with a **stand-in export** made from
the copied report tables (`old-system/tools/make_provisional_export.py`, same file format): 2,364 products sold
since 2025 with their latest Cash Price and cost; only about 490 have their real code and Um (the rest get
`OLD-` codes and pc), no Stock on Hand. The real export replaces it: Developer tools → Clear all data, then import.
The import also brings Stante, Credit, Price A and Price B (Phase 2); the stand-in has Stante for its ~490
real-code items, from the copied price-list tables. Still to do: customers, suppliers and opening balances (need
the Phase 4/5 tables), and the stock check below.

Built like every feature (`domain` → `db` → `commands` → `api.ts` → UI), so the client's own laptop
can import too, not just my Mac.

- `domain/legacy.rs`: pure cleaning and mapping rules, each with unit tests:
  - trim and collapse spaces; keep their uppercase descriptions as they are;
  - pesos with 2 decimals → **whole centavos (`i64`)**, rounding half away from zero;
  - `unit_price` → cost, `list_price_g` → Cash Price, `price_b`… → the other price levels
    (exact mapping confirmed against the Stock Maintenance photos and the owner);
  - Um mapping (PCS / PC → pc, KGS → kg, GAL → gal, LTR → L, …); unknown units are kept as typed;
  - `actv = 'N'` → hidden product; empty or duplicate codes → reported, not guessed;
  - lines with remark `DELETED`, impossible dates (year 5202) → skipped and listed in the report;
  - negative Stock on Hand → imported as it is and flagged (decide with the owner, see questions).
- `db/legacy.rs`: one transaction. Products with their real stock codes; one `stock_moves` row per
  product with reason `import` (every stock change is recorded); categories, Stante list, customers,
  suppliers, opening balances. Refused if the store already has sales (no mixing of two histories).
- Settings → **Import from old system**: choose the exported folder → preview ("2,914 products,
  1,036 customers, 151 suppliers; 37 skipped: why") → **Import**. Busy state while it runs; the
  report can be saved.
- Dev: the same import loads their data into `pnpm dev` (dev app, its own data folder), so every
  feature is built and tested on real data. Real data never goes into the repo or into tests:
  tests use small made-up rows with the same shapes.
- **Stock on Hand check:** their stored stock drifts (editing or deleting a sale never gives stock back). For each
  item, compare `stock_qty` with Post Beg. Inventory (`bprod`) + lines in − lines out since then (not `DELETED`),
  the same balance their Stock Movement screen computes; show the differences and let the owner choose.
- **Check it matches** (acceptance): for a sample of products the stock, cost and prices equal
  their `stock_mstr`; for a sample of customers the balance equals their AR Ledger and Statement of
  Account totals.

## Phase 2: products the way they use them

**Done (first part):** schema v7 adds `products.location` (Stante) and `credit_cents`, `price_a_cents`,
`price_b_cents`; Products is now **Product Entry** with their columns (Code, Description, Um, Stock on Hand,
Unit Price, Cash Price, Credit, Price A, Price B, Stante) and a form in their order (Category first, code
filled from it). Sell still charges the Cash Price until the owner says when the other prices apply.

Still to do: Setup lists for **Stante**, **Category**, **Unit Measurement** (today Stante is free text with
suggestions); **View Deleted Items**; reports **Print Inv. Master List**, **Print Inventory by Location**;
`products.legacy_code` only if their codes break our item code rules (none so far).

## Phase 3: Customer Sales Entry (back-office encoding)

**Done (first part):** Transaction → Customer Sales Entry opens a copy of their **Customer Query & Billing
Window** (`rtl04.scx`), laid out from its control positions: Search Stock Description + Date on top; the
item grid (Decription, Um, Code, Stock on Hand, Unit Price, Retail Price, Credit Price, Freight, Stante);
**Customer Query Details** (Qty, Sdesc, Uprc, Tamount); on the right Adjust Retail Price, TOTAL DUE,
INV TYPE (CASH / CHARGE), INV REF NO (required, unique), TERMS, P. O. Number, CUSTOMER, ADDRESS,
Encode by; REFRESH, REMOVE DETAIL, SAVE, CLOSE. Picking an item opens their Qty box with **Select
Price**: Retail Price, Terms 30 Days (Credit), Terms 60 Days (Price A); Whole Sale (Price B) is hidden
in theirs too; Override needs a supervisor log on (Soon). Like theirs, stock may go below zero.

Still to do: Edit/Delete Cust. Sales Entry, Stock Movement (the two blue links), Invoice Control
(booklet check of INV REF NO), customers list for CHARGE (Phase 4), staff log on for Encode by and
Override (Phase 6), their TERMS list from the export.

## Phase 4: customers and money owed (AR)

**Customer's Entry** (Cust. no., Company, Address, Contact no., Credit Limit, Avail. Balance, PDC),
**AR Ledger - Customer**, **Payment Entry** (cash / check with bank, check no., check date = PDC when
in the future, OR Number), **Collected Cheque**, **Statement of Account** print, unpaid / due sales.
Credit limit warning on Charge sales.

## Phase 5: suppliers and money we owe (AP)

**Supplier's Entry**, **Purchase Entry** (adds stock, due date), **Payment Entry - Supplier**,
**Check Issue** with **Bank Name** (starting check no. per account), **View Supplier's DueDate**.
Our "Stock purchase" expense folds into Purchase Entry.

## Phase 6: the rest of the daily menu

Stock Transfer (Delivery Item In / Item Out), Sales Return, Purchase Return, Expense Entry with their
own **Expense Description** list, Stock Movement view, daily summaries, Post Beg. Inventory /
Forward Balance (only needed for the import), staff logins (Employee, Username Entry).

## Phase 7: later

Several PCs on one store's data (the owner wants other PCs to connect to the main one), sales agents
and commission, printing on their printers (Brother DCP-J125, Epson L3110, normal paper).

## How their menus map to our app

| Their menu | Our screen |
|---|---|
| Transaction → Customer Sales Entry / Edit-Delete | **Customer Query & Billing Window** (Phase 3) |
| Setup → Product Entry, Utility → New Item / Update Pricelist | **Product Entry** (Phase 2) |
| Setup → Customer, Monitoring → AR Ledger - Customer, Report → Statement of Account | **Customers** (Phase 4) |
| Setup → Supplier, Transaction → Purchase Entry / Payment, Check Issue | **Suppliers** (Phase 5) |
| Monitoring → views and Report menu | **Monitoring** and **Reports** (today's Transactions + Reports) |
| Setup → Stante / Category / Unit / Bank / Expense Description / Employee | **Setup** (inside Settings) |

## Parity: where our copy still differs from theirs

| Their screen | Ours today | Difference (intended unless marked TO DO) |
|---|---|---|
| Main window (Check Issue list + menus) | Home + the same menus | TO DO: Check Issue list (Phase 5). Home is ours |
| Customer Query & Billing Window | Customer Sales Entry (copy) | Modern look; one transaction; confirm before CLOSE loses lines; customers are added automatically on SAVE (owner's request). TO DO: full Customer's Entry screen still TO DO, log on, Override, Invoice Control check, Freight column (no freight data yet), the unknown drop-down beside the search, their TERMS list (ours: 7 / 15 / 30 / 60 DAYS until the export), Encode by list (typed for now), item double-click (theirs opens Stock Maintenance) |
| Stock Maintenance | Product Entry | TO DO: their layout (boxes on top, grid below, Add New / Save / Edit / Update / Delete / Exit / Cancel). Ours is a list with an edit window |
| View Customer Sales Entry | View Customer Sales Entry (copy) | Modern look; plus Download sales CSV and click a row for its slip; first 5,000 lines on screen. TO DO: Freight (no freight data yet), their PRINT-Summary layout (`.frx`) |
| View Supplier Purchase Entry, View Expense by Description | Transactions | TO DO: their own view screens |
| Report menu | Reports | TO DO: their printed layouts (`*.frx`) |

## Questions for the owner (block the matching phase)

1. ~~Meaning of Credit, Price A, Price B~~ Answered by their billing window: Credit = **Terms 30 Days**, Price A = **Terms 60 Days**, Price B = **Whole Sale** (hidden on that screen). Still to ask: who may use which. (Phase 3)
2. Are stored prices VAT-inclusive? Do they issue VAT invoices? (Phase 1: centavos and VAT rules)
3. Negative stock: allow it like today, or refuse the sale? (Phase 1, 3)
4. Who made the program, and can they help with the data if needed? (Phase 0)
5. Which printer prints which document; paper size of their invoice. (Phase 3–4)
6. Do they want staff logins on day one? (Phase 3, 6)
7. Stock on Hand: trust the stored number or their Stock Movement balance where they differ? (Phase 1)
8. Some items sell below cost in their latest sales: old prices to update before go-live? (Phase 1–2)
