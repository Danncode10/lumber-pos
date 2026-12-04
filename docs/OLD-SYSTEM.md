# The old back-office system

What Big A uses today, worked out from the copied program folder, its print layouts, the program's own
SQL commands and photos of its screens (2026-12-04). This repo is public: this file holds **no client
data and no details of their computers**. The copy, photos and private notes (setup, security) live in
`old-system/` (ignored by git). The plan to replace it is in `docs/PLAN-OLD-SYSTEM.md`.

## What it is

- A **Visual FoxPro 9** Windows program used in the back office. It only runs on the store's own PC,
  so its behavior is learned from its embedded screens and print layouts, its SQL commands, its data and screen photos.
  Staff log in with a nickname and password.
- **The real data is in a Microsoft SQL Server database**, not in files. The copied folder holds the
  program, print layouts, one screen's source and about 1,000 scratch tables the reports write
  (sales between two dates), but **not** the product list, customers or sales: those come from an
  export of the SQL Server tables (plan, Phase 0).
- Sales are first written on **BIR-approved paper invoices** (booklets with an ATP and a printed series),
  and the back office types them in afterwards: "INV REF NO" is the paper invoice number.
- Prices: **"Unit Price" is the cost**. Selling prices are Cash (retail), Credit, and extra price levels.

## Menus and screens (as staff see them)

| Menu | Items |
|---|---|
| **Setup** | Employee · Supplier · Customer · Product Entry · Bank Name - Supplier · Bank Name - Customer · Setup Location (Stante, Category, Unit Measurement) · Invoice Control · Update Description · Expense Description |
| **Transaction** | Customer Sales Entry · Edit/Delete Cust. Sales Entry · Purchase Entry · Edit/Delete Purchase · Payment ▸ · Edit/Delete Payment ▸ · Payment Adjustment ▸ · Stock Transfer - Delivery Item In · Stock Transfer - Item Out · Edit/Delete Stock Transfer · Sales Return · Edit Delete Sales Return · Purchase Return · Edit Delete Purchase Return · Expense Entry |
| **Monitoring** | Stock Movement · AR Ledger - Customer · AR Ledger - Supplier · View Customer Sales Entry · View Sales Per Item · View Supplier Purchase Entry · View Stock Delivery / Stock Transfer · View Paid and Unpaid / View History (customers, suppliers) · View Sales Return · View Purchase Return · View Customer Sales-Agent · View Expense by Description · View Supplier's DueDate |
| **Report** | Collected Cheque · Statement of Account · Print Inventory by Location · Print Inv. Master List · Print Daily Expense |
| **Utility** | New Item · Post Customer Balance · Post Supplier Balance · Forward Balance - Customer · Forward Balance - Supplier · Post Beg. Inventory · Update Pricelist · Maintenance · View Deleted Items · View Deleted Item-individual · Exit (F12) |

The main window lists **Check Issue** (checks the store wrote: date issued, customer/supplier, invoice no.,
amount, check no., check date, bank, O.R. no.) with a running total.

Main screens: **Customer Query & Billing Window** (sales entry: search stock description, grid with
Description · Um · Code · Stock on Hand · Unit Price · Retail Price · Credit Price · Freight · Stante;
then TOTAL DUE, INV TYPE, TERMS, INV REF NO, P.O. Number, CUSTOMER, ADDRESS, Encode by),
**Stock Maintenance** (Category, Description, Um, Unit Price, Cash Price, Credit, Price A, Price B,
Stante Location), **Customer's Entry** (Cust. no., Company, Address, Contact no., Credit Limit; list shows
Avail. Balance, PDC, Credit Limit), **Supplier's Entry**, **Payment Entry - Supplier** (unpaid invoices
with due dates, mode of payment cash/check, bank, check no., OR number), **Bank Name Entry** (bank,
starting check no.), **Expense Header** (expense descriptions), **Setup Location**, **Username Entry**.

