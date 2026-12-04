# To do

Replacing Big A's old back-office program. The plan is `docs/PLAN-OLD-SYSTEM.md`, the old system
is described in `docs/OLD-SYSTEM.md`. No client data in this file: the copy and photos live in
`old-system/` (ignored by git).

## Done (2026-12-04)

- [x] Copied the old program folder (FoxPro program, 1,204 files) without changing the PC → `old-system/raw/`
- [x] Found a virus on the store PC, left it out of the copy, cleaned our stick (private note in `old-system/`)
- [x] Analyzed the copy: **the real data is in SQL Server**, not in the folder → `docs/OLD-SYSTEM.md`
- [x] One PC for now; the old Sales2/Sales3 network drives are no longer used
- [x] Read the program with REA + its embedded screens and print layouts: every workflow's SQL → `docs/OLD-SYSTEM.md`
- [x] **Import from old system** (products + categories) in Settings, with preview; dev app loaded with a stand-in export

## 1. Next visit: export the SQL Server data (Phase 0, ~15 minutes, read-only)

- [ ] Photo: Start → All Programs → Microsoft SQL Server
- [ ] Command Prompt, guided with photos: list servers and databases, save the column list, `bcp` products + categories with fixed columns, then every table, to `H:\sql\`
- [ ] Clean the stick on the Mac, copy to `old-system/raw/sql/`, back up `old-system/raw/` to the SSD
- [ ] Ask the owner the questions below

## 2. Questions for the owner

- [ ] Who made the old program? Can they help with the data if needed?
- [ ] Credit Price, Price A, Price B: what each means and who gets it
- [ ] Are prices VAT-inclusive? Do they issue VAT invoices?
- [ ] Should stock be allowed to go below zero (the old system allows it)?
- [ ] Which printer prints what (Brother DCP-J125, Epson L3110), paper size of the invoice
- [ ] Staff logins on day one?
- [ ] Does the back office have internet (needed for auto-updates)?
- [ ] Tell them the security findings and the wrong PC clock (private notes in `old-system/`)
- [ ] Credit / Price A / Price B = 30 Days / 60 Days prices? (their price list layout says Cash, 30 Days, 60 Days)
- [ ] Stock on Hand: stored number or their Stock Movement balance when they differ?
- [ ] Some items sell below cost: update old prices before go-live?
- [x] Sales are written on BIR paper invoices first and typed in later (INV REF NO = invoice no.)

## 3. Build (after the export)

- [ ] Phase 1: import the real export into the dev app (Developer tools → Clear all data → Import); then customers, suppliers, opening balances; Stock on Hand check against their Stock Movement balance
- [ ] Check our numbers match theirs (stock, prices, customer balances, statements)
- [x] Phase 2a: Product Entry in their layout, with Stante Location and Credit / Price A / Price B (import included)
- [ ] Phase 2b: Setup lists (Stante, Category, Unit), View Deleted Items, Print Inv. Master List, Print Inventory by Location
- [ ] Phase 3: Customer Sales Entry (keyboard first, INV REF NO, INV TYPE, TERMS, Encode by)
- [ ] Phase 4: Customers, AR Ledger, Payment Entry, PDC, Statement of Account
- [ ] Phase 5: Suppliers, Purchase Entry, Payment Entry - Supplier, Check Issue, Bank Name
- [ ] Phase 6: Stock Transfer, Sales/Purchase Return, Expense Entry + Expense Description, staff logins
- [ ] Phase 7 (later): several PCs on one store's data

## 4. Test laptop (lent by the owner)

- [ ] Check it runs Windows 10 or 11 (64- or 32-bit)
- [ ] Install Lumber POS, import their data (from my Mac on a clean stick)
- [ ] Hand over for testing

## Housekeeping

- [ ] `feat/product-sort` is not merged into `main` yet: finish and merge it, or fold it into this branch
- [ ] `GEMINI.md` is untracked: keep, ignore or delete
