# Work log: what we built, how it works, and why

One entry per finished feature or fix, **newest first**, written the day it is finished. It is the
record of what was done and the starting point for the staff guide: `/update-guide` reads the entry
named in each `docs/guide/TODO.md` line to understand how the feature works before writing it up.

How this file differs from the others:
- `CHANGELOG.md`: one line per change, for clients ("What's new").
- `docs/FEATURES.md`: what the app does today, screen by screen (kept current, no history).
- `docs/guide/`: step-by-step help for staff, with pictures.
- **This file:** what we did on which day, how it works inside in plain words (with real numbers), the
  rules it follows, why we chose that way, where the code is, and what is still open.

This repo is public: sample numbers only, no real customers, items, prices or store details.

## How to write an entry

```
## <YYYY-MM-DD> · <feature, in the old system's words> (<PLAN item, e.g. 1.3>)

**What staff see:** where it is (menu → screen → button) and what changes on screen.
**How it works:** plain words, with a worked example in pesos.
**Rules and checks:** what is refused or asked first, and the exact messages.
**Why this way:** the choice made and the other way we didn't take.
**Where in the code:** domain → db → commands → screen files; migration number if any.
**Tests:** what the tests prove.
**Commits:** short ids and subjects (branch).
**Guide:** the line added to docs/guide/TODO.md, or "nothing staff see".
**Open:** questions for the owner, things left for later.
```

---

## 2026-12-05 · Discount on the whole invoice (1.3, last open item of Phase 1)

**What staff see:** in **Transaction → Customer Sales Entry**, under the blue TOTAL DUE there is now
**Disc 0.00**. Click it (only after adding an item) and the **Discount on the invoice** box opens: type
pesos or a percent, the box shows the new TOTAL DUE, **Accept**. TOTAL DUE drops, and beside Disc it shows
"Subtotal 1,000.00 ·" so the encoder sees the amount before the discount. The **Billing** confirm on SAVE
says "Subtotal … less Disc …". The slip shows Subtotal, Discount and TOTAL (it already could). **No
discount** in the box removes it. After SAVE the next invoice starts with no discount.

**How it works:**
- Order of the math: each line's own Uprc / Disc first (1.3, built 2026-12-04), then the invoice
  discount comes off the sum of the lines. VAT is split from the discounted total.
- Example: 1 × ₱265.00 and 2 × ₱265.00 = ₱795.00, invoice Disc ₱10.00 → TOTAL DUE ₱785.00.
- Saving shares the ₱10.00 across the lines in proportion to each line: ₱3.33 for the ₱265 line and
  ₱6.67 for the ₱530 line. The shares always add up to the discount exactly; leftover centavos go to
  the lines with the biggest remainders (earlier line first on a tie), and no line gets more than its
  own amount.
- Each line stores its share (`sale_items.sale_discount_cents`). That share comes off the line's Cash
  (or Credit) and its profit (Tcm, Net) in **View Customer Sales Entry**, and off the item and category
  amounts in **Reports**, so Total Cash equals what was paid and the categories add up to Total sales.
  The line's cost does not change.
- Older sales with a discount on the whole sale (from the parked counter screen) got their shares from
  migration v13: proportional, leftover centavos on the biggest line.

**Rules and checks:**
- Percent: a whole number from 1 to 100 ("Disc: a whole percent from 1 to 100."). Pesos: not more than
  the invoice ("The discount is more than the invoice.").
- If the discounted TOTAL DUE is less than what the stock cost (Unit Price × Qty of every line), the box
  asks for a tick: "Yes, sell below the Unit Price (cost): … for … worth of stock". Without the tick the
  backend refuses: "With this discount the invoice is sold below its Unit Price (cost). Open the discount
  and tick the box to confirm it."
- The tick counts only for the lines it was given on: adding, removing or changing a line asks again.
- A peso discount bigger than the invoice after a line is removed: "Discount can't be more than the
  subtotal." and SAVE waits until Disc is changed.
- Like the line discount, no supervisor is needed until log on exists (8.1).