About 90 screens in all (`*.scx` names in the program), 43 print layouts (`*.frx`): invoice
(`pdfinv1/2`), statement of account (`stoact1/2`), unpaid / due sales (`punpdsale`, `pduesale`,
`sdueinv`), stock movement (`stkmvmt`), inventory by Stante (`stante`), master price list
(`mstrpl01/02`, `plist001`), daily sales summaries (`cssum01/02`, `nsales*`, `dsales1`), expenses
(`pxpns1/2`), vouchers (`voucher2/3`).

## How it was read (2026-12-04, second pass)

- **REA** (`rea inspect-artifact`, `inspect-pe-imports`, `inspect-pe-resources`, `inspect-byte-entropy`) showed the
  program is a 25 KB Windows launcher with a 5.6 MB FoxPro application appended to it. REA has no FoxPro reader,
  so the appended part was unpacked by its own table of contents: **249 embedded files**: 88 screens (`.scx`),
  33 print layouts (`.frx`), 3 menus, 1 class library, 2 compiled programs.
- Screens and print layouts are FoxPro tables: their controls, labels, grid columns and print fields read directly.
  The build stripped the method source; the compiled method code was **not decompiled**. What each button does
  comes from the text inside it: the SQL commands and messages it sends.
- The program was first written for another lumber store (its name is still on several print layouts): an
  outside developer's product reused for Big A.

## How each workflow works (from the program's own SQL)

Nothing below runs in one database transaction in the old program: a crash halfway leaves half a sale saved.
Ours always saves all or nothing.

**Customer Sales Entry** (Customer Query & Billing Window, `rtl04`): staff type the paper invoice number
(INV REF NO); it must fall inside a registered booklet (**Invoice Control**: booklet start and end numbers) and must
not be used yet. Then INV TYPE (Cash / Walk-in or Charge), TERMS (days), CUSTOMER (active customers), P.O. Number,
Encode by (staff list), Date. Search a stock description → a small window: Qty, **Select Price** (Cash Price,
Price B…E), Total → Accept. **Adjust Retail Price** needs a supervisor login (level 5 override). SAVE asks "Are you
sure all detail are correct and final", then: one invoice row (number, total), one line per item (qty, price,
amount, cost, freight, terms, due date, remarks, agent), **Stock on Hand minus qty** per item, and for the
customer ledger one entry (charge, balance, due date = date + terms days, marked unpaid `UP`).

**Edit/Delete Sales Entry**: locks the invoice while editing; change header (date, invoice no., terms, customer)
or lines (item, qty, price); delete one line (remark `DELETED`, kept) or the whole invoice (removed).
**Editing a quantity or deleting a sale does not put the stock back**; only adding an item while editing changes
stock. Their Stock on Hand drifts because of this (see below).

**Stock Movement** (`ledger1`): for one item, the beginning count (**Post Beg. Inventory**) plus every line in
(deliveries, returns) minus every line out (sales, transfers) since that date, skipping `DELETED` lines, with a
running balance. **Viewing it overwrites the item's Stock on Hand with that balance.** So the truest stock is that
recalculation, not the stored number.

**Purchase Entry** (Product Delivery Entry, `dlvntry1`): supplier, terms, supplier's invoice no., items with qty,
cost and freight, discount and net total. Saving adds the qty to stock **and sets the item's cost (Unit Price),
Cash Price and freight to the ones on this delivery**, and opens a payable for the supplier (due date from terms).

**Payment Entry - Customer** (`cpymnt01`): pick the customer's unpaid invoices, pay by Cash or Check (customer's
bank, check no., check date: a future date is a PDC), O.R. number (must be unique). Each invoice's balance goes
down; fully paid invoices turn `PD`. One payment screen open at a time (a lock). **Payment Entry - Supplier** works
the same way; paying by check takes the next check number of that bank account (**Bank Name - Supplier** keeps it).
**Payment Adjustment +/-**: corrections to a customer's or supplier's balance, kept as their own entries.

**Sales Return**: items back from an invoice → stock plus, a credit on the customer's ledger. **Purchase Return**:
items back to a supplier → stock minus, a credit on the payable. **Stock Transfer - Delivery Item In** (display /
deliveries for retail) adds stock; **Item Out** takes it away; each has its own transfer type.

**Expense Entry** (Voucher): description from their own list, reason, amount, employee name, mode of payment (cash /
check, bank, check no., check date); numbered vouchers; a daily summary with beginning, added and ending cash, locked
by the administrator. Paying a supplier from a voucher also records a supplier payment.

**Setup Price List / Update Pricelist**: per item a base price (cost), up to five discounts, freight, content, and
selling prices **Cash, 30 Days, 60 Days** (and one more), saved as numbered price lists with an effective date and
printed as the master price list. So their price levels follow payment terms: Credit / Price A / Price B are most
likely the 30-day and 60-day prices (to confirm with the owner).

**Beginning balances**: Post Customer / Supplier Balance and Forward Balance open each account with what is owed.
**Customer's Entry**: company, address, contact, credit limit, area (location code). **Users**: user name, name,
password and level; the level picks one of three menus (level 3 has no returns, banks or expense list) and
level 5 is the supervisor who can override prices.

## Known faults of the old program (ours must not copy them)

- Editing or deleting a sale does not return its stock; Stock on Hand is only corrected when someone opens Stock
  Movement for that item. **Import note:** compare stored Stock on Hand with the recalculated balance.
- No transactions: a failure halfway saves half a document.
- Deleting a customer or supplier really deletes it, even with invoices.
- A delivery silently replaces the item's selling price with the delivery's.

## Their words (use these in our app)

| Old term | Meaning | Ours today |
|---|---|---|
| **Stante** (Stante Location) | Shelf / rack where the item sits (FRONT001…, CHB STOCK, DISPLAY…) | Stante Location (`products.location`) |
| **Stock on Hand** | Quantity in stock | Stock |
| **Unit Price** | What the store paid (cost) | Cost |
| **Cash Price** / Retail Price (`list_price_g`) | Selling price for cash | Price |
| **Credit Price**, **Price A**, **Price B** | Other selling price levels. Their Stock Maintenance saves Credit → `price_b`, Price A → `price_c`, Price B → `price_d` (its grid shows `price_c`…`price_e` under those titles; `price_e` is never saved) | Credit, Price A, Price B (`products.credit_cents`…), kept for reference; Sell charges the Cash Price |
| **Um** | Unit: PCS, PC, KGS, GAL, LTR, … | Unit |
| **Category** (3-letter code: TOO, HAR, PAI, CHB, CMT…) | Product group; the code starts the stock code (TOO25661) | Category |
| **Stock Code** | Item code | Item code |
| **INV REF NO** / Inv no. | Paper invoice number (BIR booklet) | Slip no. |
| **INV TYPE** (CASH / CHARGE) and **TERMS** | Cash sale or on credit, and payment terms | none |
| **Customer** / Company, **Cust. no.**, **Credit Limit**, **Avail. Balance** | Credit customers | Customer name only |
| **PDC** | Post-dated check received | none |
| **AR Ledger** | Running balance per customer (and per supplier) | none |
| **Statement of Account** | Printed balance for a customer | none |
| **Payment Entry**, **OR Number**, mode of payment | Paying an invoice, cash or check | none |
| **Check Issue**, **Bank Name** | Checks written, bank accounts with starting check no. | none |
| **Purchase Entry**, **Supplier** | Buying from suppliers, with due dates | Stock purchase (expense) |
| **Stock Transfer - Delivery Item In / Item Out** | Stock in or out without a sale | Add stock |
| **Sales Return**, **Purchase Return** | Goods coming back / going back | none |
| **Expense Entry**, **Expense Description** | Expenses and their own list of types | Expenses (fixed list) |
| **Encode by** / Encoder, **Staff** | Who typed it in | none |
| **Agent**, commission | Sales agent on a sale | none |
| **Freight** (FR) | Delivery charge per item | none |
| **Post Beg. Inventory**, **Forward Balance** | Opening stock / opening balances | none |

## Tables in their SQL Server (from the program's own commands)

Columns as the program writes them; meanings in brackets are inferred and must be checked against the real data.