**Why this way:** their old screen has no invoice discount; PLAN 1.3 asked for one ("Done when … a
discounted invoice"). Storing each line's share when the sale is saved (instead of working it out every
time a report runs) keeps one formula (`domain::sale::spread_discount`) and makes every report and the
coming Edit/Delete Sales simple. A discount on the whole sale that only lived on the sale would have made
View Customer Sales Entry show more cash and profit than the store really got.

**Where in the code:** `domain/sale.rs` (`spread_discount`, `check_sale_discount`) → `db/sales.rs`
(`quote_with`, `checkout` stores the shares, `entries_with`) → `db/reports.rs` (best sellers, categories)
→ `db/migrations.rs` v13 → `commands/sales.rs` (`cart_quote` takes `discountBelowCostOk`) →
`src/lib/api.ts` → `src/features/billing/InvoiceDiscountBox.tsx` and `BillingScreen.tsx`.

**Tests:** shares add up to the centavo and never pass a line (domain); below cost needs the ok (domain
and checkout, nothing saved on refusal); migration v13 shares an old sale's discount; View Customer Sales
Entry Cash and profit are net of the share; Reports' categories equal Total sales; the box (pesos,
percent, wrong values, tick, No discount); the screen sends the discount on quote and SAVE and asks the
tick again after the lines change.

**Commits (feat/phase-1):** dbc7532 keep each line's share · baa6b22 View Customer Sales Entry ·
763d26b reports · 198dded below cost · 5790c32 the box · d4311de Disc under TOTAL DUE · cea72ec PLAN.

**Guide:** TODO lines for Customer Sales Entry (new step: discount on the invoice), View Customer Sales
Entry (reading Cash / profit) and Reports.

**Open:** owner question 2: is there a discount limit before a supervisor must approve? (with log on, 8.1)

## 2026-12-05 · Reports: "Discounts given" counts line discounts too

**What staff see:** the **Discounts given** tile in Reports can be higher than before.
**How it works:** it was the sum of discounts on whole sales only; since line discounts (Disc in Customer
Query Details) arrived on 2026-12-04 they were missing. Now it is whole-sale discounts + line discounts.
Example: an invoice with a ₱15.00 line discount now shows ₱15.00 there, not ₱0.00.
**Where in the code:** `db/sales.rs` `summary_with`. **Tests:** the override / line discount test checks the tile.
**Commits:** 99a9d2f. **Guide:** TODO line for Reports.

## 2026-12-05 · Guide inside the app, and the guide to-do list

**What staff see:** a **Guide** button in the top bar opens the staff guide with pictures, offline; the
list on the left jumps to each task; click a picture to see it bigger.
**How it works:** the chapters are `docs/guide/*.md` with pictures in `docs/guide/img/`, built into the
app, so the guide always matches the installed version. Changes not written up yet wait in
`docs/guide/TODO.md`; `/update-guide` writes them up with pictures when asked.
**Where in the code:** `src/features/guide/`, `scripts/guide/` (screenshots and red notes).
**Commits:** a9ae5fc, 9605c09. **Guide:** TODO line "Getting help".

## 2026-12-04 · Phase 1 features (written up in docs/guide/phase-1.md)

Built the same evening, already explained step by step in the guide's Part 1:
- **Stock Movement** (1.1, 858000a): every sale, delivery and count of one item with the running balance
  (Avail Bal.), from Monitoring or the blue link in Customer Sales Entry. Unlike theirs it never changes
  Stock on Hand when opened; it shows the difference instead.
- **Price history** (1.2, 7051fd1): every price and cost change is saved (`price_changes`, v11) with a graph
  and the prices actually sold at; old sales keep their price. **Same item?** warns when a new item looks
  like an existing one.
- **Override price and line discount** (1.3, ccfa9fd): click a line's Uprc or Disc in Customer Query
  Details; an override needs a reason, below cost needs a tick; checkout checks it all against the
  database (v12: `list_price_cents`, `discount_cents`, `override_reason`).
- **Export all data** (1.4, e554b25): one .zip in Downloads with the database, every table as CSV and
  info.txt, for the developer.
- **Leaving before SAVE** (1a04178): leaving Customer Sales Entry through a menu with unsaved lines asks first.