| Table | What it holds | Columns |
|---|---|---|
| `stock_mstr` | Products | stock_code, stock_desc, stock_categ, stock_um, stock_qty, cost, unit_price, list_price_g, price_b, price_c, price_d, price_e, fr, stante, scat, actv / active, iky, cdate, rem01 |
| `c1` | Customers | cid, cpy (company), camt, cnm (name), ad (address), ctc (contact), cl (credit limit), ptot, lc, actv |
| `s1` | Suppliers | sid, cpy, ad, ctc (and the same balance fields) |
| `sale01` | Sales lines (also deliveries/transfers, by `ityp`) | iref (invoice), cid, cpy, cad, ityp (type), trm (terms), sno, qty, qin, dsc, scd (stock code), um, prc, upin (cost), amt, camt, fr, tdt (date), c, tc, dys, dd, rm (remarks, e.g. DELETED), slid, pct, po, rt |
| `csntry` | Customer ledger entries (charges, payments, balances) | inv, cid, cnm, typ, trm, dr, cr, dt, trntp, due, dy, rmk, bal, iky, dys, bref, lpymt, orno, chkno, chkdt, pid, mop, bnk |
| `chpymnt` | Customer payments (cash / check, PDC) | dt, inv, cr, dr, ddue, bal, rmk, pid, mop, cid, cpy, bnk, chkno, cdt, orno, bcode, ityp, pyid, nte |
| `spntry` | Supplier purchase entries (payables) | dt, inv, sid, cnm, dr, cr, dsc, typ, rmk, due, dy, lpymt, bal, bref, sno, rt |
| `shpymnt` | Supplier payments | dt, inv, cr, ddue, bal, rmk, pid, mop, sid, cpy, bnk, chkno, cdt, orno, bcode, ityp, pyid, nte |
| `hsxpns` / `dxpns` | Expenses / expense descriptions | dscn, dt, ref, dsc, rsn, cr, sc, cpy, cid, mop, chkno, cdt, bnk / dsc, actv |
| `stktrns` | Stock transfers | cid, cpy, sno, dno, iref, ityp, dt |
| `mstref` | Invoice number control | invref, invref1, total, itype, rt |
| `prodloc`, `category`, `um` | Stante list, categories (catdesc, catcode, catcntr), units (um1, udsc) | |
| `bank`, `bank1` | Bank names with starting check no. (bank, bno) | |
| `plist01` | Price list versions | scode, sdesc, um, fr, p_g, uprc, p_b … p_f, plno, pldate |
| `terms`, `invtype`, `staff_mstr`, `cntr`, `lction`, `grp_desc` | Lists: terms, invoice types, staff logins, counters, locations, groups | |
| `ictrno` | Invoice Control: paper invoice booklets | cntrno, bksno (first no.), bkeno (last no.) |
| `bprod` | Post Beg. Inventory: counted stock per item and date | scd, dsc, dt, bqty |
| `bcbal` / `bsbal` | Beginning balance per customer / supplier | cid / sid, cpy, dt, bbal / bsbal |
| `mpl01`, `plno`, `grp_desc` | Price list setup: base price, discounts, Cash / 30 / 60 days prices; list numbers | scd, dsc, um, stante, fr, bpr, p1d0…p1d4, pr1…pr4, grploc, cntent, cdate |
| `pas` | Users of the program and their level (picks the menu) | uname, sname, slvl, no |
| `ename`, `mop`, `ittype` | Employees on vouchers, modes of payment, return / transfer types (SRT, STR, DLR) | |
| `csntryd`, `custmstr` | Deleted customer payments; a copy of each invoice's totals | |

## Data quality to expect

- Descriptions carry prefixes and spacing (`ETD    RECEPTACLE…`, `PAI TIME OUT 1LTR`, `SS OISHI…`).
- Invoice numbers carry suffixes (`17643dr///`, `10814*`), one per line of the same paper invoice.
- Deleted lines stay in the tables with remark `DELETED`.
- Wrong dates (a year 5202 in sales lines) and a PC clock months off.
- Negative stock (sold before the delivery was entered); many items without a selling price.
- Old tables from 2011 next to current ones.
