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

## 2026-12-22 · Edit/Delete Stock Transfer: change everything on an item, like theirs

**What staff see:** **Transaction → Edit/Delete Stock Transfer** → click a transfer → its items now show **Qty In**, **Qty Out** and **Note** → click an item: **Code, Description, Um** with **Change item** (find another one by name or code), **Qty In**, **Qty Out**, **Note**, Delete Item, Cancel, **Update**. Before saving, the question lists each change ("Qty Out: 3 → 2"). If it is refused, the window stays with what was typed.
**How it works:** only the Qty changed → stock moves by the difference. Another item, or the Qty moved to the other box → the old item's stock goes back first, then the new one moves. Example: 3 bags of cement typed out, but it was 2 kg of nails: Change item → nails, Qty Out 2 → cement +3, nails −2.
**Rules and checks:** exactly one of Qty In and Qty Out ("Type a Qty In or a Qty Out, not both: the other one stays 0."); a counted item never goes below 0 (then nothing changes); a hidden item is refused. Code and Um can't be typed: they come with the item, so a line can't say one item and move another's stock.
**Who changed what:** the Activity Log line "Stock Transfer item changed" shows Code, Description, Um, Qty In, Qty Out and Note, old → new, with the staff and time; a deleted item shows the same boxes. Stock Movement's Encoder now has the name for transfers too (blank on ones from before).
**Why this way:** the store showed their old Edit Delete Stock Transfer screen: its Update saves code, description, qty in, qty out and note. Inv. Type and Terms are left out: their Update doesn't save them, and Qty In / Qty Out does that job. The REF. NO keeps its DLR / STK even when an item goes the other way.
**Where in the code:** migration v36 (`stock_transfer_items.note`, `.direction`), `domain/transfers.rs` (`check_in_out`) → `db/transfers.rs` (`update_line`) → `commands/transfers.rs`; `db/activity.rs`, `db/views.rs`; `src/features/transfers/{EditTransferScreen,ItemPicker}.tsx`.
**Tests:** both items' stock, refused changes nothing, Out → In and delete, who is on each stock line, every box in the log; the screen's window, question and refusal.
**Commits:** 9c1ebd0 feat: change everything on a saved stock transfer's item (fix/edit-delete-transfers-in-menu).
**Guide:** line added to `docs/guide/TODO.md` (Lesson 8). **Open:** transfers made in the old program are in Stock Movement only, not in this list, so they can't be edited here.

## 2026-12-22 · Edit / Delete on an item you added (Stock Transfer, returns)

**What staff see:** in **Stock Transfer - Delivery Item In / Item Out**, pointing at an item under "Items to move in / out" shows a small **Edit / Delete** button at the end of its description. Clicking it (or the line) opens a window with its Qty, **Delete Item**, Cancel and **Update**. **Sales Return** and **Purchase Return** have the same on "Items being returned" (Qty and Price), and so do the items of a saved one. On a small monitor (1400 wide or less) the button is only a pencil, so it doesn't cover the name. On a touch screen it always shows. It takes the place of the **Remove Detail** button.
**How it works:** nothing is saved yet at this point, so only the list on the screen changes; stock moves on Save. Example: 1 pc typed instead of 10 → Edit / Delete → Qty 10 → Update.
**Rules and checks:** the same as when adding: Qty more than 0; Item Out not more than a counted item has; a return not more than what is left, counting the line being changed as free again (3 sold, 2 typed → may become 3).
**Why this way:** this is what the store meant by "Edit/Delete sa item in/out": a wrong Qty could only be removed and typed again. Same window and words as Edit/Delete Stock Transfer.
**Where in the code:** `src/components/RowEdit.tsx`, `.rowedit__chip` in `src/styles/app.css`, `src/features/transfers/{TransferScreen,EditTransferScreen}.tsx`, `src/features/returns/{ReturnScreen,EditReturnScreen}.tsx`.
**Tests:** `TransferScreen.test.tsx` and `ReturnScreen.test.tsx` (change the Qty, delete the item, the total follows).
**Commits:** f93be9e feat: edit or delete an item you added in Stock Transfer and returns (fix/edit-delete-transfers-in-menu).
**Guide:** line added to `docs/guide/TODO.md` (Lesson 8). **Open:** none.

## 2026-12-22 · Edit/Delete for stock transfers and returns, right in the menu

**What staff see:** the **Transaction** menu has **Edit/Delete Stock Transfer** under Delivery Item In and Item Out, **Edit/Delete Sales Return** under Sales Return and **Edit/Delete Purchase Return** under Purchase Return (encoders and admins). Each opens straight on the list of saved ones. On the entry screens the tab **Saved transfers** / **Saved returns** is now called **Edit/Delete saved**.
**How it works:** the same edit screens as before, opened directly. From the menu, Edit/Delete Stock Transfer lists Item In (`DLR…`) and Item Out (`STK…`) together, with an **In / Out** column. Example: 20 bags typed out instead of 2 → click the transfer, click the item, Qty 2, Update → 18 bags go back into stock.
**Rules and checks:** none changed; cashiers don't see these items, and the backend refuses them as before.
**Why this way:** the store asked for Edit/Delete on Item In / Out although it was already there: the tab's name didn't say so, and Sales, Purchase and Payment all have their own Edit/Delete item, so that is where they look. The returns had the same problem. This brings back the three items of the old program's menu dropped on 2026-12-17, now with a list instead of an empty box to type a number in.
**Where in the code:** `src/features/shell/{menus,menuHelp}.ts`, `src/App.tsx` (full-width screens), `src/features/transfers/{TransferScreen,EditTransferScreen}.tsx`, `src/features/returns/{ReturnScreen,EditReturnScreen}.tsx`.
**Tests:** `MenuBar.test.tsx` (the three items open their screens, hidden from cashiers), `EditTransferScreen.test.tsx` (both directions listed, In / Out shown).
**Commits:** adad025 feat: Edit/Delete for stock transfers and returns in the menu (fix/edit-delete-transfers-in-menu).
**Guide:** line added to `docs/guide/TODO.md` (Lesson 8). **Open:** none.

## 2026-12-20 · Log on: the shop's photo

**What staff see:** the Log on window (PC) opens on a clear, full-window photo of the Big A shop at dusk that slowly zooms out; after about a second it dims and the same User Validation card (Username, Password, OK, Exit) pops up in the middle as see-through glass. Typing can start at once (Username has the cursor from the start). The tablet's log on has the same photo and glass card, popping up straight away. Asked for by the user: the store's log on should look professional; a first try with the card on the right and the store's name big at the bottom looked odd (2026-12-20), so the name was taken off the photo (the card has it). Computers set to reduce motion get no animation.
**How it works:** the user's photo of the shop front was redone in Google Flow (blue hour, lights on, motorcycle, wires and litter taken out, the sign kept as it is); `src/assets/logon-shop.jpg` (1920 px, about 0.5 MB) is the CSS background, darkened around the edges once the card shows; the opening is CSS only (`logon-settle`, `logon-dim`, `logon-pop`, timings `--logon-*` in tokens.css). Nothing loads from the internet (CSP `img-src 'self'`).
**Rules and checks:** none changed: same words, fields and buttons as their old log on.
**Why this way:** their own shop, not a stock picture, makes it theirs; the user chose dusk B of four Flow pictures (two day, two dusk). The user agreed to commit it to the public repo (the shop's name, logo and front are public anyway).
**Where in the code:** `src/features/auth/LogOnScreen.tsx` (`logon__hero`), `src/styles/app.css` (`.logon`), `src/tablet/tablet.css` (`.tlogon`), `src/styles/tokens.css` (`--logon-*`).
**Tests:** the log on tests are unchanged and pass; checked by screenshots at 1024×768, 1600×900, a tablet and a phone.
**Commits:** 5fad5c2 feat: new log on look with a photo of the Big A shop; 442f006 feat: log on opens on the shop photo, then a glass card pops up (feat/payment-per-invoice-amounts)
**Guide:** line added to `docs/guide/TODO.md` (retake the Log on screenshots).
**Open:** none.

---

## 2026-12-20 · INV REF NO follows the last saved one (blank when the app opens)

**What staff see:** opening Customer Sales Entry (PC) or Sell (tablet) after starting the app, INV REF NO is blank: staff type the first paper's number. After SAVE, the next invoice already holds the next number **with the same mark**: saved 1234567dr// → next shows 1234568dr//. If 1234568dr// is already used, it shows 1234568dr/// instead, and from then on the pattern is dr///. Staff can still type over it. The store asked for this (2026-12-20): their papers run in order every day, and typing each one is a hassle, but guessing from old invoices put a wrong number in the box (it showed 990003 on opening).
**How it works:** the screen remembers the INV REF NO it saved last until the app is closed (each PC and tablet its own). The next one = leading number + 1 (zeros kept), same mark after it; while that is used, the mark grows by one sign: a slash, or the mark's own last sign for `*` and `.` (19103** → 19104**, then 19104***). A mark-less number grows into 19104/. A first number that starts with a letter (ALEX 01) gives no suggestion. A used number typed by hand offers dr, dr/, dr//, dr///, /, //, ///, *, ** and then more slashes; SAVE uses the first free one.
**Rules and checks:** only a suggestion; never blank on SAVE, one invoice per INV REF NO, as before.
**Why this way:** the earlier version counted on from the newest invoice in the whole database, which is wrong on opening (old or other machine's numbers); the store's way is "follow the paper I just did".
**Where in the code:** `domain/inv_ref.rs` (`following`, `variants` order) → `db/inv_ref.rs` (`next(db, last)`) → `commands/invoice_control.rs` (`inv_ref_next` takes `last`) and the tablet's `/api/cmd/inv_ref_next` → `src/lib/lastInvRef.ts` → `BillingScreen.tsx`, `src/tablet/SellTab.tsx`.
**Tests:** `domain::inv_ref::following_keeps_the_mark_and_grows_it_when_needed`, `db::inv_ref::next_follows_the_last_saved_and_its_mark`, `BillingScreen.test.tsx` (blank on open, 19103dr// → 19104dr//), `TabletApp.test.tsx` (ALEX 01/ → ALEX 02/ shown from the PC's answer).
**Commits:** 32ea666 fix: INV REF NO starts blank and follows the last saved number's mark (feat/payment-per-invoice-amounts)
**Guide:** line in `docs/guide/TODO.md` updated.
**Open:** none.

---

## 2026-12-20 · About: feature request window

**What staff see:** About (top right) says, under the developer's name: "You can suggest new features from December 18, 2026 up to June 18, 2027. After that, you can still keep and use the software, but adding new features is no longer available." Asked for by the user.
**How it works:** fixed text; nothing turns off on June 18, 2027 (the app keeps working and updating as it is).
**Rules and checks:** none.
**Why this way:** the agreement with the store is the period for feature requests, not a licence that stops the app.
**Where in the code:** `src/features/about/AboutDialog.tsx`.
**Tests:** `AboutDialog.test.tsx` checks the exact sentence.
**Commits:** f188730 feat: About shows the feature request window, Dec 18 2026 to Jun 18 2027 (feat/payment-per-invoice-amounts)
**Guide:** line added to `docs/guide/TODO.md`.
**Open:** whether bug fixes go on after June 18, 2027 is not written on the screen; say so if it should be.

---

## 2026-12-20 · Tablet Receive: a real supplier list

**What staff see:** on the tablet's Receive → Delivery, SUPPLIER is a box to tap ("Tap to pick the supplier · Suppliers ›"). It opens **Suppliers**: a search box, the suppliers by name (address and contact under each), **Show more suppliers**, and **+ Add supplier: NAME** when the typed name isn't in the list. Tapping one picks it and closes the list. The store said: "walang nagpapakita sa supplier sa web pag add new sa supplier tab" (nothing showed for the supplier on the tablet).
**How it works:** the old box used the browser's suggestion list (`<datalist>`), which many phone and tablet browsers don't show, so staff saw nothing to pick. The new list loads 30 suppliers at a time from the PC (`/api/suppliers?q=&offset=`); typing searches by name. + Add supplier saves the name on the PC now (Activity Log: Supplier added) and picks it.
**Rules and checks:** same as before: any staff may add a supplier; SAVE still needs SUPPLIER, INV REF NO and items.
**Why this way:** the same tap-to-pick list as the Sell tab's Past customers, which works on every browser.
**Where in the code:** `src/tablet/ReceiveTab.tsx` (`SupplierPicker`), `src/tablet/api.ts` (`suppliers` with offset), `src-tauri/src/lan/http.rs` (`find_suppliers` honours `offset`, 30 a page).
**Tests:** `TabletApp.test.tsx`: pick a supplier from the list and save; + Add supplier saves a new one and picks it.
**Commits:** 10827bd fix: tablet Receive shows a real supplier list to tap, with + Add supplier (feat/payment-per-invoice-amounts)
**Guide:** line added to `docs/guide/TODO.md`.
**Open:** none.

---

## 2026-12-20 · INV REF NO: letters, and a used number gets the next free mark

**What staff see:** INV REF NO takes letters and numbers on the PC and the tablet (the tablet showed a numbers-only keypad before). Typing one that is already used shows "INV REF NO 19103 is already used. SAVE will add a mark: 19103/. Or pick one:" with other free ones. SAVE then saves it as 19103/, and the "Are you sure" window says "INV REF NO 19103 is already used: this invoice is saved as 19103/". The tablet also fills in the next number, like the PC.
**How it works:** what the mark goes after: the leading number (19103dr// → 19103), or for one that starts with a letter the text without its end marks (ALEX 01// → ALEX 01). Marks in order: /, //, ///, dr, dr/, dr//, *, **, then ////, dr///, /////, dr//// … as long as the INV REF NO stays within 20 characters. Example: 500, 500/ … 500** all used → typing 500 saves 500////.
**Rules and checks:** still never blank; two invoices still can't share one INV REF NO (the mark makes it different). If every mark is used the save is refused as before.
**Why this way:** the store's data repeats numbers with marks (thousands of 19103*, 19103/, 19103//, 19103dr…), and the user asked that a used number simply gets a mark instead of staff having to invent one.
**Where in the code:** `domain/inv_ref.rs` (`base`, `variants`) → `db/inv_ref.rs` (`help`, 6 free ones) → tablet `lan/http.rs` (`inv_ref_next`, `inv_ref_help` in `/api/cmd`) → `BillingScreen.tsx` (`saveAs`), `src/tablet/SellTab.tsx` (`saveRef`).
**Tests:** `domain::inv_ref` (base, endless slashes), `db::inv_ref` (letters, more slashes), `BillingScreen.test.tsx` (SAVE uses ALEX 01/), `TabletApp.test.tsx` (letters keypad, next number, saved as ALEX 01/).
**Commits:** d6dc9ce feat: INV REF NO takes letters and a used number gets the next free mark (feat/payment-per-invoice-amounts)
**Guide:** line added to `docs/guide/TODO.md`.
**Open:** none.

---

## 2026-12-20 · Customer Sales Entry: next INV REF NO, used numbers, arrow keys in the Qty window

**What staff see:** opening Transaction → Customer Sales Entry (and after each saved invoice) INV REF NO already holds the next number: if the last invoice was 19103, it shows 19104. Typing a number that is already on an invoice shows "INV REF NO 19103 is already used. Use one that is free:" with buttons such as `19103**`, `19103/`, `19103dr//`; one click puts it in the box. In the Qty window, **↓ / ↑** move between Qty, Price and Discount like Tab; **Enter** accepts. Asked for by the store.
**How it works:** the last invoice saved with a number is read; its leading digits count up by one (zeros kept: 0099 → 0100) and numbers already used are skipped. A used number is offered again with the marks their old papers use (`*`, `**`, `/`, `//`, `///`, `dr`, `dr/`, `dr//`, `dr///`, `si`), first five that are free. Example: 19103, 19103* and 19103dr exist → typing 19103 offers 19103**, 19103/, 19103//, 19103///, 19103dr/.
**Rules and checks:** only a suggestion: staff can type any number, and the old rules stay (not blank, one invoice per number; the booklet check is unchanged).
**Why this way:** the old data repeats numbers by adding marks, and the unique index only said "already used" when saving.
**Where in the code:** `domain/inv_ref.rs` → `db/inv_ref.rs` → `commands/invoice_control.rs` (`inv_ref_next`, `inv_ref_help`, level in `domain/access.rs`) → `src/lib/api.ts` (`invRefApi`) → `BillingScreen.tsx`, `QtyBox.tsx` (`arrowBetweenBoxes`). No migration.
**Tests:** `domain::inv_ref`, `db::inv_ref`, `BillingScreen.test.tsx` (next number, used number buttons), `QtyBox.test.tsx` (arrows).
**Commits:** a611292 feat: suggest the next INV REF NO and free marked ones, arrow keys in Qty window (feat/payment-per-invoice-amounts)
**Guide:** line added to `docs/guide/TODO.md`.
**Open:** the store said arrows in Search Stock Description did not work on their Windows PC; the code uses the same keys on every system, so it needs a test on that PC.

---

## 2026-12-20 · Payment ▸ Customer / Supplier: type the amount paid on each invoice

**What staff see:** in Transaction → Payment ▸ Supplier (and Customer), the **Payment** column of "Invoices to pay" is now a box they can type in. Asked for by the store: one supplier invoice is often paid with 3 checks, so each check must pay only part of it.
**How it works:** by default TOTAL PAYMENT is still spread oldest first and shown in the Payment column. Typing in a row's Payment box switches to "typed amounts": TOTAL PAYMENT becomes the sum of the rows. Typing in TOTAL PAYMENT again goes back to the oldest-first spread. Example: invoice 9361 owes ₱45,235.00. Check 1: type 15,000.00 → saved as Payment ID 1; the invoice still owes ₱30,235.00. Check 2 and 3 are saved the same way, each with its own check number.
**Rules and checks:** an amount over an invoice's balance is **allowed after a warning** (owner's rule: no hard limit on the client's typing): an amber line under the table, then Save asks "⚠ ₱X is MORE than the invoice balance … will be in credit". A TOTAL PAYMENT above everything owed puts the extra on the newest invoice. The server needs `allowOver` for that; without it, it still refuses. Always refused: negative amounts, an invoice not picked, amounts that do not add up to TOTAL PAYMENT. The Activity Log line adds "₱X MORE than the invoice balance (confirmed)". The invoice leaves the unpaid list and the supplier's balance goes below zero (in credit).
**Why this way:** each check stays its own payment (its own check no., bank and date), so the ledger and Edit/Delete Payment keep working with no new tables. The old oldest-first spread stays the default and the old call (no amounts per invoice) still works.
**Where in the code:** `domain/payments.rs` (`InvoicePart`, `by_invoice`) → `db/payments.rs` (`save`) → `src/lib/api.ts` (`parts`) → `src/features/payments/PaymentScreen.tsx`. No migration.
**Tests:** `domain::payments` (typed split, refusals), `db::payments::one_invoice_paid_by_three_checks_and_an_uneven_split`, `PaymentScreen.test.tsx` (typed amount saved with `parts`, over-balance refused).
**Commits:** 86c9089 feat: type the amount paid on each invoice in Payment (customer and supplier); fbd2ff5 feat: allow paying more than an invoice owes after a warning (feat/payment-per-invoice-amounts)
**Guide:** line added to `docs/guide/TODO.md`.
**Open:** none.

---

## 2026-12-18 · Tablet: inline − / + qty steppers on Sell & Receive, drop last number pad

**What staff see:** while choosing items on the tablet:
- **Receive:** tapping an item adds 1 and turns **+ Add** into an inline **`−`  `[qty]`  `+`** stepper right on the item card (down to 0 removes it; tapping the number lets you type any qty). Item cards now also show Stante, UM, Unit Price and Retail Price, and the portrait back button is now the same big blue **Back to items** button as Sell.
- **Sell:** every item card has a quick **`+ 1`** button; once on the invoice it becomes **`−`  `qty unit`  `+`** right on the card (tapping the item or the qty badge still opens the simple Qty window for large quantities, price changes, discounts or Terms). The simple Qty window also has **`−` / `+`** beside Qty.
- **Invoices (fix a saved invoice):** removed the old 12-button custom number pad in favor of **`−` / `+`** + the tablet's own number keyboard (no more dual keypad anywhere on the tablet).
- Consistent line icons (check, close) on status banners and search clear, and extra bottom padding on portrait lists so the floating blue bar never covers the last item.
**How it works:** `ReceiveTab` adds `bump(id, delta)` and renders the `.tstep` stepper on picked items; `SellTab` adds `bumpItem(p, delta)` and edits the item's existing line when re-tapped; `QtyBox` (`simple`) and `QtySheet` (Invoices) flank Qty with `−` / `+` buttons.
Example: Ana taps 19MM WRENCH on Receive (adds 1), taps `+` twice right on the list → Qty 3 without opening Delivery. On Sell, she taps `+ 1` then `+` → 2 pc on the invoice, or taps `−` to drop back to 1.
**Rules and checks:** Qty changes stay rounded to 3 decimal places; stepping to 0 removes the item from the draft invoice/delivery; all existing validation and pricing rules on the PC stay unchanged.
**Why this way:** having to open Invoice/Delivery just to bump quantity by 1 or 2 slowed down shop work, and Invoices still carried the old custom number pad that conflicted with the Android keyboard.
**Where in the code:** `src/tablet/ReceiveTab.tsx`, `src/tablet/SellTab.tsx`, `src/features/billing/QtyBox.tsx`, `src/tablet/StockTab.tsx`, `src/tablet/InvoicesTab.tsx`, `src/tablet/items.tsx`, `src/tablet/tablet.css`, `src/styles/app.css`.
**Tests:** `src/tablet/TabletApp.test.tsx` (inline `−` / `+` steppers on Sell & Receive, Invoices `QtySheet` `−` stepper), `src/features/billing/QtyBox.test.tsx` (simple mode `−` / `+` Qty buttons); visually checked with headless Chrome screenshots at 800 × 1280 and 1280 × 800.
**Commits:** feat/tablet-cashier-qty-unit.
**Guide:** updated `docs/guide/lesson-11-tablet.md`; added line to `docs/guide/TODO.md`.
**Open:** test on the real tablet.

## 2026-12-18 · Tablet: simpler Qty window (More options)

**What staff see:** tapping an item on the tablet's Sell tab now opens a short, one-column Qty window: **Qty**
(selected) and **Unit** side by side, **Price** with its **Change** pencil, **Total**, a full-width **Accept** and
**Cancel**, and a **More options** button. Everything fits above the Android number keyboard in portrait and
landscape. Tapping **More options** reveals **Discount**, **Select Price** (Retail Price, Terms 30 / 60 Days, Other
terms, Override with reason, New Retail Price) and **Price history**; tapping it again hides them while keeping what
was typed (and summarizes active choices on the button, e.g. "More options · Discount 5% · Terms 30 Days"). The PC's
Qty window stays unchanged.
**How it works:** `QtyBox` takes an optional `simple` prop (default false on the PC, true in `SellTab`). **More
options** opens by itself when editing a line that already has a discount, override, other terms or non-Retail level,
when the **Change** pencil is tapped (focuses and selects Price), when a price is typed (revealing the Reason box), or
when Accept hits an error in the hidden section (missing reason, invalid discount, terms error, below-cost check).
Example: Ana taps SAMPLE CEMENT 40KG (₱265.00), types Qty 12, sees Total ₱3,180.00 and taps Accept — all above the
keyboard. If she needs 5% off, she taps More options, types 5% in Discount, and taps Accept.
**Rules and checks:** all existing `QtyBox` validation rules and messages are unchanged. Nothing in the hidden section
autofocuses.
**Why this way:** showing the full PC Qty window on a tablet was cluttered and buried Accept under the Android
keyboard; keeping one shared `QtyBox` component with `simple` avoids duplicating pricing/terms logic.
**Where in the code:** `src/features/billing/QtyBox.tsx` (`simple` prop), `src/tablet/SellTab.tsx`,
`src/styles/app.css` (`.qtybox--simple`, `.qtybox__total-row`, `.qtybox__more`, `.qtybox__extra`),
`src/tablet/tablet.css`.
**Tests:** `src/features/billing/QtyBox.test.tsx` (simple mode hides/toggles extras, keeps values, summary text, auto-opens on start discount, pencil, typed price, and hidden validation error); `src/tablet/TabletApp.test.tsx` (More options reveals Price history); verified with headless Chrome screenshots at 800 × 1280 and 1280 × 800.
**Commits:** feat/tablet-cashier-qty-unit.
**Guide:** updated `docs/guide/lesson-11-tablet.md` section 2; added line to `docs/guide/TODO.md`.
**Open:** test on the real tablet.

## 2026-12-18 · Tablet: add a new customer's info; More on the PC window at log on

**What staff see:** Sell → CUSTOMER → type a new name → **+ New customer: NAME** opens **Add a customer** (like the
PC's): Company, Address, Contact no. (optional). **Add customer** puts them in the customer list now and fills the
ADDRESS; **Just the name** keeps the old way (added when the invoice is saved). An encoder or the admin sees a **More on
the PC** window right after logging on (OK closes it; again at the next log on, not on a page reload).
**Example:** Ana types "sample new buyer" → + New customer → Address Sample Road, Contact no. 0900 → Add customer →
CUSTOMER SAMPLE NEW BUYER, ADDRESS Sample Road; Activity Log: "Customer added" by ana.
**Rules:** `/api/customers/new` needs `parties_save` (as Receive's + Add supplier); the Code is given by itself;
Credit Limit is set on the PC.
**Why:** the user, 2026-12-18.
**Where in the code:** `src/tablet/SellTab.tsx` (`AddCustomer`), `src/tablet/TabletApp.tsx` (`MoreOnPc`),
`lan/http.rs` (`add_customer`), `commands/parties.rs` (`party_new_as`).
**Tests:** tablet server test (customer added with address, logged under ana); TabletApp tests (Add a customer body,
More on the PC window for an encoder).
**Commits:** feat/tablet-cashier-qty-unit.

## 2026-12-18 · Tablet Sell uses the PC's Qty window; TERMS of any length; Price pencil

**What staff see:** tapping an item on the tablet opens the **same Qty window as Customer Sales Entry on the PC**:
Qty and Unit side by side, Price, Discount, Total and Select Price (Retail Price, Terms 30 / 60 Days, Other terms,
Override with its reason, New Retail Price). Beside **Price** there is a **pencil (Change)** and **Price history** (on the
PC too). The invoice reads Qty | Unit | Sdesc | Uprc | Tamount | Discount with an **×** per line, then Subtotal, a
**Discount on the whole invoice** button and TOTAL DUE. A cashier's override or discount asks for a **Supervisor**
Username and Password at SAVE (as on the PC). **TERMS** (PC and tablet) has **Other days or due date…**: type the days
or pick the due date; "Due 27 Jan 2027 (40 days)" shows under it. **P. O. Number** says "Optional: leave blank if none".
**Example:** Ana (cashier) taps PORTLAND CEMENT 40KG, Qty 10, pencil → ₱255.00 "bulk order", Accept → Tamount
₱2,550.00; Discount on the whole invoice ₱50 → TOTAL DUE ₱2,500.00; SAVE → Eli types his log on → saved; the Activity
Log has "Sale saved" by ana and "Override / discount approved · approved by eli".
**How it works:** the tablet page sends the PC's own commands to `/api/cmd/<command>` on the PC's tablet server
(`setCommandTransport` in `src/lib/api.ts`), which runs them as the tablet's staff with the same level check
(`domain::access`). Only listed commands run (quote, price history, terms prices, item list, stock ledger, customers,
booklet). Price changes write the Activity Log under the tablet's staff (`product_set_price_as`,
`item_terms_save_as`, `item_terms_remove_as`).
**Why:** the user, 2026-12-18: the tablet must do what Customer Sales Entry does (price history, change price,
discount per line and on the whole invoice), every web action in the Activity Log, terms of any days or a due date.
**Where in the code:** `src/tablet/SellTab.tsx`, `src/features/billing/QtyBox.tsx` (Price pencil),
`src/components/TermsBox.tsx`, `src/lib/api.ts`, `src/tablet/api.ts`, `src-tauri/src/lan/http.rs` (`run_command`),
`commands/prices.rs`, `commands/item_terms.rs`, `commands/auth.rs` (`note_change_by`).
**Tests:** tablet server test (quote, price history, a cashier can't save terms prices, unlisted commands refused);
TabletApp tests (override + discount + supervisor body, TERMS other days / due date); QtyBox and Billing tests.
**Commits:** feat/tablet-cashier-qty-unit.

## 2026-12-18 · Tablet: encoders add and edit items; what is only on the PC; icons

**What staff see:** the tablet's tabs and buttons use line icons (no emoji). An **encoder** or the **admin** sees a note
under the top bar: what the tablet has and what stays on the PC (encoder: "Product Entry in full, Edit/Delete papers and
returns, payments, invoices older than 60 days, and the reports"; admin: "Profit and sales totals, staff and levels,
Settings…"), hidden with **OK** on that tablet. They also get **Stock → New item** and **Edit item** (in an item's
window): Description, Category, Item Code (the next free one suggested), Um, Stante, Unit Price (cost), Retail Price,
Credit Price, Warn at, and Stock on Hand now for a new item. Lumber stays on the PC. **Invoices** says it fixes the last
60 days; an older one (typed by INV REF NO) answers "INV REF NO 123 is older than 60 days. Fix it on the PC: Transaction
→ Edit/Delete Cust. Sales Entry." A cashier sees none of the item buttons and no note.
**Example:** Eli (encoder) → Stock → New item → SAMPLE ELBOW 1/2, PLUMBING (code PLU-7 filled in), pc, Retail 45 → Add
item; the Activity Log says "Item added" by eli.
**Rules:** `/api/item` needs `product_save` (encoder+); `/api/invoice` and the line edits refuse invoices older than 60
days (also when called directly).
**Why this way:** the user (2026-12-18): no emoji, encoders add products and do all a cashier does, invoices older than 60
days on the PC, and tell encoders and the admin that their tablet is limited.
**Where in the code:** `src/tablet/ItemForm.tsx`, `StockTab.tsx` (`canEditItems`), `TabletApp.tsx` (`MoreOnPc`, icons),
`components/Icon.tsx`, `commands/catalog.rs` (`product_save_as`), `lan/http.rs` (`/api/item`, `/api/item/lists`,
`/api/item/code`, `recent_enough`), `docs/guide/lesson-11-tablet.md` (levels table, section 6).
**Tests:** tablet server test (old invoice refused, cashier can't add an item); TabletApp tests (encoder New item,
cashier sees none).
**Commits:** feat/tablet-cashier-qty-unit.

## 2026-12-18 · Tablet: Invoices (fix a saved one), To do, Guide, no keyboard over the pad

**What staff see:** the tablet's bottom bar is now **Sell · Invoices · To do · Stock · Receive**, with a **?** (Guide) at
the top. **Invoices** lists the saved invoices of the last 60 days, newest first (INV REF NO, time, customer, CASH/CHARGE,
who encoded it, total), or opens one by its INV REF NO; tap an item to change its **Qty** (the same Qty window, Unit beside
it) → "SAMPLE CEMENT 40KG: Qty 12 → 10 bag. Stock updated.", or **Remove** → "Take it off the invoice?" → **Yes, take it
off**. **To do** shows two boxes, "**7** to count" (Stock on Hand NaN) and "**1** low on stock", each listing its items;
tap one to type the count. **Stock** gains **To count**. The **?** opens Lesson 11 (The tablet), the same file as the PC's
Guide. The Qty window no longer opens the Android keyboard (its own pad types the number); when another box opens the
keyboard, the bottom bars step aside, windows sit above the keyboard and the box scrolls into view.
**Rules:** a cashier may now change the Qty of an item or take one off a saved invoice (`sale_edit_line`,
`sale_edit_delete_line`, PC and tablet); deleting a whole invoice and changing its header stay encoder+. Every change
writes "Invoice item changed / deleted" with the tablet's staff, old → new.
Later the same day: **Clear** on Sell and Receive asks "Are you sure?" with what would be lost ("The invoice (2 items,
₱3,250.00) and everything typed on it will be cleared. Nothing is saved.") → **No, keep it** / **Yes, clear** (the user:
"when clear is clicked, make a pop up of are you sure"). The PC's only Clear (Adjustment) already asked.
**Why this way:** the user (2026-12-18): cashiers should edit previous transactions on the web, see what to count and what
is low; "a pop up [keyboard] also shows … that's confusing"; a guide for every role on the web and in the Guide.
**Where in the code:** `src/tablet/InvoicesTab.tsx`, `src/tablet/StockTab.tsx` (`todo`), `src/tablet/TabletGuide.tsx`,
`TabletApp.tsx` (`useKeyboardRoom`), `tablet.html` (`interactive-widget=resizes-content`), `commands/sale_edit.rs`
(`edit_line_as`, `delete_line_as`), `lan/http.rs` (`/api/invoices`, `/api/invoice`, `/api/invoice/line[/delete]`,
`/api/tocount`), `ProductQuery::only_not_counted`, `docs/guide/lesson-11-tablet.md`.
**Tests:** tablet server test (fix a line, stock back, logged as the tablet's staff); TabletApp tests (Invoices, To do,
Guide).
**Commits:** feat/tablet-cashier-qty-unit.

## 2026-12-18 · Tablet Sell = Customer Sales Entry (Qty window, past customers)

**What staff see:** on the tablet, tapping an item opens a **Qty window**: the item, its Stock on Hand and Retail, a
**Qty** box (starts at 1) and a separate **Unit** box (pc, bag, kg…), a big number pad, the Amount and **Add to invoice**
(tapping a line on the invoice opens it again with **Update** / **Remove**). The invoice reads **Qty | Unit | Sdesc |
Uprc | Tamount**, then TOTAL DUE and the PC's fields in the PC's order: **INV TYPE** (CASH paid now / CHARGE pay later),
**INV REF NO**, **TERMS**, **P. O. Number**, **CUSTOMER**, **ADDRESS**, **Encode by:**, **MODE OF PAYMENT** (Cash, GCash,
MariBank, Bank transfer, Cheque) and **REF NO.** Tapping CUSTOMER opens **Past customers**: who bought most recently first
(with address and "Last bought 18 Dec 2026"), 30 at a time with Show more, a name search, and "+ New customer: NAME" for one
not in the list. Picking one fills the ADDRESS. Items also show **Credit Price** when the item has one.
**Example:** tap PORTLAND CEMENT 40KG → type 12 → Add to invoice: 12 · bag · ₱265.00 · ₱3,180.00. CHARGE → CUSTOMER → JUAN
DELA CRUZ CONSTRUCTION (Last bought today) → ADDRESS "Purok 3, Poblacion" → TERMS 30_DAYS → SAVE.
**Rules / messages:** the PC's: "A CHARGE invoice needs the CUSTOMER.", "Pick the TERMS.", "Type the REF NO. of the GCash
payment." / "Type the cheque number in REF NO."; CASH keeps "Cash / Walk-in" unless a customer is picked.
**Why this way:** the user: the tablet was "so hard to use as a cashier"; Qty and Unit must be separate; "look at Customer
Sales Entry and apply it in web"; cashiers must see their past customers. Fits portrait and landscape (the pad moves beside
the boxes on a short landscape screen).
**Where in the code:** `src/tablet/SellTab.tsx` (`QtySheet`, `CustomerPicker`), `src/tablet/tablet.css`,
`db::customers::past`, tablet route `GET /api/customers/past` (`lan/http.rs`).
**Tests:** `past_customers_newest_buyer_first_then_the_rest_a_to_z`; TabletApp tests (Qty window, past customers fill
the address and save as CHARGE, GCash needs REF NO.).
**Commits:** feat/tablet-cashier-qty-unit.

## 2026-12-18 · Saving a file: one window with Saving…, Open and Show in folder

**What staff see:** pressing Download CSV (Activity Log, View Customer Sales Entry, Monitoring and Report views, Stock
Movement, Sales Summary and Charts) or Export all data / Send data to developer opens a window at once: "Saving… a big list
can take a moment" with a moving bar, then "✓ Saved in Downloads", the file's name (e.g. `stock-movement-TOO-0001.csv`),
and **Open** (CSV only: opens it in Excel or the computer's sheet program), **Show in folder**, **Close**. An error shows its
message with **Try again**. Setup → Update Description (never built, "Soon") is gone from the menu.
**Rules:** Open / Show in folder only work for a `.csv` or `.zip` right in Downloads (`file_open`, `file_show`), so they
can't open anything else; a file moved away says "The file isn't in Downloads any more: save it again."
**Why this way:** a big export looked frozen ("Saving…" on a button), and staff didn't know where the file went.
**Where in the code:** `src/components/SaveFileDialog.tsx` (`useSaveFile`), `filesApi` in `src/lib/api.ts`,
`commands/export.rs` (`file_open`, `file_show`, `is_saved_export`), each screen's `exportCsv`.
**Tests:** `only_csv_and_zip_files_right_in_downloads_can_be_opened`; the screens' download tests.
**Commits:** feat/save-file-window.

## 2026-12-18 · Profit and sales totals: the admin only (PLAN 8.5)

**What staff see:** logged on as a cashier or encoder: Home shows **Expenses today** and **Low on stock** but not
**Sales today** or **Sales minus expenses**; Report → Sales Summary and Charts is not in the menu; Monitoring →
Customer Sales has **All Sales**, **By Item**, **By Customer** (no **Insights**); View Customer Sales Entry has no **Net**,
**Cm**, **Tcm** or **Total Profit** (Unit Cost, S-Price, Cash, Credit, Freight stay); View Sales Per Item has no Profit
column or Total Profit; Price history keeps both prices but not the profit shading. The admin sees everything as before.
**Example:** Ana (cashier) opens View Customer Sales Entry: T-1 TEST ADHESIVE 3 × ₱275.00, Cash ₱825.00; the admin sees the
same line with Cm ₱30.00 and Tcm ₱90.00.
**Rules:** the backend refuses `sales_summary`, `view_item_insights` and `view_purchase_insights` below admin ("Only the
admin can do this."). The other profit numbers are hidden on screen (they come with lines staff still need).
**Why this way:** the owner: "Admin lang makakakita ng profit, daily sales, add new employee". Encoders keep everything
else; adding staff was already admin only.
**Where in the code:** `useIsAdmin` (`src/features/auth/AuthGate.tsx`); `HomeScreen.tsx`, `ViewSalesEntryScreen.tsx`,
`views/ViewScreen.tsx` (PROFIT columns/totals, Insights switch), `CustomerSalesMonitor.tsx`, `PriceHistoryDialog.tsx`,
`shell/menus.ts` (`sales-reports`: admin), `domain/access.rs`.
**Tests:** ViewSalesEntryScreen "an encoder or cashier sees no profit"; HomeScreen "a cashier or encoder doesn't see
today's sales"; access tests.
**Commits:** feat/admin-only-profit.
**Open:** strip profit from the lines on the backend too (today hidden on screen).

## 2026-12-18 · Tablet: Sell, Stock and Receive (PLAN 8.5)

**What staff see:** on the tablet (scan the QR code on Home), after log on: a white screen with the store and who is
logged on at the top, and three tabs at the bottom: **Sell**, **Stock**, **Receive**.
- **Sell:** each item card shows the Description, Code and Stante, then **UM pc · Unit Price ₱52.00 · Retail ₱70.00**,
  and on the right **Stock on Hand** in big numbers: green when fine, red "Low · warn at 5" or "Out of stock", amber
  "Not counted (NaN)". Tap = Qty 1 on the invoice ("1 on invoice"). Landscape: the invoice is beside the list.
  Upright or on a phone: a blue bar "2 items · ₱600.00 · Invoice ›" opens it.
- **Stock:** All items / Low on stock. Tap an item: type what is on the shelf (− / +), Save count → "Saved: Stock on
  Hand 10 → 7 pc", and its Stock Movement of the last 90 days (Date, What, In, Out, Bal.).
- **Receive:** SUPPLIER (+ Add supplier "GEN SUPPLY" when new), INV REF NO, CASH / CHARGE (TERMS days), tap the items
  that came: Qty, Unit, Unit Price, Retail (filled from the item); SAVE → "Saved delivery DR-7 from GEN SUPPLY · 2 items
  added to stock".
**Example:** Ana (cashier) counts 19MM WRENCH: Stock on Hand 2 → 7 pc; the Activity Log says "TOO25661 19MM ... · Stock on
Hand 2 → 7 · Counted on a tablet". A delivery of 10 bags of cement at ₱240.00 adds 10 to Stock on Hand and shows in
Stock Movement as Dlvry, Encode by ana.
**Rules:** cashiers may now count stock (`stock_change`, on the PC too) and, as before, save deliveries and add
suppliers. Every tablet action goes through the same access check and Activity Log as the PC.
**Why this way:** the owner wants cashiers to see stock and keep it right while they work, and to log deliveries.
**Where in the code:** `src/tablet/` (`TabletApp.tsx` frame, `SellTab.tsx`, `StockTab.tsx`, `ReceiveTab.tsx`, `items.tsx`,
`tablet.css`); routes `/api/stock`, `/api/low`, `/api/moves`, `/api/suppliers` (GET, POST), `/api/purchase` in
`src-tauri/src/lan/http.rs`; shared `stock_change_as`, `purchase_save_as`, `party_add_as`; `domain/access.rs`.
**Tests:** `lan::http` tablet test (count, low, moves, + Add supplier, delivery); `TabletApp.test.tsx` (item facts and
warning, count, receive).
**Commits:** feat/tablet-cashier-stock-receive.
**Open:** profit and daily sales for admin only (next).

## 2026-12-18 · Home: Daily work first and big, Check Issue last

**What staff see:** Home, under the banner: **Daily work** in big buttons (Customer Sales Entry in blue, the others white), then
today's totals (Sales, Expenses, Sales minus expenses, Low on stock), Utang to collect, the low stock list, and **Check Issue** last.
**Why this way:** the owner wants the screens staff open all day to be the first thing they see.
**Where in the code:** `src/features/home/HomeScreen.tsx` (order), `app.css` (`quick--big`, `home__title--big`).
**Tests:** HomeScreen "Daily work comes first, Check Issue last".
**Commits:** feat/home-daily-work-first.
**Open:** none.

## 2026-12-18 · Tablets switch on Home, on at every start (PLAN 8.5)

**What staff see:** Home's banner, top right: a **Tablets** toggle switch (green = on), a QR code, "Scan with the tablet's camera"
with the address under it (http://192.168.1.20:8787 · 2 connected), and a **Connected Devices** link. Utility → Connected Devices
shows a bigger QR code and a step: after it opens, **Add to Home screen**, so next time staff tap the Big A POS icon.
The admin flips the toggle; others see it greyed ("Only the admin can turn tablets on or off").
**How it works:** each start saves the switch as on (same port) and starts the tablet server; Off stops it and logs every tablet off,
until the app is closed and opened again. Off shows "Tablets can't connect."; a busy port shows its problem.
**Why this way:** the owner wants tablets ready without anyone remembering to turn them on; staff aren't techy and numbers are
hard to remember, so the camera reads the address (QR code) instead of anyone typing it.
**Where in the code:** `db::settings::lan_on_at_start` (called in `lib.rs` setup), `LanSettings::default` (on), `lan::apply`;
`src/features/home/TabletSwitch.tsx`, `HomeScreen.tsx`, `src/components/QrCode.tsx` (qrcode-generator, drawn as SVG),
`ConnectedDevicesScreen.tsx`, `app.css` (`home__tablets`, `toggle`, `qr`).
**Tests:** `tablets_start_on_and_every_start_turns_them_back_on` (db); lan test; HomeScreen "Tablets: on with the address…".
**Commits:** feat/qty-unit-on-sales.
**Guide:** TODO line "Home · Tablets switch".
**Open:** none.

## 2026-12-18 · Unit next to Qty in Customer Sales Entry

**What staff see:** Transaction → Customer Sales Entry: Customer Query Details has **Qty | Unit | Sdesc | Uprc | Tamount | Discount**.
Picking an item opens its window with **Qty 1** already typed and selected, and a separate **Unit** box beside it (KG, PC, BOX…, filled in, not typed).
The printed slip has separate columns **Qty | Unit | Articles | Unit price | Amount**, like their delivery receipt.
**How it works:** 1 KG of twisted nail at ₱100.00: pick it, press Enter (Qty 1), the line shows 1 · KG · NAIL TWISTED NAIL · ₱100.00.
Typing replaces the 1 (it is selected). The slip prints 1 | KG | NAIL TWISTED NAIL | ₱100.00 | ₱100.00.
**Why this way:** the owner's staff write QTY and UNIT on every delivery receipt; most lines are one of something.
**Where in the code:** `src/features/billing/BillingScreen.tsx` (Unit column), `QtyBox.tsx` (`qtybox__qtyunit`, starts at 1), `src/components/Receipt.tsx` (slip columns), `app.css`.
**Tests:** BillingScreen column test; QtyBox "Qty starts at 1, and the item's Unit is its own box beside it".
**Commits:** feat/qty-unit-on-sales.
**Guide:** TODO line "Transaction → Customer Sales Entry · Unit column".
**Open:** none.

## 2026-12-18 · Warn at: low-stock warning, NaN until set (Setup → Product Entry)

**What staff see:** Product Entry has a new last column, **Warn at**, and the picked item shows it under Stock on Hand.
An item whose warn level was never set shows a red **NaN** ("Warn at NaN = not set yet. Edit and type when to warn (0 = never).").
In the Edit window the box **Warn when stock is at or below** starts empty for those items.
**How it works:** a cement bag with Warn at 10 and 12 in stock is fine; after selling 3 (9 left) it shows red and Home lists it under
items to reorder. With Warn at NaN it is never listed, whatever the stock. Empty box = NaN, 0 = never warn, any other number = warn.
**Rules and checks:** "Type a number (0 or more), or leave it empty." for anything else. The Activity Log shows the box as
"Warn when stock is at or below", old → new, with NaN for not set.
**Why this way:** the owner wants staff to set each level themselves instead of a guessed 2-week level; NaN follows the same idea as
Stock on Hand NaN (not counted yet) so the screens read the same way. A flag column, not a magic number, so 0 still means "never".
**Where in the code:** migration v35 `products.reorder_set`; `domain::products::ProductInput.reorder_level: Option<f64>`;
`db::products` (`reorder_set`, `LOW_WHERE`), `db::legacy` (imports start NaN), `db::views` (Insights treat NaN as no level),
`db::activity`; `src/features/products/ProductsScreen.tsx`, `ProductForm.tsx`. The cleaning script sets every item NaN.
**Tests:** `a_warn_level_never_set_is_nan_and_never_low_until_typed` (db); ProductsScreen "a warn level never set shows NaN…".
**Commits:** feat/warn-low-stock-nan.
**Guide:** TODO line "Setup → Product Entry · new column Warn at".
**Open:** none.

## 2026-12-18 · Customer Sales keeps the period across tabs (Monitoring → Customer Sales)

**What staff see:** pick Yearly 2025 on All Sales, then By Item, Insights or By Customer: they show Yearly 2025 too (typed Trandate
dates carry over the same way). Before, each tab went back to its own default (today, or this month).
**How it works:** the screen keeps one period for its four tabs; each tab starts on it and reports changes back.
**Why this way:** the user switches tabs to look at the same year from another side; losing the choice was a bug.
**Where in the code:** `src/features/salesview/CustomerSalesMonitor.tsx`, `ViewSalesEntryScreen.tsx`, `views/ViewScreen.tsx`
(`range` / `onRangeChange`), `src/lib/period.ts` (`DateRange`).
**Tests:** `CustomerSalesMonitor.test.tsx` "keeps the picked period when switching tabs".
**Commits:** fix/customer-sales-keep-period.
**Guide:** TODO line "Monitoring → Customer Sales · Daily / Monthly / Yearly … stay the same".
**Open:** none.

## 2026-12-17 · Staff Guide Lesson 10: Monitoring

**What staff see:** **Guide → Lesson 10: Monitoring** walks through all 6 unified Monitoring screens with 7 annotated screenshots, answering *"Where did my cement go?"* (**Stock Movement**) and *"Who still owes me?"* (**Paid & Unpaid** and **AR Ledger**), plus **Customer Sales** (with **Insights**), **Supplier Purchases** (with **Insights**), and **Returns & Transfers**. Also updated two Expense guide references from the removed `View Expense by Description` to **Report → Print Daily Expense** (**Select Description**).
**Where in the code:** `docs/guide/lesson-10-monitoring.md`, `docs/guide/shots/lesson-10.json`, `docs/guide/img/l10-*.png`, `docs/guide/lesson-09-expenses.md`, `docs/guide/README.md`, `docs/guide/TODO.md`, `scripts/guide/mock.js`.
**Tests:** Full `pnpm verify` (including `GuideScreen.test.tsx`, all web tests, `clippy`, and all Rust tests).
**Commits:** `feat/guide-lesson-10`.
**Guide:** Written (`lesson-10-monitoring.md`); cleared Monitoring lines from `docs/guide/TODO.md` and added Lesson 10 row to Activity Log table. **Open:** none.

## 2026-12-17 · Unify Monitoring menu from 16 screens down to 6

**What staff see:** **Monitoring** now has 6 plain-English items instead of 16 overlapping ones (nothing removed):
1. **Stock Movement** (unchanged)
2. **AR Ledger** — **Customer | Supplier** switch at the top of the left list
3. **Customer Sales** — **All Sales** (with instant inline **Agent** and **Encoder** dropdowns, no Display buttons) | **By Item** | **Insights** | **By Customer** (**By Invoice | By Item**)
4. **Supplier Purchases** — **By Item | By Delivery | Insights** + **SELECT SUPPLIER**
5. **Paid & Unpaid** — **Customer Unpaid | Customer Paid | Supplier Unpaid | Supplier Paid | Bills Due | Checks Issued** (switching to **Bills Due** or **Checks Issued** auto-extends To date 30 days ahead)
6. **Returns & Transfers** — **Sales Return | Purchase Return | Stock Transfers**

Duplicate **View Expense by Description** was dropped (Report → **Print Daily Expense** already has `Select Description`, Daily/Monthly/Yearly, Cash Return, Print, and CSV).
**Why this way:** 16 near-duplicate FoxPro screens made everyday lookups exhausting for staff; grouping by question (stock, ledger, sales, purchases, utang/due dates, returns/transfers) keeps every column, filter, print, and CSV while cutting 10 menu items.
**Where in the code:** `src/features/shell/{menus,menuHelp}.ts`, `src/App.tsx`, `src/features/salesview/{CustomerSalesMonitor,ViewSalesEntryScreen}.tsx`, `src/features/ledger/ArLedgerScreen.tsx`, `src/features/views/{ViewScreen,configs}.ts`, `src/styles/app.css`, `docs/NAVIGATION.md`.
**Tests:** `tsc --noEmit`, `MenuBar.test.tsx`, `ViewSalesEntryScreen.test.tsx`, `ViewScreen.test.tsx`, `ArLedgerScreen.test.tsx`, `HomeScreen.test.tsx` (29/29 passed); visual screenshot check of Monitoring menu, Customer Sales, Paid & Unpaid, and AR Ledger.
**Commits:** `feat/unified-monitoring`.
**Guide:** Monitoring lesson. **Open:** none.

## 2026-12-17 · Purchase Insights tab in Monitoring → View Supplier Purchase Entry

**What staff see:** **Monitoring → View Supplier Purchase Entry** now has a **Table | Insights** toggle and **SELECT SUPPLIER** filter. **Insights** shows 4 KPI cards (Total Purchased with Cash/Charge split, Total Freight & % of spend, Deliveries Received, Active Suppliers), **Top Suppliers by Spend** (clickable to inspect one supplier with a **← Back to all suppliers** bar), **Biggest Spend by Item**, **Most Frequently Restocked Items**, **Highest Freight Costs**, and **Supplier Price Hike Watch** (+5% or more unit cost increase across deliveries in the period).
**Where in the code:** `src-tauri/src/db/views.rs` (`purchase_insights`), `src-tauri/src/commands/views.rs` (`view_purchase_insights`), `src-tauri/src/lib.rs`, `src-tauri/src/domain/{access,activity}.rs`, `src/lib/api.ts`, `src/features/views/{PurchaseInsightsPanel,ViewScreen,configs}.tsx`, `src/features/shell/menuHelp.ts`.
**Tests:** `tsc --noEmit`, `cargo check`, `ViewScreen.test.tsx`, light & dark screenshot check.
**Commits:** `feat/supplier-purchase-insights`.
**Guide:** Monitoring lesson. **Open:** none.

## 2026-12-17 · Modern look for all Monitoring/Report views + Shop Insights in View Sales Per Item

**What staff see:** Every `ViewScreen` screen (15 screens across Monitoring, Report, and Utility — View Sales Per Item, Supplier Purchases, Stock Transfers, Paid/Unpaid, Customer/Supplier History, Returns, Expenses, Supplier DueDate, Print Daily Expense, Collected Cheque, Deleted Sales/Items) now uses the modern card frame with clean summary total tiles at top (no `===>` arrows), a **Daily / Monthly / Yearly** PeriodPicker right beside custom `Trandate` dates, segmented tabs, and a pinned footer bar. **Monitoring → View Sales Per Item** also gains a **Table | Insights** switch with visual horizontal-bar cards for **Most Profitable Items**, **Fastest-Moving Items** (with low-stock badges), **Most Frequently Restocked**, **Top Customers**, and a **Pricing Watch** alert for items below 8% margin or sold at a loss — all filtered by any Daily / Monthly / Yearly range or a single item.
**Where in the code:** `src-tauri/src/db/views.rs` (`item_insights`), `src-tauri/src/commands/views.rs` (`view_item_insights`), `src-tauri/src/lib.rs`, `src-tauri/src/domain/{access,activity}.rs`, `src/lib/api.ts`, `src/features/views/{ViewScreen,SalesInsightsPanel,configs}.tsx`, `src/features/shell/menuHelp.ts`, `src/styles/app.css`.
**Tests:** `tsc --noEmit`, `cargo check`, `ViewScreen.test.tsx`, light & dark screenshots inspected.
**Commits:** `feat/modern-views-and-insights`.
**Guide:** Monitoring lesson. **Open:** none.

## 2026-12-17 · Modern look: View Customer Sales Entry & Sales-Agent

**What staff see:** **Monitoring → View Customer Sales Entry** and **View Customer Sales-Agent** now sit inside one full-height card: 4 clean summary tiles at the top (**Total Cash**, **Total Credit**, **Total Cost**, and softly accented **Total Profit** — no more `===>` arrows or giant solid blue boxes), one aligned filter row (`Daily / Monthly / Yearly`, `Trandate` dates, `Display by Description`), dense clickable `.table--click` grid keeping all 15 columns with plain-English hover tooltips on `Unit Cost`, `S-Price`, `Net`, `Cm`, and `Tcm`, and `Download sales CSV`, `PRINT-Summary`, and `Exit` in the bottom bar.
**Where in the code:** `src/features/salesview/ViewSalesEntryScreen.tsx`, `src/styles/app.css`.
**Tests:** `tsc --noEmit` + `ViewSalesEntryScreen.test.tsx` (8/8 passed); checked light and dark screenshots at 1280×800.
**Commits:** `feat/modern-view-sales-entry`.
**Guide:** Monitoring lesson. **Open:** none.

## 2026-12-17 · Staff guide: Lesson 9 (Expenses)

**What staff see:** **Guide → Lesson 9: Expenses** with 3 step-by-step cards and 4 annotated pictures (`l09-voucher.png`, `l09-check.png`, `l09-daily.png`, `l09-return.png`): recording a cash voucher (driver gets ₱1,500 for GASOLINE, `+ Add new expense…` on the spot), paying an expense by check, and recording Cash Return (₱200 change brought back → Actual Expense ₱1,300) + deleting/printing in **Report → Print Daily Expense**.
**Where in the code:** `docs/guide/lesson-09-expenses.md`, `docs/guide/README.md`, `docs/guide/TODO.md`, `docs/guide/shots/lesson-09.json`, `docs/guide/img/l09-*.png`, `scripts/guide/mock.js`.
**Tests:** `GuideScreen.test.tsx` + full `pnpm verify`.
**Commits:** `docs/guide-lesson-9`.
**Guide:** done; cleared the Phase 4 Expense Entry & Print Daily Expense lines in `docs/guide/TODO.md` and added Lesson 9's Activity Log row. **Open:** none.

## 2026-12-17 · Staff guide: Lesson 8 (Returns and stock transfers)

**What staff see:** **Guide → Lesson 8: Returns and stock transfers** with 6 cards and 6 annotated pictures (`l08-menu.png` through `l08-transfer-out.png`): telling a return (changes stock + balance, tied to an invoice/delivery) apart from a stock transfer (changes stock only, ₱0 bill — repacking bulk boxes, moving from bodega, damaged bags), Sales Return, fixing/deleting on the **Saved returns** tab, Purchase Return, Delivery Item In, and Item Out + **Saved transfers** tab.
**Where in the code:** `docs/guide/lesson-08-returns-and-transfers.md`, `docs/guide/README.md`, `docs/guide/TODO.md`, `docs/guide/shots/lesson-08.json`, `docs/guide/img/l08-*.png`, `scripts/guide/mock.js`, `docs/FEATURES.md`.
**Tests:** updated `ReturnScreen.test.tsx` & `EditTransferScreen.test.tsx`, verified Activity Log coverage, ran full `pnpm verify`.
**Commits:** `docs/guide-lesson-8`.
**Guide:** done; cleared the Returns and Stock Transfers lines in `docs/guide/TODO.md`. **Open:** none.

## 2026-12-17 · Unified Sales Return, Purchase Return, and Stock Transfer screens

**What staff see:** dropped the 3 separate blank-box menu items (**Edit Delete Sales Return**, **Edit Delete Purchase Return**, **Edit /Delete Stock Transfer**). Each of **Sales Return**, **Purchase Return**, **Stock Transfer - Delivery Item In**, and **Stock Transfer - Item Out** now has a **New … | Saved …** tab switch at the top of the left pane (encoders & admins only on Stock Transfer). **Saved returns / Saved transfers** shows a searchable, paginated list on the left (newest first — no memorizing `SRT…`, `PRT…`, `DLR…`, or `STK…`) and clicking any row opens it on the right to edit Qty/Price/header or delete it.
**Where in the code:** `src-tauri/src/db/{sales_returns,purchase_returns,transfers}.rs`, `src-tauri/src/commands/{sales_returns,purchase_returns,transfers}.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/domain/{access,activity}.rs`, `src/lib/api.ts`, `src/features/returns/{adapters,ReturnScreen,EditReturnScreen}.tsx`, `src/features/transfers/{TransferScreen,EditTransferScreen}.tsx`, `src/features/shell/{menus,menuHelp}.ts`, `src/App.tsx`, `docs/NAVIGATION.md`.
**Tests:** `tsc --noEmit` + `cargo check` passed; full test updates deferred in `PENDING-TESTS.md` while exploring.
**Commits:** `feat/unified-returns-transfers`.
**Guide:** Returns and stock transfers lesson. **Open:** none.

## 2026-12-17 · Staff guide: Lesson 7 (Payments)

**What staff see:** **Guide → Lesson 7: Payments** with 6 step-by-step cards and 6 annotated pictures (`l07-menu.png` through `l07-adjust.png`): telling apart Utang (Charge) vs Payment ▸ Customer (money IN) vs Payment ▸ Supplier (money OUT) plus hovering **i** / **What is this?**, splitting a partial cash payment across multiple invoices oldest-first (live, no Compute button), customer check & post-dated check (PDC) with `+ Add new bank…`, paying a supplier by check with auto-filled checkbook number, fixing or deleting a saved payment, and the unified one-page Payment Adjustment screen (Add `+` / Subtract `−`, live `Balance now → after this`, search, edit and delete).
**How it works:** uses sample data (`SAMPLE BUILDERS` owing T0602 ₱795 + T0603 ₱340 paying ₱1,000; `SAMPLE STEEL AND CEMENT SUPPLY` delivery DR-1001 ₱4,500; `+₱150` late interest `INT-1`). Also fixed CSS specificity in `app.css` so `.work__list--short` keeps `Save` and `TOTAL AMOUNT` visible at 800px window height. Checked Activity Log coverage for every Payments action and logged Lesson 7's row in `docs/guide/TODO.md`.
**Where in the code:** `docs/guide/lesson-07-payments.md`, `docs/guide/README.md`, `docs/guide/TODO.md`, `docs/guide/shots/lesson-07.json`, `docs/guide/img/l07-*.png`, `scripts/guide/mock.js`, `src/styles/app.css`.
**Tests:** `GuideScreen.test.tsx` (pictures exist, links and wording checks) and full `pnpm verify` after updating modernized-screen web tests.
**Commits:** `docs/guide-lesson-7`.
**Guide:** done; cleared the Payments lines in `docs/guide/TODO.md`. **Open:** none.

## 2026-12-17 · Unified Payment Adjustment screen (Customer and Supplier)

**What staff see:** **Transaction → Payment Adjustment** now has just two clean choices (**Customer** and **Supplier**) instead of 6 nested sub-sub-items. Each opens one two-pane screen: on the left, switch **Add (+) · owes more** or **Subtract (−) · owes less**, pick the name (with live **Balance now → after this** preview), enter Date, Inv No., Reason, and Amount → **Save**; on the right, search all saved adjustments and (for encoders & admins) click any row to **Update** or **Delete** it right there.
**Where in the code:** `src/features/payments/AdjustmentScreen.tsx`, `src/features/shell/menus.ts`, `src/features/shell/menuHelp.ts`, `src/App.tsx`, `docs/NAVIGATION.md`.
**Tests:** `tsc --noEmit` passed; test updates deferred in `PENDING-TESTS.md` while exploring.
**Commits:** `feat/unified-payment-adjustment`.
**Guide:** Payments lesson. **Open:** none.

## 2026-12-17 · Plain-English info tooltips on every menu item and screen breadcrumb

**What staff see:** every old menu name stays as-is, and every menu item now has a circular **i** icon on the right — hover it to see a plain-English explanation (with a small peso example where helpful). Each open dropdown also starts with a 1-line summary of that menu, and the breadcrumb bar now shows the full path (e.g. `Home › Transaction › Payment ▸ Supplier`) with a **"What is this?"** hover chip beside it.
**Where in the code:** `src/features/shell/menuHelp.ts`, `src/features/shell/MenuBar.tsx`, `src/features/shell/menus.ts`, `src/App.tsx`, `src/styles/app.css`.
**Tests:** `tsc --noEmit` passed; full suite deferred in `PENDING-TESTS.md` while exploring.
**Commits:** `feat/plain-english-info-tooltips`.
**Guide:** helpful across all lessons. **Open:** none.

## 2026-12-17 · Auto-compute payments and statements (no Compute button)

**What staff see:** in **Transaction → Payment ▸ Customer / Supplier** and **Report → Statement of Account**, the **Compute** button is gone. In Payment, the oldest-first split in **Invoices to pay** updates live as soon as you press **Add** or type **TOTAL PAYMENT**, with a live *"Still owed"* hint for partial payments (or a red max warning if over). Statement already computed on every Add / Select all / Remove.
**Where in the code:** `src/features/payments/PaymentScreen.tsx`, `src/features/statement/StatementScreen.tsx`, `src/styles/app.css`.
**Tests:** `tsc --noEmit` passed; test updates deferred in `PENDING-TESTS.md` while exploring.
**Commits:** `feat/auto-compute-payments`.
**Guide:** Payments and Report lessons. **Open:** none.

## 2026-12-17 · Modern look across remaining unexplored screens (Payments, Returns, Transfers, Monitoring, Report, Utility)

**What staff see:**
- **Edit/Delete Payment & Edit/Delete Adjustment** (`EditPaymentScreen`, `EditAdjustmentScreen`): modern `work` card with page numbers (`Pager`), Cash/Check and Less/Plus segmented toggles, `Check only` on disabled check boxes, plain-text headers instead of read-only inputs, and no dead buttons when nothing is picked.
- **Sales Return & Purchase Return** (`ReturnScreen`): two-pane desk with saved invoices/deliveries listed on the left (found by number, customer/supplier, or item — no memorizing `Inv. Ref. No.`), items and return details on the right, `REF. NO` as text pill.
- **Stock Transfer In/Out** (`TransferScreen`): two-pane desk like Purchase Entry (Find + items left, transfer details + lines right) with plain-English note explaining stock goes UP vs DOWN.
- **Edit/Delete Return & Edit/Delete Stock Transfer** (`EditReturnScreen`, `EditTransferScreen`): modern `work` card where clicking an item opens a small modal (`Qty`, `U-Price`, `Delete Item`, `Update`), and header edits appear cleanly at top.
- **AR Ledger** (`ArLedgerScreen`): loads immediately on clicking a customer/supplier (shows Balance in the list too), explains Debit / Credit / Avail Bal. in plain words, clean `desk__totals` for Credit Limit and Total PDC.
- **Statement of Account** (`StatementScreen`): modern desk with Balance in the customer list, segmented tabs, and clean `PLEASE PAY THE AMOUNT OF` total.
- **Print Inventory / Master List, Post Beg. Inventory, Update Pricelist** (`InventoryListScreen`, `PostInventoryScreen`, `PriceListScreen`): auto-load items on open and when Stante Location or search changes (no blank screen waiting for Display), modern `work` desk card.
- **Post Customer / Supplier Balance** (`PostBalanceScreen`): modern two-pane desk explaining beginning balance in plain words.
- **Menus** (`menus.ts`): plain-English hints added on Adjustments, Stock Transfers, Returns, Expense Entry, AR Ledgers, Collected Cheque, Statement, Inventory lists, Daily Expense, Post Balance, Post Beg. Inventory, and Update Pricelist.
**How it works:** UI-only changes; zero Rust or database changes, every existing command and validation rule unchanged.
**Where in the code:** `EditPaymentScreen.tsx`, `EditAdjustmentScreen.tsx`, `ReturnScreen.tsx`, `EditReturnScreen.tsx`, `TransferScreen.tsx`, `EditTransferScreen.tsx`, `ArLedgerScreen.tsx`, `StatementScreen.tsx`, `InventoryListScreen.tsx`, `PostBalanceScreen.tsx`, `PostInventoryScreen.tsx`, `PriceListScreen.tsx`, `menus.ts`, `app.css`.
**Tests:** `tsc --noEmit` passed; full test suite (`pnpm verify` + updating any old-UI test selectors) deferred to `PENDING-TESTS.md` while exploring per user's instruction.
**Commits:** `feat/modern-unexplored`.
**Guide:** queued in `docs/guide/TODO.md` for their upcoming lessons. **Open:** update unit test selectors for modernized screens and run `pnpm verify` before documenting/releasing.

## 2026-12-17 · Payment ▸ Customer and Supplier: modern look

**What staff see:** **Transaction → Payment ▸ Customer** (and **Supplier**) now use the clean desk layout instead of the red box at bottom-left. The customer/supplier list sits on the left with Find and page numbers; everything else flows top to bottom on the right: unpaid invoices (click any row to tick, Select all / Add beside the heading) → Invoices to pay → TOTAL PAYMENT + Compute, Date, Cash / Check toggle (starts on Cash), OR Number, Bank / Check details (Check only when Cash) → Save, Exit, and TOTAL AMOUNT at the bottom. Payment ID is shown as text at the top right. Menu hints explain that Payment pays one or many invoices at once (oldest first), while Utang (Charge) shows everyone who owes.
**How it works:** same `payments_save` command and oldest-first `spread` math; clicking Save before Compute now shows "Press Compute first." instead of sitting disabled.
**Rules and checks:** unchanged (Cash / Check, OR Number required for customers, PDC when Check Date > Payment Date, `+ Add new bank…` in Bank).
**Why this way:** the user asked to keep Utang (Charge) and Payment separate, modernize Payment, and make the difference obvious in navigation.
**Where in the code:** `src/features/payments/PaymentScreen.tsx`, `src/features/payments/PaymentScreen.test.tsx`, `src/features/shell/menus.ts`, `src/styles/app.css`. No Rust changes.
**Tests:** `PaymentScreen.test.tsx` (8 tests) and `MenuBar.test.tsx` (8 tests) pass; full `pnpm verify` queued in `PENDING-TESTS.md` while exploring.
**Commits:** `feat/modern-payment`.
**Guide:** pending under Payments lesson in `docs/guide/TODO.md`. **Open:** none.

## 2026-12-17 · Guide Lesson 6: Fixing a saved invoice, and old → new dates in the Activity Log

**What staff see:** **Guide → Lesson 6: Fixing a saved invoice** now has all 7 cards with annotated pictures: finding an invoice and fixing a wrong item (4 bags → 3 bags, showing stock and balance following), taking one item off, changing Date / Customer / CASH or CHARGE / Terms, fixing the Sales Agent, changing the date of many invoices at once, deleting one invoice, and deleting many at once. Also in **Utility → Activity Log**, clicking an **Invoice dates changed** or **Purchase dates changed** line now opens the window listing every invoice/delivery with its old → new date.
**How it works:** `db::papers::set_dates` now returns `Vec<Said>` built with `Said::many` (same detail summary in the table, plus one `INV REF NO … · Date old → new` line per paper in the saved `sheet`). Lesson 6 pictures are generated from sample data via `scripts/guide/page-shot.mjs` and `scripts/guide/mock.js`.
**Rules and checks:** exact error messages copied from `db/sale_edit.rs`; every card has its **Where** line and step numbers matching its red numbers; every action taught in Lesson 6 is logged with before/after and listed in `docs/guide/TODO.md` → Activity Log, lesson by lesson.
**Where in the code:** `src-tauri/src/db/papers.rs`, `docs/guide/lesson-06-fixing-a-saved-invoice.md`, `docs/guide/shots/lesson-06.json`, `docs/guide/img/l06-*.png`, `scripts/guide/mock.js`, `docs/guide/README.md`, `docs/guide/TODO.md`, `docs/guide/lesson-04-stock-coming-in.md`.
**Tests:** `many_deliveries_get_their_right_date_or_none_does` checks the saved `sheet.lines`; `GuideScreen.test.tsx` verifies all picture links and no owner-only notes.
**Commits:** `docs/guide-lesson-6`.
**Guide:** Lesson 6 complete; Lesson 6 TODO lines cleared. **Open:** user to review Lesson 6 wording and report anything they'd say differently.

## 2026-12-17 · Delete the selected invoices or deliveries

**What staff see:** with some selected in Edit/Delete Cust. Sales Entry or Edit/Delete Purchase, the right side lists them and their total,
with nothing to edit; a click on another line selects it too. **Delete selected** opens a red warning: "Warning: this can't be undone.
3 invoices (₱3,885.00 in all) will be deleted for good. Every item goes back to stock." No has the cursor, so Enter never deletes.
**Rules:** encoder and admin, at most 500, all or none. One with a payment or a return: "Nothing was deleted. These have a payment or a
return: INV REF NO …". A delivery whose items were already sold is refused too. Nothing can be selected while the open one is half changed.
**How it works:** the same steps as Delete All, for each, in one transaction. Each gets its own Activity Log line with its items.
**Where in the code:** `db/papers.rs` (`ids`, `delete_many`), `delete_in` in `db/sale_edit.rs` and `db/purchase_edit.rs`, `papers_delete`,
`PaperDeleteDialog.tsx`, `PaperFinder.tsx` (`ChosenPapers`). No migration.
**Tests:** none deleted when one can't be, stock, the warning, refused = still selected, the right side.
**Commits:** `feat: delete many selected invoices at once` (feat/delete-selected).
**Guide:** Lesson 6 card 3. **Open:** nothing.

## 2026-12-17 · Activity Log: click a line to see before and after

**What staff see (admin):** click a line, for example "Invoice item changed": who, when, then Qty **4 → 3**, Amount ₱1,060.00 → ₱795.00,
Invoice Total, and under it what did not change (Price, Customer). A saved or deleted invoice, delivery, return or transfer lists its items.
**How it works:** each action reads the thing before and after it and saves every box with the line (`activity.sheet`, JSON), so it
still shows what a deleted invoice had. Never a password.
**Older lines** were written without it. They show their text, and the stock and price changes of the 2 seconds before the line by the same staff.
They don't guess a before.
**Rules:** admin only, like the log. A window lists at most 500 lines ("and 12 more").
**Why this way:** "INV REF NO 990002" alone doesn't say what was changed or what it was before.
**Where in the code:** migration v34; `domain/activity.rs` (`Sheet`, `Said`, `Look::added / gone / changed`), `db/activity.rs` (`one`,
`lines_sql`), `commands/auth.rs` (`note`), `src/features/activity/ActivityDialog.tsx`.
**Tests:** every box before and after, an older line, the window, every `Thing` and its items read.
**Commits:** `feat: click an activity to see what changed` (feat/activity-details).
**Guide:** the Utility lesson. **Open:** nothing.

## 2026-12-17 · Sales Agent fills in by itself

**What staff see:** nothing to pick. ana logs on and saves invoice T0602: its Sales Agent is ana. A sale from a tablet takes the
name logged on there. Edit/Delete Cust. Sales Entry can still correct it, from a list of current staff only.
**Rules:** old sales are not touched: without an agent they say "Not recorded". View Customer Sales-Agent lists **Staff now**, then
**Only on old sales**, so past sales can still be looked up.
**Why this way:** the box always said (none) and its list held every name ever typed in the old program, mistakes included.
**Fixed with it:** Stock Movement's Agent column was always empty; it shows the sale's agent now.
**Where in the code:** `db/sales.rs` (`checkout`, `People.staff`), `db/stock.rs` (`moves`), `EditSalesScreen.tsx`,
`ViewSalesEntryScreen.tsx`. No migration.
**Tests:** set on checkout and from a tablet, shown in the ledger, old names not offered, the two groups.
**Commits:** `feat: fill in the sales agent by itself` (feat/automatic-sales-agent).
**Guide:** Lesson 6 when the section is written; View Customer Sales-Agent in the Monitoring lesson. **Open:** commission (PLAN question 16).

## 2026-12-17 · Change the date of many invoices or deliveries at once

**What staff see:** Edit/Delete Cust. Sales Entry and Edit/Delete Purchase have a box on the left of each line. Ticking some (a run
with Shift+click, Shift+↓ or ↑, Space, the box on top for the page) shows "3 invoices selected", **Change date** and **Clear**.
**How it works:** the old PC's clock was often wrong. With a clock 3 days behind, Dec 7, 9 and 11 are really Dec 10, 12 and 14: select
them, type Dec 10 for the first day, and **Keep the days apart** moves all by 3 days. **All on the same day** gives one date to all.
"Are you sure?" shows the old and new dates before anything changes; No goes back with the date still typed (added the same day).
The time of day stays. Selected ones stay selected on other pages and after another Find. Only the date changes; due dates follow.
**Rules and checks:** encoder and admin. All or none. "The date can't be in the future."; "The last one would be …, a day still to
come."; "At most 500 at a time: select fewer."; "INV REF NO … was deleted. Nothing was changed: select again."
**Why this way:** one by one takes days for a wrong week. The real cleanup still moves every date by the clock's offset in the import
script (PLAN → Phase 2); this is for what is left over, and for the store to do itself.
**Fixed with it:** a delivery's new date left its old date in Stock Movement. The Activity Log now shows old → new dates.
**Where in the code:** `db/papers.rs` (`set_dates`, `date_stock_lines`), `commands/papers.rs`, `src/components/PaperFinder.tsx`,
`PaperDateDialog.tsx`. No migration.
**Tests:** all or none, due dates and stock lines, every way to select, both ways to move, refused.
**Commits:** `feat: change the date of many invoices at once` (feat/change-many-dates).
**Guide:** Lesson 6 (cards 1 and 2), Lesson 4 card 8. **Open:** the rest of Lesson 6 after the section is explored.

## 2026-12-17 · Activity Log: every staff action, and a screen to find it

**What staff see:** Utility → Activity Log (admin) is a new screen: Find, All staff, All kinds of work, the days (Last 7 days
first), page numbers, a title for each day, then the time, who, what and details. Print and Download CSV give what the filters show.
**How it works:** before a change the program looks at the thing, after it looks again, and writes only what is different. Example:
N-001 from ₱75.00 to ₱80.00 → "Price changed · N-001 SAMPLE NAILS · Cash Price ₱75.00 → ₱80.00". Deleted things keep their name,
quantity and amount in the line. Saved with nothing different = no line.
**New in the log:** customers and suppliers, deliveries (and the new selling price on one), expenses, stock transfers, adjustments
added, return edits, banks, shelves, categories and expense descriptions added or deleted, invoice booklets, data exported, closing
the program, a tablet's log off. A new Level and a new password have their own lines; the password is never written.
**Rules and checks:** admin only, also in Rust. "Nothing found. Try more days, or All staff." "The second date must be the same day
or later." Print stops at 2,000 lines and says to use Download CSV. Nothing in the log can be edited.
**Why this way:** lines said "#12" or only "Item saved", which tells the admin nothing. A test now fails for any new command that
changes data without a line, so it can't be forgotten again. Older lines keep their old words.
**Where in the code:** `domain/activity.rs` (names by kind of work, old → new, the test), `db/activity.rs` (pages, CSV, `look`),
`commands/auth.rs` (`note`, `note_change`), every `commands/*.rs` that changes data, `src/features/activity/`. No migration.
**Tests:** filters and pages, old → new, every table readable, level and password lines without the password, a line whose text reads
the database doesn't freeze the program, the screen's filters, pages, errors and CSV.
**Commits:** `feat: record every staff action in the activity log` (feat/activity-log).
**Guide:** `docs/guide/TODO.md` → Activity Log, lesson by lesson. **Open:** none.

## 2026-12-17 · Guide: Open in web, old Part 1 removed

**What staff see:** Guide → **Open in web** (top of the list on the left) opens all lessons as one page in the web browser. Part 1 is gone.
**How it works:** the app puts the lessons, the pictures and its own styles in one page, Rust saves it in the app's cache folder
(always the same file) and opens it. No internet needed; light or dark follows the app. **Mark as done** stays in the app only.
**Rules and checks:** "Couldn't open the web browser. Read the guide here instead." if there is none.
**Why this way:** a page on the internet would need a connection and could show another version than the one installed.
**Fixed with it:** steps that go on after a picture restarted at 1, so they didn't match the red numbers. They now go on counting.
**Where in the code:** `src/features/guide/webGuide.tsx`, `markdown.tsx` (`start`), `commands/guide.rs`; CSP `connect-src 'self'` (RULES §5).
**Tests:** `GuideScreen.test.tsx`. **Commits:** `feat: open the guide in the web browser` (feat/guide-in-browser).
**Guide:** Lesson 1, card 7. **Open:** "Export all data" and the full Stock Movement steps were only in Part 1: they come back in the
Settings and Monitoring lessons (`docs/guide/TODO.md`).

## 2026-12-16 · Guide Lesson 5: Selling

**What staff see:** Guide → Lesson 5: Selling, 12 cards: paid now (GCash), the slip, pay later (utang), other terms, Utang (Charge), Home's
reminder, discounts, another price, Price history, another day's invoice, and the messages when it won't save. Lesson 1 shows Utang to collect on Home.
Part 1 keeps only Stock Movement, "Same item?" and Export all data; its selling pages are now in the lesson.
Also fixed: Uprc showed "₱265.0" cut off in Customer Query Details, and "Terms 30 Days" broke into two lines beside its pencil.
2026-12-17, after the user's review: cards in lessons 2 to 5 say **Where** they happen (card 4 sent them to Utang (Charge) instead of Customer
Sales Entry), and the page numbers of Utang (Charge) moved beside Find, where the bottom bar can't cover them.
**How it works:** pictures come from `docs/guide/shots/lesson-05.json` with made-up answers in `scripts/guide/mock.js`.
**Why this way:** CHARGE is always said with "pay later (utang)", and INV REF NO / REF NO. are explained side by side: both confused the user.
**Where in the code:** `docs/guide/lesson-05-selling.md`, `BillingScreen.tsx` (`CellInput`), `app.css` (`qtybox`).
**Tests:** the guide test (every picture exists); the tests left from the utang, terms and discount work were written the same day.
**Commits:** `docs: add the Selling lesson to the guide` (docs/lesson-05-selling).
**Guide:** done. **Open:** the user's review of the lesson.

## 2026-12-16 · Discount, spelled out, with a real button

**What staff see:** Customer Sales Entry says Discount instead of Disc everywhere; **+ Add discount** under TOTAL DUE, which then reads
"Discount ₱10.00 · Change" in red beside the Subtotal.
**How it works, rules:** unchanged. **Why this way:** the user could not find it: it looked like text.
**Where in the code:** `BillingScreen.tsx`, `QtyBox.tsx`, `PriceEditBox.tsx`, `InvoiceDiscountBox.tsx`.
**Tests:** `BillingScreen.test.tsx`, `InvoiceDiscountBox.test.tsx`. **Commits:** `fix: make the invoice discount easy to find` (fix/discount-button).
**Guide:** a TODO line for the Selling lesson. **Open:** nothing.

## 2026-12-16 · Other terms prices are remembered for the item

**What staff see:** Qty box → Select Price lists the item's saved terms prices under Terms 60 Days, each with a pencil (change, Remove).
**How it works:** made-up example: SAMPLE CEMENT, Other terms, 12 days, ₱275.00 → Save price (or Accept) → next sale "Terms 12 Days ₱275.00"
is one click. The same days typed again replace the price. Old invoices keep theirs.
**Rules and checks:** one price per number of days, 1 to 365; 30 and 60 use their own lines. Encoders and the admin save; a cashier's price,
or one on an earlier Date, is for that invoice only. Saved prices still go on the invoice as an override ("Terms 12 days").
**Why this way:** the user: a term typed before should be there next time, and can be edited.
**Where in the code:** migration v33 (`item_terms`), `db/item_terms.rs`, `commands/item_terms.rs`, `QtyBox.tsx`. Changes are in the
Activity Log, not in Price history.
**Tests:** `QtyBox.test.tsx`, `BillingScreen.test.tsx`, `db/item_terms.rs`, `ChargesScreen.test.tsx`, `db/charges.rs`.
**Commits:** `feat: remember the terms prices of each item` (feat/saved-terms).
**Guide:** the TODO line of the entry below covers it.
**Open:** nothing.

## 2026-12-16 · Terms prices in the Qty box turn the invoice to CHARGE

**What staff see:** Customer Sales Entry → Qty box → Select Price: a pencil (or **Set price**) on Terms 30 / 60 Days, and **Other terms**
with Days to pay or a Due date, and the Price for these terms (the same as Price on the left). A line says "The invoice becomes CHARGE (pay later), due Jan 30, 2027."
**How it works:** made-up example: SAMPLE CEMENT is ₱265.00 cash; Other terms, 45 days, ₱280.00 → Accept → INV TYPE CHARGE, TERMS
45_DAYS; only the CUSTOMER is left to type. The due date counts from the invoice's Date.
**Rules and checks:** 1 to 365 days. The pencil saves the item's price for good (Price history); encoders and the admin, today's Date only.
An Other terms price is for this invoice, kept as an override with the reason "Terms 45 days", so a cashier needs a supervisor. One
invoice has one TERMS: the last terms price picked sets it, and it can still be changed in TERMS. Retail Price never changes INV TYPE.
**Why this way:** the user: a price of ₱0.00 led nowhere, and choosing terms should fill in CHARGE and TERMS by itself.
**Where in the code:** `QtyBox.tsx`, `GridPriceBox.tsx`, `BillingScreen.tsx` (`accept`, `priceSaved`), `lib/terms.ts`, `db/prices.rs` (`set_one`).
**Tests:** `QtyBox.test.tsx`, `BillingScreen.test.tsx`, `db/item_terms.rs`, `ChargesScreen.test.tsx`, `db/charges.rs`.
**Commits:** `feat: choose terms by days or due date when selling` (feat/other-terms).
**Guide:** a TODO line for the Selling lesson.
**Open:** nothing.

## 2026-12-16 · Utang (Charge): who owes, mark it paid, and a reminder on Home

**What staff see:** Transaction → Utang (Charge) lists every CHARGE invoice: Not paid, Late or Paid. **Mark as paid** on the row. Home
has **Utang to collect**: late, or due in the next 7 days, with the same button.
**How it works:** made-up example: SAMPLE BUILDERS owes ₱570.00 on invoice 1002. Mark as paid → 570.00 is typed already → it moves to
Paid. Type 200 instead and ₱370.00 stays owed. It saves a normal payment, so the AR Ledger and Avail. Balance follow.
**Rules and checks:** "Type how much they paid.", "They only owe …". Due = the invoice date plus the days in TERMS (DATED_CHK: the same
day). Late = due before today. Home leaves out what is more than a year late; those stay under Late. Payment adjustments and beginning
balances are not invoices, so they are not here. OR Number may be empty here; Payment ▸ Customer still asks for it.
**Why this way:** the user: paying through Payment ▸ Customer takes too many steps and nothing says who is late. That screen stays, for
one payment over many invoices.
**Where in the code:** `db/charges.rs`, `commands/charges.rs`, `ChargesScreen.tsx`, `MarkPaidDialog.tsx`, `due.ts`, `UtangPanel.tsx`;
`domain/payments.rs` (OR Number optional).
**Tests:** `QtyBox.test.tsx`, `BillingScreen.test.tsx`, `db/item_terms.rs`, `ChargesScreen.test.tsx`, `db/charges.rs`.
**Commits:** `feat: list who owes and mark it paid` (feat/utang-list).
**Guide:** a TODO line for the Selling and Payment lessons.
**Open:** many old invoices show as unpaid because the old data has few payments: ask the owner which are really unpaid.

## 2026-12-16 · Find a past invoice or delivery by item; Edit/Delete Sales: modern look

**What staff see:** Edit/Delete Cust. Sales Entry and Edit/Delete Purchase list the saved papers on the left, newest first. One Find box
takes the Ref. Invoice Number, the customer / supplier or an item. Purchase Entry says "Last saved: DR-1000" under Inv Ref No.
**How it works:** made-up example: type "cement" → every invoice with cement, each showing "SAMPLE CEMENT 40KG · 3 bag + 1 more"; click one.
Enter opens the paper with exactly that number, else the first in the list. Remarks is Paid / Unpaid, from the Balance.
**Rules and checks:** edits are unchanged. A CHARGE invoice for a name not in the list offers "+ Add customer". "Nothing found for "…"."
Last saved = the last one typed in, not the newest date.
**Why this way:** the user: nobody should have to memorize a Ref. Invoice Number. One box instead of one per kind.
**Where in the code:** `db/papers.rs` (`page`, `balance`, `last_ref`), `commands/papers.rs`, `PaperFinder.tsx` (the list and `useBalance`),
`EditSalesScreen.tsx`, `EditPurchaseScreen.tsx`, `PurchaseScreen.tsx`. Items are found through `products` and the line indexes, not by
reading every sold line: under half a second on the real-size database.
**Tests:** `db::papers`, `EditSalesScreen.test.tsx`, `EditPurchaseScreen.test.tsx`, `PurchaseScreen.test.tsx`.
**Commits:** feat: find past invoices by customer or item.
**Guide:** lesson 4 sections 4 and 8; the Sales side is a line in docs/guide/TODO.md.
**Open:** Add Item in Edit/Delete Sales; the same Find for returns and payments.

## 2026-12-16 · Edit/Delete Purchase: modern look

**What staff see:** Transaction → Edit/Delete Purchase. Saved deliveries on the left, newest first; the picked one on the right. Clicking
an item opens a small box with Update and Delete Item. The delivery's own Update and Cancel show only after something there changes.
**How it works:** made-up example: click DR-1001, click the cement, Qty 20 → 18, Update, Yes: ₱5,000.00 becomes ₱4,500.00 and 2
bags come back out of stock. Balance is the total less payments and returns; 0.00 for CASH or when paid.
**Rules and checks:** unchanged, all in Rust. New on screen: "Change the Qty, U-Price or Freight first.", "Type the supplier's INV REF NO,
or click a delivery in the list.", "Press Update to keep the change, or Cancel, before going to another one." No in the question goes back
to the item with what was typed.
**Why this way:** the old screen opened only by a number people had to remember, and had two Update buttons, most of it gray.
**Where in the code:** `EditPurchaseScreen.tsx`; the list and Balance are in the entry above; `.lineedit` in `app.css`.
**Tests:** `EditPurchaseScreen.test.tsx`: picking from the list, one supplier, Balance, what to do first, No keeps what was typed.
**Commits:** 71cbfed feat: modern look for edit/delete purchase.
**Guide:** lesson 4 section 8.
**Open:** nothing. The list became one shared Find list the same day (entry above).

## 2026-12-16 · Who changed the stock, in Stock Movement

**What staff see:** Monitoring → Stock Movement. A count says "Stock counted by Sample Ben" under Customer / Supplier, Add stock says
"Stock added by …", a NaN item that a delivery started from 0 says "Started from 0 (was NaN) by …", and the username is under Encoder
(deliveries too). The graph shows the customer, supplier or staff under the date; pointing at a step shows the type, the Inv. No., the
quantity and the Avail Bal.
**How it works:** made-up example: Ben types 70 in Stock on Hand → the line "Stock counted by Sample Ben", +70, Avail Bal. 70.
**Rules and checks:** the name is the staff logged on, kept in the same transaction as the stock. Older lines say only "Stock counted".
When an item has many steps, only some have room for a name; the last one always shows.
**Why this way:** the user asked who updated the count, and whose delivery or sale each step of the graph is. One column on
`stock_moves` filled at the end of the transaction, so no stock function needs a new parameter.
**Where in the code:** migration v32 (`stock_moves.encoder`); `db::products::{last_move, sign_moves}`, used by `save_by`, `change_stock_by`,
`beg_inventory::post_by`, `purchases::save`; `domain::stock::staff_line`; `db::stock::moves`; `StockChart.tsx`.
**Tests:** who saved a count, Add stock, a posted count and a delivery; the words of each; long names; the details of a step.
**Commits:** a6845b3 feat: show who changed the stock in stock movement.
**Guide:** lesson 4 section 5; the rest is a line in docs/guide/TODO.md.
**Open:** transfers, returns and edits of a saved invoice don't keep a name yet.

## 2026-12-16 · Purchase Entry starts with CASH

**What staff see:** Transaction → Purchase Entry: Inv Type starts with **CASH**, "Paid now" under it. Press CHARGE: "Pay the supplier
later (utang)". In Customer Sales Entry and the two Edit screens the list says **CASH (paid now)** and **CHARGE (pay later)**.
**How it works:** made-up example: 20 bags at ₱250 = ₱5,000. CASH: the shop paid the ₱5,000 today, nothing is owed. CHARGE with Terms
30: the shop owes the supplier ₱5,000, due in 30 days, until it is paid in Transaction → Payment → Supplier.
**Rules and checks:** same as before; CHARGE needs Terms of 1 day or more. After a save it starts with CASH and Terms 30 again.
**Why this way:** the user asked for it, and the word CHARGE alone did not say what it does. The old word stays; its meaning is beside it.
**Where in the code:** `PurchaseScreen.tsx`, `BillingScreen.tsx`, `EditSalesScreen.tsx`, `EditPurchaseScreen.tsx`.
**Tests:** `PurchaseScreen.test.tsx`: starts with CASH, CHARGE is saved with its Terms, CASH again after a save.
**Commits:** (this commit) feat: start purchase entry with cash and say what charge means.
**Guide:** a new line in docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-16 · Price history in Stock Movement

**What staff see:** Monitoring → Stock Movement → click an item → **Price history**, above its lines at the right. Same window as in
Product Entry. Close it and the lines are still there. It works from the blue link in Customer Sales Entry too.
**Why this way:** the user asked for it: what came in and what it cost are looked up together. It sits with the item's lines and
shows only once an item is picked, so it is never a dead button.
**Where in the code:** `StockMovementScreen.tsx`, `PriceHistoryDialog.tsx`; `db::stock::LedgerItem` now carries the item's two prices.
**Tests:** `StockMovementScreen.test.tsx`: not there before an item is picked, opens for that item, closing keeps the lines.
**Commits:** (this commit) feat: open price history from stock movement.
**Guide:** in the NaN line of docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-16 · NaN counts as 0 when stock comes in

**What staff see:** an item with Stock on Hand NaN gets a number as soon as some of it comes in. Receive 2 → it shows 2. Before, it
stayed NaN until someone typed a count.
**How it works:** made-up example: a wrench shows NaN, and the old data hid −1 under it. A delivery of 2: first a Count line "NaN counted
as 0" (+1, balance 0), then the delivery (+2, balance 2). Stock on Hand = 2, and the lines add up to it.
**Rules and checks:** the same for Purchase Entry, Add stock, Stock Transfer - Delivery Item In and Sales Return. A sale, Item Out or a
Purchase Return doesn't do it: what leaves says nothing about what is left, so the item stays NaN and can still be sold. Once it has a
number, the counter checks it: with 2 on hand, 5 can't be sold. If more were on the shelf, type the real count (Product Entry → Edit).
**Why this way:** the user: "NaN should be considered 0". The other way (leave NaN until counted) hid what was just received.
**Where in the code:** `db::products::start_at_zero`, called by `purchases`, `expenses`, `transfers`, `sales_returns` and `change_stock`, in
the same transaction, dated like the paper. `StockDialog.tsx` and the Qty box say so before saving. No migration.
**Tests:** a delivery (also the same item on two lines), Add stock, Item In and Out, a return; the lines add up to Stock on Hand.
**Commits:** (this commit) fix: count NaN stock as 0 when stock comes in.
**Guide:** lesson 3 section 5, and a new line in docs/guide/TODO.md.
**Open:** items received before this fix still show NaN until the next delivery or a count.

## 2026-12-16 · Purchase Entry: modern look

**What staff see:** Transaction → Purchase Entry. Left: **Find**, the stock list and its pages. Right: the delivery being typed:
its boxes, its lines, Total Due, Total FR, and Save, Refresh, Close. Before, the list was on top and the form below it, and on a
1280 × 800 screen Supplier and SAVE were out of view.
**How it works:** made-up example: type "cement" in Find, Enter → Qty box → Accept → the cursor is back in Find with the text
picked, so the next item can be typed right away. Wrong Qty? Click the line, change it, Accept; or **Remove Detail** there.
**Rules and checks:** same rules and questions as before. What is missing is told under its box with the cursor there: "Type the
supplier's invoice or DR number.", "Type the Terms of this CHARGE delivery in days.", "Choose the Supplier from the list (or press
+ Add supplier)." Enter in Find waits until the list answers what is typed, so it never opens an item of the search before.
**Why this way:** the user asked for `/modernize-ui` here. Side by side keeps the item and the paper both in sight. Long names go on
to a second line, not cut with "…", because the size is often the last word. Remove Detail moved into the line's box, beside what it
removes; changing a line is new (it was remove and type again).
**Where in the code:** `PurchaseScreen.tsx`; `app.css` → `page--desk`, `work--fill`, `work__body--desk`, `work__list--dense` (shared, for
the next screens with a list and a paper). Nothing in Rust.
**Tests:** `PurchaseScreen.test.tsx`: change and remove a line, Refresh, Enter in Find, the missing box, CASH.
**Commits:** (this commit) feat: modern look for purchase entry.
**Guide:** a new line in docs/guide/TODO.md.
**Open:** Edit/Delete Purchase still has the old look.

## 2026-12-16 · Page numbers under long lists

**What staff see:** under every long list: "1–50 of 4,210" and ‹ 1 2 3 4 5 … 85 ›. Press a number to go there. The list starts at its
first row again. In Stock Transfer it stays in view at the bottom of the list (it was under the last row).
**How it works:** 4,210 items, 50 a page = 85 pages. At most seven places show: the first, the last and the ones around this page.
**Why this way:** the user: "improve the pagination ui". Five screens had their own copy of Previous / Next; all use one now.
**Where in the code:** `src/components/Pager.tsx`; used in Payment, AR Ledger, Statement of Account, Stock Transfer, Post Balance too.
**Tests:** `Pager.test.tsx`: which numbers show, going to a page, the ends.
**Commits:** 769f353 feat: page numbers under long lists.
**Guide:** a new line in docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-16 · Purchase Entry: Select Selling Price and Price history in the Qty box

**What staff see:** Transaction → Purchase Entry → click an item. The box now looks like the sales one: Qty, Price, Selling Price,
Freight and Total on the left; **Select Selling Price** on the right (**Same Retail Price** or **New price**); **Price history** at
the top right. Under Price: "Was ₱240.00, up ₱15.00". Beside the choices: "You earn ₱10.00 per bag".
**How it works:** made-up example: cement cost ₱240 and sells for ₱265. The supplier now asks ₱270: "You lose ₱5.00 per bag: it
sells below what you pay." Type 295 in Selling Price → New price is picked → "You earn ₱25.00 per bag". On SAVE the item costs ₱270
and sells for ₱295 from then on; old sales keep their price.
**Rules and checks:** a new price must be above 0 ("Type the new Selling Price (above 0)."). Selling at or below the cost is shown
in red but allowed. Freight isn't taken off what is earned. The same item on a second line starts with the Selling Price already
typed, because one delivery can't give an item two Selling Prices.
**Why this way:** the user: prices change between deliveries, so show the old one and let them change it right there, like the sales
Qty box. Selling Price could be typed before too, but nothing said so. Only the Retail Price is set here; Terms 30 / 60 Days stay
in Product Entry.
**Where in the code:** `src/features/purchases/PurchaseScreen.tsx` (`QtyBox`), `PriceHistoryDialog.tsx` (shared). Nothing in Rust.
**Tests:** `PurchaseScreen.test.tsx`: keep or change the price, what is earned or lost, history keeps what was typed, second line.
**Commits:** 39edfb9 feat: set a new selling price when a delivery arrives.
**Guide:** a new line in docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-15 · Guide: Lesson 3 Setup, before the first sale

**What staff see:** **Guide** → **Lesson 3: Setup, before the first sale** (encoder or admin), thirteen cards: what is needed first, add an
item, which price is which, find and change, NaN, delete and bring back, board foot, customer, supplier, shelves and
categories, Expense Description, the two bank lists, Invoice Control. Two old hints are fixed: Add stock names Transaction → Purchase Entry (it named
a menu that is gone), and Other prices says which price is for Terms 30 Days and Terms 60 Days.
**How it works:** made-up example: TEST CEMENT costs ₱240, sells for ₱265, 50 bags. Only the item must exist before a first sale;
a customer only for a CHARGE sale; the other lists can mostly be added while working.
**Rules and checks:** checked in the code before writing: who may save what, the Credit Limit doesn't stop a sale, Price B isn't
offered in Select Price, Invoice Control only warns and never with an empty list.
**Why this way:** the user finished this section of the explore guide. The bank card starts with who writes the check and the pad
card with the paper pad, the explanations that worked in chat; board foot is explained before its boxes.
**Where in the code:** `docs/guide/lesson-03-setup.md`, `docs/guide/shots/lesson-03.json`, `scripts/guide/mock.js`,
`ProductForm.tsx`, `StockDialog.tsx`.
**Tests:** `GuideScreen.test.tsx` (every picture exists, no notes for the owner).
**Commits:** 449b42c docs: guide lesson 3, setup before the first sale; (this commit) docs: cover every setup page in guide lesson 3.
**Guide:** its lines are cleared from docs/guide/TODO.md.
**Open:** the user still has to say which wording isn't how they'd explain it.

## 2026-12-15 · Product Entry: Delete forever

**What staff see:** Product Entry → tick **Show hidden** → click a hidden item → **Delete forever** (the admin only), beside
Bring back. It asks "It can't be brought back." Then: "TEST CEMENT was deleted forever."
**How it works:** made-up example: TEST CEMENT was added twice by mistake and never sold. Delete hides it, Delete forever erases
it with its price history and counts. Its Stock Code can be used again.
**Rules and checks:** hidden first. Refused when the item was ever on a sale, purchase, expense, return or stock transfer, even
one deleted since: "TEST CEMENT was already used (sold, bought, returned or moved), so it can't be deleted forever. It stays
hidden, and old invoices still show it." The Activity Log keeps who deleted it.
**Why this way:** the user: "no option for totally delete". Erasing a used item would leave old invoices and reports pointing at
nothing, so only mistakes can go. Hiding stays the normal Delete.
**Where in the code:** `db/products.rs` (`delete_forever`) → `commands/catalog.rs` (`product_delete_forever`, admin in
`domain/access.rs`) → `ProductsScreen.tsx`. No migration.
**Tests:** Rust: not hidden, never used, used by a sale; screen: the question, refused, done, encoder isn't offered it.
**Commits:** 79eb29f feat: delete a hidden item that was never used for good.
**Guide:** a new line in docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-15 · Price by board foot for every lumber category

**What staff see:** Product Entry → Add New → Category GOOD LUMBER or COCO LUMBER: **Price by board foot** shows, ticked, with
Thickness, Width, Length and Cash Price per board foot. Before, only a category named exactly "Lumber" had it.
**How it works:** 2 in × 4 in × 10 ft ÷ 12 = 6.67 board feet × ₱55.00 = ₱366.85 a piece.
**Rules and checks:** any category with the word "lumber" in its name. Untick it for lumber sold with Um bd ft or at a set price
per piece. Items already saved don't change: editing one shows the box unticked.
**Why this way:** the store splits its lumber into two categories and has nothing in "Lumber", so the boxes never showed (the
user: "I also dont see lumber category"). A word in the name needs no new setting.
**Where in the code:** `isLumberCategory` in `src/features/products/ProductForm.tsx`.
**Tests:** both names show the boxes; PLYWOOD doesn't.
**Commits:** de8cb3d fix: offer price by board foot in every lumber category.
**Guide:** a new line in docs/guide/TODO.md.
**Open:** the app's own starting categories with no items (Lumber, Plywood & Boards…) are still in the list beside the store's.

## 2026-12-15 · "Price includes VAT" always starts ticked

**What staff see:** Product Entry → Add New: **Price includes VAT (12%)** is ticked every time.
**How it works:** made-up example: one item is saved at ₱100.00 without VAT (customers pay ₱112.00). The next new item starts
ticked again: ₱100.00 typed there means customers pay ₱100.00.
**Rules and checks:** it can still be unticked for one item. Editing shows the tick the way that item was typed.
**Why this way:** the store is VAT-registered (the user). Before, a new item copied the last saved one, so one item typed
without VAT would quietly add 12% to the next ones.
**Where in the code:** `src/features/products/ProductForm.tsx`.
**Tests:** after saving one unticked, the next new item is ticked.
**Commits:** 775568e fix: start new items with price includes VAT ticked.
**Guide:** a new line in docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-15 · An item needs its Stock Code, Description, Um and Unit Price

**What staff see:** in the item window (Product Entry → Add New / Edit, Utility → New Item, "+ Add new item"), Save with an
empty box turns that box red and says what to type under it. Every empty box shows at once; the cursor goes to the first.
**How it works:** made-up example: TEST CEMENT is edited and its Unit Price erased. Save: "Type the Unit Price: what one costs
the store." Nothing is saved until it is typed. Before, it was saved with a cost of 0, so its whole price counted as profit.
**Rules and checks:** required: Category, Stock Code, Description, Um, Cash Price, Unit Price (0 counts as empty). Letters in
Unit Price were quietly saved as 0; now they are refused. Um of a new item starts at "Choose the Um" (it used to be "pc", so a
bag of cement could be saved as pc by not looking). Rust checks the same: "Stock Code / Description / Um / Unit Price is required."
**Why this way:** the user's rule. Before, only the browser's own small note guarded Description and the code. The label "Item
code" is now **Stock Code**, as in the list and the old program.
**Where in the code:** `domain/products.rs` (`validate`), `src/features/products/ProductForm.tsx`. Settings → Store name had the
same browser note; it now shows our message too.
**Tests:** each box refused when empty (Rust and screen), all messages at once, the cursor, the message goes away when typing.
**Commits:** a1a871f fix: refuse to save an item with empty boxes.
**Guide:** a new line in docs/guide/TODO.md.
**Open:** items from the old system without a Unit Price keep working; they ask for it only when they are edited.

## 2026-12-15 · Setup lists: Add New and the pencil open a small window

**What staff see:** Setup → Bank Name - Supplier / - Customer, Setup Location, Expense Description: **Add New** and the pencil
open a small window in the middle. The list behind it doesn't move. "MEALS was saved." shows in the title row, beside Exit.
**How it works:** the same boxes, buttons and messages as before, now in the window. Save closes it; a mistake ("Type the
Description.", a name already in the list) shows under the box and the window stays open.
**Rules and checks:** Esc, Cancel or a click outside closes it; when something was typed it asks "Leave without saving?" first,
and Keep working brings the window back as it was. Delete / Remove still asks.
**Why this way:** the form opened inside the page and pushed the list down; the user: "it is a pop up, not make the ui bad".
The pencil had the same problem, so it changed too. Save of a new one used to keep the form open for the next; a window that
stays after Save looks like nothing happened, so it closes.
**Where in the code:** `src/features/setup/SetupListPanel.tsx` (shared by all four), `SetupListScreen.tsx` (the message),
`app.css` (`page__done`, `dialog__remove`). No Rust change.
**Tests:** `SetupListScreen.test.tsx`: both open a window, Save closes it, the question takes its place, a refused delete comes back to it.
**Commits:** 756a02d feat: open add and edit in a pop-up in the setup lists.
**Guide:** the Setup lists line in docs/guide/TODO.md (changed).
**Open:** nothing.

## 2026-12-15 · Boxes open right away, everywhere

**What staff see:** no screen waits for New, Start or Edit any more. Payment Adjustment + / - and Invoice Control: type at
once. Edit/Delete Cust. Sales Entry, Purchase, Payment, Adjustment, Stock Transfer, Sales and Purchase Return: click a row, type
over it, **Update**. A box is something to type in; plain text is only shown; gray is off for now.
**How it works:** made-up example: INV REF NO T0002 has 3 bags. Click the line, type 2 in Qty, Update: "1 BAG goes back to
stock." The first key typed starts the change; Update saves it, Cancel puts the old values back.
**Rules and checks:** one change at a time: while an item is being changed the invoice's own row is gray, and the other way
round. Clicking another row then says "Press Update to keep the change, or Cancel, before going to another one." (it did
nothing before). Every question, refusal and rule from Rust is the same.
**Why this way:** the user, on Expense Entry: "first of all it isn't editable", and that they keep finding the same issue. The
lock came from the old program; Update and its question already protect the record.
**Where in the code:** `AdjustmentScreen`, `InvoiceControlScreen`, `EditSalesScreen`, `EditPurchaseScreen`, `EditPaymentScreen`,
`EditAdjustmentScreen`, `EditTransferScreen`, `EditReturnScreen`; `.input[readonly]` in `app.css`; rule in `docs/RULES.md` §6.
Fixed on the way: Cancel in Edit Sales and Edit Purchase left the typed numbers in the boxes; Purchase Entry couldn't scroll to
SUPPLIER in a short window; Edit/Delete Payment and Adjustment sat against the window's edge.
**Tests:** each screen's own test now types without Edit; `EditAdjustmentScreen.test.tsx`: the message and Cancel.
**Commits:** 243b44d feat: type in a picked row right away, without Edit first.
**Guide:** line added to docs/guide/TODO.md.
**Open:** Add Item, Remarks and Balance in Edit Sales / Edit Purchase are still "Soon".

## 2026-12-15 · Add it where you are, no trip to Setup

**What staff see:** Transaction → Expense Entry: new look, open right away, and the last choice in **Expense for** is **+ Add
new expense…**. Purchase Entry: **+ Add supplier** and **+ Add new item**. Customer Sales Entry and Stock Transfer: **+ Add new
item** beside Search. Payment Adjustment, Utility → Post Customer / Supplier Balance: **+ Add customer / supplier**.
**How it works:** made-up example: a delivery from TEST DEPOT, a supplier not in the list. Type the name, + Add supplier, its
address, Add supplier: it is picked and the delivery typed so far is still there. A new item opens the Product Entry form with
the searched words as its Description, then its Qty box.
**Rules and checks:** a name already in the list is picked, not added twice. Expense, supplier, customer: every staff. Item:
encoders and the admin, as in Product Entry; a cashier reads "A new item? An encoder or the admin adds it." On a delivery the
form says to leave Stock on Hand empty, because the delivery adds its Qty.
**Why this way:** the user: "I don't want users to go to the setup and log something so they can choose the way they want."
Banks had the same problem earlier the same day, so this time every list in the app was checked. Customer Sales Entry already
adds a new customer by itself on SAVE.
**Where in the code:** `components/AddSelect.tsx` (also behind `BankSelect`), `features/parties/AddPartyDialog.tsx`,
`features/products/AddItem.tsx`, `VoucherScreen.tsx`; command `expense_description_add` (cashier, only adds),
`domain/access.rs`. No migration.
**Tests:** `VoucherScreen`, `PurchaseScreen` (supplier, item, cashier), `AdjustmentScreen`; `access.rs`.
**Commits:** 14bbd95 feat: add a supplier, item or expense without leaving the entry.
**Guide:** line added to docs/guide/TODO.md.
**Open:** units (Um) are a fixed list in the program; the SALES AGENT list is the staff list (Setup → Employee, admin).

## 2026-12-15 · Setup lists: a pencil and Add New

**What staff see:** Setup → Setup Location: each list has **Add New** at the top. Point at a Stante Location or Category and a
**pencil** shows; click it and the row opens with the name, **Save, Cancel, Delete**. Unit Measurement says "View only" and has
no buttons. Bank Name - Supplier / - Customer and Expense Description work the same way. Start, Edit, Update and the gray
"(Soon)" buttons are gone.
**How it works:** made-up example: 12 items are on RACK1. Pencil → type rack2 → Save: "RACK2 was updated. 12 items moved with
it." Product Entry now shows RACK2 on all 12.
**Rules and checks:** "Stante Location RACK3 is already in the list." (same for Category). Deleting a Category with items:
"4 items are in Cement (hidden ones count too). Change their Category in Product Entry first." Lumber can't be renamed or
deleted: the price by board foot needs it (its capitals may change). A Stante is saved in capitals, like on the items.
Leaving a half-typed row asks first; Esc closes it.
**Why this way:** the user asked for a pencil on hover and a way to add. A Category's name is written on each item, so a rename
that left the items behind would split them; it was "Soon" for that reason. Now list and items change in one transaction.
Renaming onto an existing name is refused, not merged: merging can't be undone, so it waits for the user's word.
**Where in the code:** `domain/catalog.rs` (`check_category_change`), `domain/setup_lists.rs` → `db/categories.rs` (`rename`,
`remove`), `db/setup_lists.rs` (`Saved.items`) → `category_rename`, `category_remove` (encoder) →
`src/features/setup/SetupListPanel.tsx`; `app.css` (`rowedit`, `rowform`). No migration.
**Tests:** Rust: items follow, hidden too; same name refused; only an empty category is deleted; Lumber stays.
`SetupListScreen.test.tsx`: add, pencil, a refused name stays open, delete, nothing lost without asking.
**Commits:** f8b2e1d feat: edit setup lists with a pencil, add new at the top.
**Guide:** line added to docs/guide/TODO.md.
**Open:** joining two that mean the same (BULB and BULBS): ask the user.

## 2026-12-15 · Add a bank while paying

**What staff see:** Transaction → Payment, Mode of Payment Check: the last choice in **Bank** is **+ Add new bank…**. A small
window asks for the name; **Add bank** saves it, picks it, and the payment is still there. Same in Edit/Delete Payment. The Setup
menu has a line under each: Bank Name - Supplier "Our banks, for checks we write", Bank Name - Customer "Customers' banks, for
checks we receive".
**How it works:** made-up example: a customer pays ₱5,000 with a check from SAMPLE BANK, which isn't in the list. Pick + Add new
bank…, type SAMPLE BANK, Enter. For our own check (Payment ▸ Supplier) it also asks the **Next check number**, say 000501, and
that fills Check Number.
**Rules and checks:** "Type the Bank Name."; a name already in the list is picked, not added twice. A customer's bank: every
staff. Our own bank: encoders and the admin; a cashier sees "Not here? Ask an encoder or the admin to add it".
**Why this way:** the user: "is this a hassle later in transaction? what if there is an option to add supplier check and no need
to go in this page?" Going to Setup meant losing the payment. Cashiers take checks, so they may add a customer's bank, but the
store's own checkbooks stay with encoders and the admin. The old names stay, with a line that explains them.
**Where in the code:** `src/features/payments/BankSelect.tsx` (used by both payment screens); command `customer_bank_add`
(cashier, only adds) beside `setup_list_save` (encoder); `domain/access.rs`; hints in `menus.ts`. No migration.
**Tests:** `PaymentScreen.test.tsx` (add and pick, already there, next check number, cashier); `access.rs` (who may add which).
**Commits:** 02b6ba5 feat: add a bank while recording a payment.
**Guide:** line added to docs/guide/TODO.md.
**Open:** the tablet has no payments, so nothing there.

## 2026-12-15 · Product Entry made simple

**What staff see:** Setup → Product Entry: Find, a Category filter and the list on the left. Click an item and it opens on the
right: name, Cash Price and Stock on Hand in big numbers, then **Edit, Add stock, Price history, Delete**, then the rest (Unit
Price, Credit, Price A, Price B, Um, Stante Location; "Not set" when empty). **Add New** is at the top right.
**How it works:** made-up example: type nails, Enter: SAMPLE COMMON NAILS opens on the right, ₱265.00, 3 kg, "Low on stock:
reorder." Press Add stock, type 20.
**Rules and checks:** nothing changed in what is saved. Same item window, same questions before Delete.
**Why this way:** the user: "so misleading and hard to find… modernize-ui just mean making it simple for users to navigate". The
old layout had ten boxes on top that looked editable but weren't, the buttons for them at the other end of the window, three
buttons that never worked (Cancel, Save, Update live in the item window), and three price columns empty on most rows. That is
now the rule for every screen: the command, CLAUDE.md and PLAN.md say so.
**Where in the code:** `src/features/products/ProductsScreen.tsx`; `app.css` (`work__body--side`, `work__list--full`, `item__…`).
The Category filter uses `products_list`'s own filter and `categories_in_use`.
**Tests:** `ProductsScreen.test.tsx`.
**Commits:** f0b1b28 feat: make product entry simple to find your way in.
**Guide:** line added to docs/guide/TODO.md.
**Open:** Employee, Supplier / Customer and the Setup lists were done before this rule and keep their full button row.

## 2026-12-15 · Locked boxes look locked

**What staff see:** Transaction → Payment: with Mode of Payment Cash (or none yet), Bank, Check Number and Check Date are gray,
and Bank and Check Number say "Check only". Pick Check and they open. Locked boxes on every other
screen are gray the same way.
**How it works:** made-up example: paying ₱500.00 in Cash needs no bank, so those boxes can't be typed in.
**Rules and checks:** unchanged: they were already locked, but looked like open boxes.
**Why this way:** the user tried the screen and expected them gray. One shared style fixes every screen at once.
**Where in the code:** `app.css` → `.input:disabled`; `PaymentScreen.tsx`.
**Tests:** `PaymentScreen.test.tsx`.
**Commits:** 4ef2d6f fix: gray out boxes that can't be used.
**Guide:** line added to docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-15 · Modern look: Bank Name, Setup Location, Expense Description

**What staff see:** Setup → Bank Name - Supplier, Bank Name - Customer and Expense Description are one card: the boxes on the
left, Find and the list on the right, Start, Save, Edit, Update, Delete (Remove), Cancel, Exit at the bottom. Setup Location is
three such cards beside each other, with Exit at the top right.
**What Bank Name - Supplier is for:** the list of the store's own checkbooks. **Bank Name** is the bank; **Starting Bank
Account No.** is, despite its name, the number printed on the next check to write. Transaction → Payment ▸ Supplier, Mode of
Payment Check: pick the Bank and Check Number fills in by itself. Expense Entry lists the same banks.
**How it works:** made-up example: SAMPLE BANK has 000120. Pay a supplier ₱5,000.00 by check from SAMPLE BANK: Check Number
says 000120. After Save the list says 000121, the next check in the booklet. A new checkbook: click the bank, type its
first number, **Update**. Bank Name - Customer is the banks of the checks customers give; its number is only kept, nothing uses it.
**Rules and checks:** unchanged. New messages: "Click one in the list first.", "This is a new one: press Save.", "Nothing to
save: change something in … first.", "This one can't be changed: press Start to add a new one." (Category), and "Leave
without saving?" when another row or Start would lose what was typed. Enter in a box is the same as Save / Update.
**Why this way:** the user asked for Bank Name - Supplier; the four screens are one component, so they changed together. The
user could not tell what the page does: the label says account, the number is a check's. The old words stay, a line under
the box explains it.
**Where in the code:** `src/features/setup/SetupListPanel.tsx`, `SetupListScreen.tsx`; `app.css` (`work__list--narrow`,
`work__bar--three`). The check number: `db/payments.rs` (`next_check`, and it moves on in `save`).
**Tests:** `SetupListScreen.test.tsx`.
**Commits:** 3d213b1 feat: modern look for bank names, locations and expenses.
**Guide:** line added to docs/guide/TODO.md; written when the user says so.
**Open:** nothing.

## 2026-12-15 · Supplier and Customer: a sparkle gives the next code

**What staff see:** Setup → Supplier / Customer: a small sparkle inside the **Code** box. Press it and the next free number
is in the box, before saving.
**How it works:** made-up example: the biggest number is 600. Typing 122 and saving says "Code 122 is already used by SAMPLE
SUPPLY. Type another one." and the box turns red; press the sparkle: 601, then **Save**. It works for a picked one too.
**Rules and checks:** the number is only shown, not kept aside: if another computer takes it first, Save refuses it and the
sparkle gives a newer one. Leaving the box empty still gives the next number on Save.
**Why this way:** the user tried a taken code and wanted one press instead of guessing. It counts up like their old program.
**Where in the code:** `db/parties.rs` (`free_code`) → command `parties_next_code` (every level, like Save) →
`PartyEntryScreen.tsx`; icon `sparkle`; shared style `inputbtn` in `app.css`.
**Tests:** `db/parties.rs`, `PartyEntryScreen.test.tsx`.
**Commits:** 5a0d6c5 feat: get the next supplier or customer code in one press.
**Guide:** added to the Supplier / Customer line in docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-15 · Supplier and Customer: type the Code

**What staff see:** Setup → Supplier / Customer: the first box is called **Code**, like the list's column (it was Cust. no.),
and it can be typed in. An empty one shows "Next number".
**How it works:** made-up example: the biggest number is 600. Save SAMPLE SUPPLY with Code empty: it gets 601. Type 700
instead: it gets 700, and the next empty one gets 701. Click SAMPLE SUPPLY, change 700 to A-5, **Update** → Yes.
**Rules and checks:** no two with the same Code, deleted ones included: "Code 700 is already used by SAMPLE SUPPLY. Type
another one." Emptying a picked one's Code: "Type the Code." Up to 20 letters or numbers. A Code not changed is not checked,
so doubles from the old data can still be updated.
**Why this way:** the user typed a new supplier and took the locked box for a bug. The Code is only a label: sales, deliveries,
payments and balances point at the record itself, so changing it changes no history. The automatic number stays because
staff are used to it.
**Where in the code:** `domain/parties.rs` (`code`, `MAX_CODE`) → `db/parties.rs` (`check_code_free`, `next_code`) →
`PartyEntryScreen.tsx`. No migration.
**Tests:** `db/parties.rs` (typed, changed, taken, deleted, doubles, very long number), `PartyEntryScreen.test.tsx`.
**Commits:** 741fecf feat: type or change the code of a supplier or customer.
**Guide:** added to the Supplier / Customer line in docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-15 · Modern look: Supplier and Customer

**What staff see:** Setup → Supplier and Setup → Customer are one clean card: Cust. no., Company, Address, Contact no. (and
Credit Limit for customers) in two rows on top, **Find** and the list under them, and Add New, Cancel, Save, Edit, Update,
Delete, Exit always in view. A mark says "New supplier" or "Changing SAMPLE SUPPLY".
**How it works:** made-up example: type SAMPLE SUPPLY in Company, **Save** → Yes: "SAMPLE SUPPLY was added (Cust. no. 104)."
and the boxes are empty for the next one. Click it in the list, change the Address, **Update** → Yes.
**Rules and checks:** what is saved and refused is the same. New messages: "Click a supplier in the list first." (Edit,
Update, Delete with nobody picked), "This is a new supplier: press Save.", "Nothing to save: change something in … first.",
and "Leave without saving?" when another row or Add New would lose what was typed. Enter in a box is the same as Save / Update.
**Why this way:** the user asked for Supplier; Customer is the same screen in the code, so both changed. The list is under
the boxes, not beside them as in Employee, because Customer has six columns. Previous / Next sit beside Find so a long list
never hides them.
**Where in the code:** `src/features/parties/PartyEntryScreen.tsx`; shared pieces `src/components/Work.tsx` (`WorkSay`,
`LeaveDialog`, now used by Employee too); `app.css` → "Modern screens" (`work__body--stack`, `work__find`).
**Tests:** `PartyEntryScreen.test.tsx` (open boxes, buttons that say what to do, nothing typed is lost without asking).
**Commits:** e739327 feat: modern look for supplier and customer.
**Guide:** line added to docs/guide/TODO.md.
**Open:** the other Setup screens keep the old layout until `/modernize-ui` reaches them.

## 2026-12-15 · Guide: Lesson 2 Staff and log on

**What staff see:** **Guide** → **Lesson 2: Staff and log on** (for the admin), six cards: add a new staff, pick the right Level,
let them try it, change a name or a Level, someone forgot their password, someone stops working here.
**How it works:** made-up example: the admin adds carla as Cashier, carla logs on beside them, and later gets a new
password. The start says why each person has their own name: the program writes down who did what.
**Rules and checks:** checked in the code before writing: an old password can't be looked up, a changed level or a removed staff
counts at once (on a tablet too), the last admin stays, a removed Username can be added again.
**Why this way:** the user finished this section of the explore guide. The Activity Log itself waits for the Utility lesson.
**Where in the code:** `docs/guide/lesson-02-staff-and-log-on.md`, `docs/guide/shots/lesson-02.json`.
**Tests:** `GuideScreen.test.tsx` (every picture exists, no notes for the owner).
**Commits:** ef71e31 docs: guide lesson 2, staff and log on.
**Guide:** its line is cleared from docs/guide/TODO.md.
**Open:** the user still has to say which wording isn't how they'd explain it.

## 2026-12-15 · Modern look: Employee first, and /modernize-ui

**What staff see:** Setup → Employee is one clean card: Staff Information on the left, **Staff nick name to retrieve** and the
staff list on the right, and New, Save, Edit, Update, Remove, Cancel, Close in a bar that is always in view. Password and
Confirm Password are side by side, Level is three buttons (Admin, Encoder, Cashier), and a mark says "New staff" or
"Changing ana".
**How it works:** made-up example: type carla and press **Save**: the Password box turns red with "The Password needs at least 4
letters or numbers." under it and the cursor is there. Everything else works as before.
**Rules and checks:** none changed. A message about a box is under that box; the others are above the buttons.
**Why this way:** the user wants old users to feel at home (same words, boxes, buttons, order) in an app that looks modern for
years. The old layout was one long column with green text on black and the buttons far from the boxes. One screen is the
model and `/modernize-ui` carries it to the others one at a time, so each can be looked at before the next.
**Where in the code:** `UsernameEntryScreen.tsx`, `src/components/Field.tsx`, `app.css` → "Modern screens" (`work…`);
`.claude/commands/modernize-ui.md`; progress in `PLAN.md` → Modern look.
**Tests:** `UsernameEntryScreen.test.tsx` (same behavior; Level as radio buttons).
**Commits:** 0007ced feat: modern look for the employee screen.
**Guide:** nothing new: the Employee steps in docs/guide/TODO.md are the same.
**Open:** the other screens keep the old layout until `/modernize-ui` reaches them.

## 2026-12-15 · Employee: boxes open right away

**What staff see:** Setup → Employee (admin): the boxes can be typed in as soon as the screen opens, and no button is grey.
A line on top says what is happening ("New staff: fill in the boxes, then Save…" or "Changing ana: type over what is
wrong, then Update…"), and a line under Level says what that level may do.
**How it works:** made-up example: the admin types ben, a password twice, Sample Ben, Encoder, **Save** → Yes: "Saved: ben
can log on." and the boxes are empty for the next staff. Clicking ana in the list puts ana in the boxes; change the
Staff Name, **Update** → Yes. Password left empty keeps the old one.
**Rules and messages:** "Click a staff in the list first." (Edit, Update, Remove with nobody picked), "This is a new staff:
press Save.", "Nothing to save: change something in …'s boxes first.", "You can't remove yourself.". Missing boxes are
named and the cursor goes there. Picking another staff, New, RETRIEVE, Remove or Close with something typed asks
"Leave without saving?". Leaving through a menu at the top doesn't ask yet.
**Why this way:** the user pressed the boxes while exploring and nothing happened: they were locked until **New**, and
nothing said so. Same boxes and buttons as the old program, only never locked (PLAN.md → Parity). After Save the boxes
empty, so typing the next staff can't change the one just saved.
**Where in the code:** `src/features/users/UsernameEntryScreen.tsx` (screen only; the rules stay in `domain/users.rs`).
**Tests:** `UsernameEntryScreen.test.tsx` (open boxes, add, change, what each button says, asks before losing text).
**Commits:** f75cf1a fix: type in the employee boxes right away.
**Guide:** the Log on / staff line in docs/guide/TODO.md (Phase 8).
**Open:** Customer, Supplier and the other Setup lists still lock their boxes until Add New / Edit, like the old program.

## 2026-12-15 · Guide: step-by-step lessons, Lesson 1 Getting around

**What staff see:** **Guide** (top right) opens on **Lesson 1: Getting around**, seven short cards: log on, Home, open a
screen, a menu inside a menu, finding your way back, light or dark, Guide and Log off. Each has numbered steps, a
picture with the same red numbers, a green **You should see** box and **Mark as done**. The bar at the top counts them
("3 of 7 done", then "Lesson finished").
**How it works:** ana does card 1 and presses Mark as done: card 1 gets a tick in the list on the left and the bar says
"1 of 7 done". Boss logs on at the same computer and starts at 0 of 7. Pressing **✓ Done** takes the mark off again.
**Rules and checks:** only files named `lesson-…` have marks. Marks are kept per username
on that computer, not in the database (not in a backup, not shared between computers).
**Why this way:** the user liked the explore guide's format (do it, check it, mark it) and asked for the same here. Part 1
stays until its topics are lessons. Pictures are drawn from the real screens with made-up answers, so making them never
needs the store's data, a password, or closing the dev app.
**Where in the code:** `docs/guide/lesson-01-getting-around.md` → `src/features/guide/guides.ts` (`lesson`),
`GuideScreen.tsx` (marks, progress), `markdown.tsx` ("You should see"); pictures: `scripts/guide/page-shot.mjs` +
`mock.js` + `docs/guide/shots/lesson-01.json`.
**Tests:** `GuideScreen.test.tsx` (the box, marking, kept for next time, "Lesson finished", no marks on other chapters,
every picture exists).
**Commits:** 0d2899b feat: learn the program step by step in the guide · the next commit explains "Check Issue" in it ·
the one after takes the "For the owner" notes out: the store reads the guide, so how to explain it stays in the private explore guide.
**Guide:** this is the guide; its lines for Guide, Exit and Check Issue are cleared from docs/guide/TODO.md.
**Open:** the user still has to say which wording isn't how they'd explain it. Next lessons follow the explore guide.

## 2026-12-15 · Connected Devices: how to connect and device history (Phase 8.2)

**What staff see:** Utility → Connected Devices (admin) always shows five steps for connecting a tablet or phone, also
while tablets are off. Below the devices connected now there is a new list, **Devices that have logged on**: Device,
Address, Staff, Log ons, First, Last.
**How it works:** made-up example: ana logs on from an Android tablet on Monday and Tuesday, boss from an iPhone on
Tuesday. The list shows "iPhone · Safari · boss · 1" and "Android tablet · Chrome · ana · 2", the latest first. After a
Disconnect or a restart the device leaves "Connected now" but stays in this list.
**Rules and messages:** one row per device, address and staff; at most 100; "No tablet or phone has logged on yet.".
Log ons on the PC itself aren't in it (they are in the Activity Log). A device is known only by its browser and
address: two phones of the same kind look alike, and one that gets a new address from the router shows as a new row.
**Why this way:** every tablet log on was already written in the activity log, so the list reads that: no new table,
and the past is there from the first day. The user asked for the connection guide and the past devices on this screen.
**Where in the code:** `db/users.rs` (`device_history`, `TABLET_LOG_ON`) → `commands/lan.rs::lan_history` (admin in
`domain/access.rs`) → `lanApi.history` → `src/features/devices/ConnectedDevicesScreen.tsx`.
**Tests:** `db::users` (grouped per device and staff, latest first, PC log ons left out);
`ConnectedDevicesScreen.test.tsx` (steps shown while off, the list, empty, error and Try again).
**Commits:** (this commit) feat: show how to connect a tablet and which devices were used.
**Guide:** line in docs/guide/TODO.md (Phase 8).
**Open:** not tried yet on a real tablet and the store's Windows PC.

## 2026-12-08 · Sales agents (Phase 8.4, part 1)

**What staff see:** Edit/Delete Cust. Sales Entry → **SALES AGENT** (was greyed "Soon"): find an invoice, pick a name,
and it is saved for the whole invoice ("SALES AGENT ROMY set for INV REF NO T0002dr."); "(none)" clears it.
Monitoring → **View Customer Sales-Agent** (was "Soon"): the View Customer Sales Entry grid and totals with
**SALES AGENT** + **Display** and **ENCODER** + **Display**.
**How it works:** each sale has an `agent` (blank = none). Made-up example: T0002dr, CHARGE ₱1,230.00 (TEST CEMENT 4 ×
₱265.00, TEST NAIL 3 2 × ₱85.00), encoded by ana. The encoder sets SALES AGENT ROMY. View Customer Sales-Agent,
Trandate that day: everyone's lines show first; SALES AGENT ROMY → Display: the two lines, Total Credit 1,230.00;
ENCODER ana → Display: every line ana encoded that day. Their old program kept the agent on each line (`anm`) but
always set the whole invoice at once; ours keeps it on the invoice.
**Rules and checks:** a name of at most 40 letters ("SALES AGENT is too long (at most 40 letters)."); the box is greyed
while an item or the invoice row is being edited; each change goes in the Activity Log ("Sales agent set"). The lists
hold the active staff plus every name already on a sale (their old agents aren't staff here). Encoder level (like
the rest of Edit/Delete); the view is encoder level, like its menu.
**Why this way:** their data shows agents were really used (about 7,700 invoices from 2013 to 2025), so the agent is
loaded and shown, not left for later. Picking saves at once (one box, easy to change back, logged) instead of an
extra Update. Commission isn't in their program: it waits for the owner (Question 16).
**Where in the code:** migration v31 (`sales.agent`, indexes on agent / encoded_by with the date) →
`db/sales.rs` (`Who`, `people`, `entries_with` filter) and `db/sale_edit.rs::set_agent` → `commands/sales.rs`
(`sales_entries` agent / encoder, `sales_people`), `commands/sale_edit.rs::sale_set_agent` (levels in
`domain/access.rs`) → `src/features/salesview/ViewSalesEntryScreen.tsx` (`byAgent`), `EditSalesScreen.tsx`, menu
`sales-agent` → screen `salesAgent`. Dev database: `old-system/tools/import_sales_people.py` (private) loads their
`anm` / `nm` onto the old sales.
**Tests:** `db::sales` (filter by agent or encoder, any case; the name lists), `db::sale_edit` (set, clear, too long,
unknown invoice), `EditSalesScreen.test.tsx` (pick → saved and said), `ViewSalesEntryScreen.test.tsx` (each Display
sends its name).
**Commits:** (this commit) feat: sales agents in edit sales and view customer sales-agent (feat/phase-8).
**Guide:** "Edit/Delete Cust. Sales Entry → SALES AGENT … View Customer Sales-Agent" in docs/guide/TODO.md.
**Open:** Question 16 (commission, current agents, several PCs).

## 2026-12-08 · Tablets on the shop Wi-Fi (Phase 8.2)

**What staff see:** **Utility → Connected Devices** (admin): **Let tablets connect** shows the address to open on a
tablet (`http://<PC address>:8787`) and the list of devices (Device, Address, Staff, Connected, Last seen, Online /
Away, **Disconnect**); **Turn tablets off** asks first when tablets are online. The top bar shows **Tablets: N** while
tablets are on. On the tablet's browser: User Validation (Username, Password, OK), then a touch screen: search, tap
an item to add it, − / + or type the Qty, TOTAL DUE, CASH / CHARGE, INV REF NO (and CUSTOMER, TERMS for CHARGE), SAVE
→ "Are you sure all details are correct and final?" → Yes → "Saved INV REF NO T-501 · ₱50.00".
**How it works:** the store PC keeps the one database; when the admin turns tablets on, the program also listens on
the shop network (port 8787) and serves the tablet page (a second page built with the program, `tablet.html`) and a
small API. Made-up example: ana (Cashier) logs on from an Android tablet; Connected Devices shows "Android tablet ·
Chrome · 192.168.1.31 · Sample Ana (ana) · Online". She taps TEST COUPLING 1 (₱25.00) twice; the tablet asks the PC
for the price (quote), TOTAL DUE ₱50.00; INV REF NO T-501, CASH, SAVE, Yes → the PC runs the same checkout as
Customer Sales Entry: prices from the database, stock 10 → 8 at once, Encode by = ana (whatever the tablet sends),
Activity Log "Sale saved". The page asks the PC every 15 s, which keeps it Online; 45 s without a word = Away.
**Rules and checks:** off until the admin turns it on (remembered in settings; the program starts it again on the
next start). Only devices on the shop network (private, link-local, loopback addresses) and only when the tablet
names the PC by its address (a web site name is refused: stops a web page from reaching the PC through the
tablet). Every call needs a log on and is checked against the staff's level like a PC command ("Only encoders and
the admin can do this. …"); a removed staff, a Disconnect, 12 hours idle or a restart of the program sends the
tablet back to log on. "Wrong Username or Password." (logged as "Tablet log on refused" with the address); five wrong
in a row from one address: "Too many wrong passwords: wait a minute, then try again." At most 20 devices ("20
devices are connected already: disconnect one on the store PC first."). A cashier's discount sent to the tablet API
is refused like on the PC (it needs a supervisor), and the tablet itself offers no discount or override. Port: 1024
to 65535; a port in use says "Port 8787 is in use by another program: pick another port."
**Why this way:** one database on one PC means no syncing and no second copy of the store's data; a browser page
means nothing to install on the tablet (Android or iPad). The key is a random 256-bit value in an HttpOnly,
SameSite=Strict cookie (the page's own scripts can't read it, other sites can't send it), kept in memory only. We
didn't build a separate tablet app (an install per device, updates) nor a cloud server (internet needed, data leaves
the shop). Plain HTTP is the known weak spot: the shop Wi-Fi needs a password; HTTPS is Question 15.
**Where in the code:** `src-tauri/src/lan/mod.rs` (devices, keys, throttle, start / stop), `lan/net.rs` (address
checks, device names, the PC's address), `lan/http.rs` (axum routes, security headers, the tablet page from the
built files) → `commands/lan.rs` (`lan_status` cashier, `lan_set` / `lan_disconnect` admin in `domain/access.rs`) →
`db/settings.rs` (`LanSettings`) → `commands/sales.rs::checkout_as` (the one checkout for PC and tablet) →
`src/features/devices/ConnectedDevicesScreen.tsx`, top bar in `App.tsx` → `src/tablet/` (`TabletApp.tsx`, `api.ts`,
`tablet.css`) + `tablet.html` + `vite.config.ts` (two pages). In `pnpm dev` the tablet page comes from `dist/`
(run `pnpm build` once).
**Tests:** `lan::http::tests` runs the real server on a mock app: refused before log on, wrong password, log on
cookie (HttpOnly, SameSite), product search, a POST without JSON refused, a sale that takes stock 50 → 48 with Encode
by = the tablet's staff, a cashier's discount refused (403), a web site Host refused, Disconnect → log on again.
`lan::tests` (connect, seen, removed staff, wrong-password wait), `lan::net::tests` (addresses, Host, device names),
`settings` (off by default), `ConnectedDevicesScreen.test.tsx`, `src/tablet/TabletApp.test.tsx` (log on, sell,
CHARGE needs CUSTOMER).
**Commits:** 8db9cbd feat: tablets on the shop wi-fi sell from the store pc (feat/phase-8).
**Guide:** "Utility → Connected Devices … the tablet page" in docs/guide/TODO.md (new section "Selling from a
tablet", with Windows' "Allow on private networks" question).
**Open:** Question 15 (which device, discounts on the tablet, Wi-Fi password, HTTPS). Not tried yet on a real tablet
and Windows PC (firewall prompt).

## 2026-12-08 · A cashier's override or discount needs a supervisor (Phase 8.1, part 4)

**What staff see:** a cashier saves an invoice with an override (Uprc or Override in the Qty box) or a discount (Disc
on a line or under TOTAL DUE): the Billing dialog shows a **Supervisor** box: "This invoice has an override or a
discount: an encoder or the admin types their Username and Password." Yes stays grey until both are typed. Encoders
and the admin save as before, without the box.
**How it works:** made-up example: ana (Cashier) gives 10% off TEST COUPLING 1 → SAVE → boss types boss / 1234 → Yes →
saved; the Activity Log shows "Sale saved" (ana) and "Override / discount approved · T-301 · approved by boss". A wrong
password or a cashier's log on: "Override and discount need a supervisor: an encoder or the admin types their
Username and Password." and nothing is saved.
**Why this way:** their Adjust Retail Price needs a supervisor log on (level 5); the owner asked that override and
discount need the supervisor level. Rust decides (`CheckoutInput::needs_supervisor`, checked in `sale_checkout`), so
a screen can't skip it; the password is checked like Log on and never stored. Supervisor = encoder or admin, because
both may already change invoices afterwards (PLAN Questions 2 / 14).
**Where in the code:** `db/sales.rs` (`supervisor`, `Approval`, `needs_supervisor`); `commands/sales.rs`;
`BillingScreen.tsx` (the box); `UserContext` in `AuthGate.tsx`.
**Tests:** needs_supervisor for an override and for a discount; screen: a cashier's discount shows the box, Yes waits
for both, SAVE sends the supervisor.
**Commits (feat/phase-8):** "feat: a cashier's override or discount needs a supervisor".
**Guide:** line in docs/guide/TODO.md (Phase 8).
**Open:** Questions 2 (a limit below which no supervisor is needed?).

## 2026-12-08 · Activity log records the store's work (Phase 8.1, part 3)

**What staff see:** Utility → Activity Log (admin) now lists, besides log on / off and staff changes: Sale saved,
Invoice item changed / deleted, Invoice changed / deleted, Payment saved / changed / deleted, Sales Return and Purchase
Return saved / deleted, Purchase item changed / deleted, Purchase deleted, Stock Transfer deleted, Adjustment changed /
deleted, Expense deleted, Cash Return changed, Item saved, Item deleted (hidden) / brought back, Stock changed, Price
changed, Update Pricelist / Beg. Inventory / Beg. Balance posted, Stock on Hand check decided, Store details changed,
Imported from old system.
**How it works:** made-up example: ana saves T0001 for Sample Builders (₱530.00) → "Sale saved · INV REF NO T0001 ·
Sample Builders · ₱530.00" with ana and the time. Later boss deletes it → "Invoice deleted · INV REF NO T0001". A
refused action writes nothing.
**Why this way:** one helper (`commands::auth::note`) after the work is saved: it records only success and never
turns a saved sale into an error (a failure to write the line goes to the log file). The details are what the admin
needs to find the paper (INV REF NO, REF. NO, name, amount), never a password.
**Where in the code:** `note` in `commands/auth.rs`, called from the commands in `commands/` that change data.
**Tests:** the helper records only what succeeded, with who did it and the details.
**Commits (feat/phase-8):** "feat: the activity log shows who saved, changed or deleted".
**Guide:** line in docs/guide/TODO.md (Phase 8).
**Open:** price changes show the item number (not its name) when made from Customer Sales Entry's price list.

## 2026-12-08 · Encode by is the logged-on staff (Phase 8.1, part 2)

**What staff see:** Customer Sales Entry's **Encode by** box (was greyed "Soon") shows the logged-on username, with
"Whoever is logged on; Log off (top right) to change it." The slip and Edit/Delete Cust. Sales Entry show it.
**How it works:** made-up example: ana logs on and saves INV REF NO T0001 → the invoice's Encode by is `ana`, whatever
the screen sent. Purchase Entry's papers get the same. Rust writes it (`sale_checkout`, `purchase_save` read the
session), so a screen or a tablet can't put someone else's name.
**Why this way:** owner's rule (2026-12-06): not typed, not changeable.
**Where in the code:** `commands/sales.rs`, `commands/purchases.rs`; `useUser` in `src/features/auth/AuthGate.tsx`;
`BillingScreen.tsx`.
**Tests:** Customer Sales Entry shows Encode by read-only with the note.
**Commits (feat/phase-8):** "feat: encode by shows the logged-on staff".
**Guide:** line in docs/guide/TODO.md (Phase 8).
**Open:** none.

## 2026-12-08 · Log on, staff and levels (Phase 8.1, part 1)

**What staff see:** the program opens on the Log on window (BIG A, Lumber & Hardware, User Validation, Username,
Password, OK, Exit). The first start (nobody set up yet) shows "Set up the administrator" (Username, Staff Name,
Password, Confirm Password, Save). The top bar shows the username and **Log off**. Setup → Employee (was Soon, admin
only) opens Username Entry. Utility → Activity Log (admin, added) lists who did what.
**How it works:** made-up example: the owner sets up `boss`. In Employee they add `ana` (Sample Ana, Cashier,
password 1234). Ana logs on: her Transaction menu has Customer Sales Entry, Payment, Purchase Entry, Stock Transfer,
Expense Entry, Adjustment, but no Edit/Delete or returns; Setup has no Employee or banks; Utility has no posts. If a
screen she can open asks for something above her level (Product Entry → Add New), the program answers "Only encoders
and the admin can do this. Ask an encoder or the admin to log on." The Activity Log shows "Log on · ana",
"Staff added · ana (cashier)", "Log on refused · ana" for a wrong password.
**Rules and messages:** "Wrong Username or Password." (after a short pause); "Type the Username." / "A Username has
no spaces." / "Type the Staff Name." / "The Password needs at least 4 letters or numbers." / "Password and Confirm
Password are not the same." / "Username ana is taken: pick another."; Update with the password boxes empty keeps the
password; "This is the only Admin: make another staff Admin first."; "You can't remove yourself."; "This is the only
Admin: it stays."; a removed Username can be added again (it comes back with the new details). Log off with unsaved
items in Customer Sales Entry asks first.
**Why this way:** the owner asked for log on with admin / encoder / cashier levels enforced in the program, not only
hidden in the menu. One gate in `lib.rs` checks every call from the screen against `domain/access.rs` (a command
without a level is refused, and a test fails), so a new screen can't forget it. The levels copy their three compiled
menus (`menu1/2/3.mpx`) as far as we can read them; which `slvl` picks which menu is in code we may not read, so the
choice is ours (PLAN Questions 14). Passwords are Argon2 hashes (`argon2` crate, OS random salt), never text, never in
logs. The session lives in Rust (`commands::auth::Session`), so the tablets of 8.2 can bring their own. The activity
log is a View engine kind (dates, sorts, PRINT, CSV) that only the admin may read.
**Where in the code:** `domain/users.rs`, `domain/access.rs`; `db/users.rs` (migration v30: `users`, `activity`);
`commands/auth.rs`; `gate` in `lib.rs`; `db/views.rs` (Activity); `src/features/auth/` (LogOnScreen, AuthGate),
`src/features/users/UsernameEntryScreen.tsx`; `menus.ts` (`LEVEL_OF`, `menusFor`), `MenuBar.tsx`, `App.tsx` (user,
Log off), `SettingsScreen.tsx` (admin parts).
**Tests:** first start makes the admin once; any case of the Username; only a hash stored; unique usernames and a
removed one coming back; the last admin stays; nobody removes themself; every registered command has a level; levels
open more as they go up. Screens: Log on OK / wrong password, first start, the gate going back to Log on, Username
Entry New → Save and RETRIEVE, the menus per level.
**Commits (feat/phase-8):** "feat: log on with staff levels and the employee screen".
**Guide:** line in docs/guide/TODO.md (Phase 8).
**Open:** Encode by filled with the logged-on staff, more activity (sales, deletes, prices, stock), supervisor for
override and discount (next parts of 8.1); Questions 14.

## 2026-12-08 · Check Issue panel on Home (Phase 7)

**What staff see:** Home has their main window's Check Issue panel: buttons **Check Issue** and **Display all Check
Issue**, the grid (Date Issue, Supplier, Inv no., Check Amt, Check no., Check Date, Bank Name, O.R. no.) and the blue
total under it.
**How it works:** made-up example: Payment ▸ Supplier pays SAMPLE SUPPLY's D-0001 with a ₱12,500.50 check dated two
days from now → Home shows it under Check Issue, total 12,500.50. A check dated in two months shows only under Display
all Check Issue. Oldest Check Date first, like theirs (`order by cdt`). Empty: "No checks to suppliers due from today
to 30 days ahead." / "No checks to suppliers yet (Payment ▸ Supplier, MOP Check)."
**Why this way:** their panel reads `shpymnt` (supplier payments) where mop = 'Check', between two dates set in
compiled code we may not read, so ours uses today to 30 days ahead (like View Supplier Due Date) and asks the owner
(PLAN Questions 13). It reuses the View engine's supplier checks (`supplierChecks`, sums in SQL), so no new query.
Display all is the view's longest range (ten years back, a year ahead).
**Data:** their supplier payments (`shpymnt`) are not loaded into the developmental database yet (they need their
deliveries loaded as purchases first: DATA-INVENTORY), so the panel is empty there until then.
**Where in the code:** `src/features/home/CheckIssuePanel.tsx` (on `HomeScreen.tsx`); data from `db/views.rs`
(SupplierChecks).
**Tests:** their columns in order, the blue total, the query (supplier checks by date, today to 30 days ahead); Display
all asks for the long range; empty text.
**Commits (feat/phase-7):** 00fb55e "feat: show the check issue panel on home".
**Guide:** line in docs/guide/TODO.md (Phase 7).
**Open:** Questions 13 (which checks Check Issue shows); load `shpymnt`.

## 2026-12-08 · Exit (F12) (Phase 7)

**What staff see:** Utility ends with **Exit** and its key **F12**, like the old menu. Both ask "Exit the program?"
(Exit / Stay). With items typed in Customer Sales Entry but not saved, the question reads "Customer Sales Entry has
items that are not saved: they will be lost. Exit the program anyway?" and Stay is the default button.
**How it works:** the menu item and F12 open `ExitDialog`; Exit calls `app_exit`, which logs and closes the program
(`AppHandle::exit`). Every change is saved to the database as it is made, so there is nothing to save first. If closing
fails, the error shows with Try again.
**Why this way:** their Exit closes at once; ours asks first (the rule: confirm before losing work, and F12 is easy to
press by mistake). A Rust command needs no new window permission (`core:window:allow-close` would).
**Where in the code:** `commands/app.rs` (`app_exit`); `appApi.exit`; `src/features/shell/ExitDialog.tsx`; F12 and the
menu in `App.tsx`; `menus.ts` (`shortcut`, shown by `MenuBar.tsx`).
**Tests:** asks, Stay keeps the program open, Exit closes; the warning with unsaved items; a failure shows.
**Commits (feat/phase-7):** 600d5af "feat: exit the program from the utility menu or f12".
**Guide:** line in docs/guide/TODO.md (Phase 7).
**Open:** none.

## 2026-12-08 · View Deleted Items and View Deleted Item-individual (Phase 7)

**What staff see:** Utility → View Deleted Items (was Soon) opens their View Delete item with the tabs View Deleted
Sales Entry and View Deleted Items; Utility → View Deleted Item-individual (was Soon) opens Stock Movement-Deleted
Items: Stock Movement whose list has only hidden items.
**How it works:** made-up example: invoice T0001 (Sample Builders, 2 sacks of cement at ₱265.00) is deleted today in
Edit Delete Sales Entry → Delete All. View Deleted Items → View Deleted Sales Entry (this month): today, T0001, Sample
Builders, Portland cement 40kg, 2, 265.00, 530.00; Total Qty 2, Total Amount ₱530.00. Hide the cement in Product Entry
→ the View Deleted Items tab lists CEM-40 (no dates); View Deleted Item-individual lists it, click it for its ledger.
**Rules and messages:** "Nothing deleted (dates)." / "Nothing deleted." on an empty tab; "No deleted items: none was
hidden from the lists." in Stock Movement-Deleted Items.
**Why this way:** ours deletes sale lines for real (their SALE01 keeps them with rm = DELETED), but every deletion
already writes a stock line (reasons `sale_delete` and `sale_edit` "…: item deleted") with the customer, price and the
INV REF NO in its note, so the tab reads those: nothing new to store. It is a View engine kind like the Monitoring
views; the engine learned undated kinds (`ViewKind::dated`, `ViewPage.dated`: the screen hides From / To) for the
hidden items tab. Measured on the developmental database: about 47 ms over all 470,752 stock lines, so no new index.
The product search learned `only_inactive` for Stock Movement-Deleted Items.
**Where in the code:** `db/views.rs` (DeletedSales, DeletedItems, `dated`); `db/products.rs` + `domain/products.rs`
(`only_inactive`); `src/features/views/ViewScreen.tsx` (hides the dates), `configs.ts` (deletedItems);
`src/features/stock/StockMovementScreen.tsx` (`deleted`); menus in `menus.ts`; route in `App.tsx`.
**Tests:** a deleted invoice shows with its Inv. no, customer and amount; a hidden item shows with no dates; only hidden
items in the search; screen: the Deleted Items tab hides the dates and a line only gets picked; Stock Movement-Deleted
Items asks for hidden items only.
**Commits (feat/phase-7):** 9362976 "feat: view deleted sales lines and deleted items".
**Guide:** line in docs/guide/TODO.md (Phase 7).
**Open:** none.

## 2026-12-08 · Update Pricelist (Phase 7)

**What staff see:** Utility → Update Pricelist (was Soon) opens their Setup Price List: Description, Stante, Display,
Reset, date; the items with Base Price, Retail Price, 30 Days, 60 Days and W S Price; five price boxes with Add; the
list to post; Cancel, Remove, POST, Exit.
**How it works:** made-up example: Description "cement" → Display → SAMPLE CEMENT (Base 240.00, Retail 265.00, 30 Days
275.00, 60 Days 285.00, W S 255.00). Click it, Retail 280, 30 Days 290, Add: the list shows 280.00 and 290.00 in bold.
POST → "Post the new prices of 1 item? …" → Post → "POSTED: 1 item changed." Customer Sales Entry now charges 280.00;
an invoice from yesterday still shows 265.00; Price history has two rows "Update Pricelist 12/08/2026".
**Rules and messages:** "Type a Retail Price above 0."; "Type the 30 Days in pesos (0 or more)."; from the database,
with the item's name: "…: type a Retail Price above 0." / "…: a price is below 0 or too big." and then nothing is
posted; an item whose prices didn't change is skipped ("(1 had the same prices)"); at most 2,000 items per POST; Exit
with lines: "Leave without posting?".
**Why this way:** the plan's Update Pricelist changes the items' prices and keeps the history (1.2, the owner's rule:
old prices must not change). The same Price history writer as Product Entry and Customer Sales Entry
(`prices::record`, `domain::prices::changes`) is used in one transaction for all items. Prices are typed VAT-included
(`price_has_vat` set), like the price list in Customer Sales Entry. Their percent tools (Compute %, Dealer / Promo
prices), Freight and the numbered printed price list need the owner's word first (PLAN → Parity).
**Where in the code:** `db/pricelist.rs`; `db/inventory_list.rs` (now also finds by description and sends every price
and the Stante); `commands/pricelist.rs`; `pricelistApi`; `src/features/invprint/PriceListScreen.tsx`; menus in
`menus.ts`; route in `App.tsx`.
**Tests:** posting changes the four prices that differ and writes four history rows with the note; the same prices
change nothing; one wrong price posts none. Screen: find by description, the boxes start at today's prices, a changed
price is bold, POST sends the right centavos; Retail 0 can't be added; a refusal keeps the list.
**Commits (feat/phase-7):** 6f33997 "feat: update pricelist for many items at once".
**Guide:** line in docs/guide/TODO.md (Phase 7).
**Open:** Freight, percent prices and the printed price list (ask the owner).

## 2026-12-08 · Post Beg. Inventory (Phase 7)

**What staff see:** Utility → Post Beg. Inventory opens their Post inventory by location (it used to open Products,
where each item is edited one at a time): Stante Location, Display, Reset, date; the items; a Counted box with Add;
the list to post; Cancel, Remove, Post, Exit.
**How it works:** made-up example: RACK1 → Display → SAMPLE CEMENT (Qty 50) → Counted 42 → Add; SAMPLE NAILS (Qty
blank, not counted yet) → 3.75 → Add; Post → "Post Beg. Inventory? 2 items get their Stock on Hand set to what was
counted (dated 12/08/2026)." → Post → "POSTING SUCCESSFUL: 2 items." The grid shows 42 and 3.75; Stock Movement shows
SAMPLE CEMENT −8 "Beg. Inventory 12/08/2026", and SAMPLE NAILS is counted from now on.
**Rules and messages:** "Type the quantity counted (0 or more)."; a whole-unit item refuses a fraction with the item's
name in front ("SAMPLE CEMENT: Stock on hand: …") and then nothing is posted; "Nothing to post: add an item with its
count first."; "At most 2,000 items at a time. Post these in parts."; Exit with lines: "Leave without posting?".
**Why this way:** their Post writes the count into BPROD and stock_mstr.stock_qty. Ours uses the same count rule as
Products → Edit → Stock on Hand (`products::apply_count`: whole units, the first count of a not-counted item, a
`stock_moves` count line), so a count looks the same wherever it was typed, and every count of one Post is in one
transaction. The Date goes in the note, since a stock move is dated when it is posted.
**Where in the code:** `db/beg_inventory.rs`; `db/products.rs` (`apply_count` now `pub(crate)`);
`commands/beg_inventory.rs`; `begInventoryApi`; `src/features/invprint/PostInventoryScreen.tsx`; menus in `menus.ts`;
route in `App.tsx`.
**Tests:** posting sets the counted stock and logs −8 "count" "Beg. Inventory 12/08/2026"; one wrong count posts none;
nothing / unknown item refused. Screen: two counts posted with the right numbers and the grid shown again; a minus
count can't be added; a refusal keeps the list.
**Commits (feat/phase-7):** 6d43b7a "feat: post beginning inventory by location".
**Guide:** line in docs/guide/TODO.md (Phase 7).
**Open:** none.

## 2026-12-08 · Post Customer / Supplier Balance (Phase 7)

**What staff see:** Utility → Post Customer Balance and Post Supplier Balance (both were Soon) open their Post
Customer / Supplier Beginning Balance: Date, the names with Code and their balance, a Balance box with Add, the list to
post, Remove, Cancel, Post Beg. Balance, Exit.
**How it works:** made-up example: Date 12/08/2026; click SAMPLE BUILDERS (Cust. Balance 0.00), type 1,250.50, Add;
click SAMPLE HOMES (500.00), type -300, Enter; Post Beg. Balance → "Post 2 beginning balances dated 12/08/2026?" →
Post → "Posted 2 beginning balances dated 12/08/2026." The list now shows 1,250.50 and -300.00; SAMPLE BUILDERS' AR
Ledger starts with Beg. Bal 1,250.50, and Payment / Customer's Entry count it in Avail. Balance.
**Rules and messages:** "Type the balance in pesos, e.g. 1,250.50 (below zero = paid ahead)."; "Nothing to post: add a
balance first."; "At most 2,000 balances at a time. Post these in parts."; "That balance is too big." (over ₱10
billion); "That customer is not in the list." — and then nothing is posted. Exit with lines not posted: "Leave without
posting?".
**Why this way:** the opening_balances table (one per customer / supplier, replaced when posted again, like their
bcbal / bsbal) was already there and already counted by the balance, the ledger and the statement; this is their screen
to fill it. All lines post in one transaction so a wrong line never leaves half of them posted. Forward Balance waits
for the owner (PLAN.md → Questions 11): ours already counts the beginning balance, and making it payable through
Payment is their call.
**Where in the code:** `db/balances.rs` (`page`, `post_many`); `commands/balances.rs`; `balancesApi`;
`src/features/balances/PostBalanceScreen.tsx`; menus in `menus.ts`; route in `App.tsx`.
**Tests:** the list shows 0 and never posted, then the posted balance and date; one wrong line posts none; nothing to
post refused. Screen: Add two (one below zero), Post asks then posts the right centavos and empties the list; a bad
amount can't be added; Exit with lines asks; an error keeps the lines.
**Commits (feat/phase-7):** c6c3fe8 "feat: post customer and supplier beginning balances".
**Guide:** line in docs/guide/TODO.md (Phase 7).
**Open:** Forward Balance (Questions 11).

## 2026-12-08 · Fix: Statement of Account could not load (never released)

**What staff see:** Report → Statement of Account showed an error instead of computing the statement or the payment
history. It was found before any release, so no client saw it.
**How it works now:** the two commands behind the screen (`statement_compute`, `statement_history`) are registered in
the app's command list, so Select all / Add / Compute and the Payment History tab work.
**Why it happened:** the commands were written and tested in Rust, and the screen was tested with a stand-in API, but
the step that adds them to `lib.rs` never ran. Neither test layer looks at that list.
**Guard:** a new test (`src/lib/commands.test.ts`) reads `src/lib/api.ts` and `src-tauri/src/lib.rs` and fails when a
command the screens call isn't registered. It failed on exactly these two before the fix.
**Where in the code:** `src-tauri/src/lib.rs`; `src/lib/commands.test.ts`.
**Commits (feat/phase-7):** 00a2efd "fix: statement of account loads again".
**Guide:** nothing to change.
**Open:** none.

## 2026-12-08 · Statement of Account - Customer (Phase 6)

**What staff see:** Report → Statement of Account (was Soon) opens their Statement of Account - Customer: customers on
the left; Company, From / to, Customers Unpaid Inv and Customer - Invoice Payment History on the right; Select all /
Add; the statement with PLEASE PAY THE AMOUNT OF; Cancel, Remove, Compute, Print, Exit.
**How it works:** made-up example: SAMPLE BUILDERS owes on T0001 (₱1,060.00, paid ₱600.00) and T0002 (₱265.00). Click
the name: both show, From = T0001's date, to = today. Select all → the statement: T0001 Amount 1,060.00, Payment
600.00, Balance 460.00, Avail Bal. 460.00; T0002 265.00, 0.00, 265.00, Avail Bal. 725.00; PLEASE PAY THE AMOUNT OF
725.00. Print → "Print this statement?" → Print: their layout with the store, the customer, both lines, PLEASE PAY
₱725.00, the notes and the line to sign. Click T0001, then the Payment History tab: OR-1 ₱600.00, Balance 460.00.
**Rules and messages:** "Inv no T0002 is already on the statement."; "No unpaid invoices from the From date to the to
date."; more than 500 invoices: "A statement takes at most 500 invoices. Pick fewer."
**Why this way:** their printed PLEASE PAY is a sum of the Balance column (`stoact1.frx`, total type Sum), so ours is
the sum of the picked invoices' balances, worked out in Rust from the same paid = payments + returns rule as Payment
and the AR Ledger (`payments::invoices_with`, so the two never disagree). The statement is computed from the database
each time it changes, instead of copying lines into a table like their stoact1, so it can't go stale. Their Update
Balance types a balance over the invoice's; ours never stores a balance, so it stays out (Adjustment does that job).
**Where in the code:** `db/statement.rs` (`compute`, `history`); `db/payments.rs` (`invoices_with`);
`commands/statement.rs`; `statementApi`; `src/features/statement/StatementScreen.tsx`; menus in `menus.ts`; route in
`App.tsx`.
**Tests:** the statement sums the picked invoices' balances, oldest first, with the running Avail Bal.; a CASH or
missing invoice is left out, too many refused, unknown customer refused; the history shows each payment with the
balance left. Screen: Select all → compute → PLEASE PAY → Print; Add, already-on message, Remove; payment history.
**Commits (feat/phase-6):** "feat: statement of account for customers".
**Guide:** line in docs/guide/TODO.md (Phase 6).
**Open:** none.

## 2026-12-08 · Print Inventory by Location and Print Inv. Master List (Phase 6)

**What staff see:** Report → Print Inventory by Location and Print Inv. Master List (both were Soon) open their screens:
Stante Location, Display, Reset, date; the items; Select all / Add; the list to print; Cancel, Remove, Print Short,
Print Long, Exit.
**How it works:** made-up example: RACK1 has SAMPLE ANCHOR (2 PCS, ₱10.00) and SAMPLE BOLT (not counted, ₱5.00).
Print Inv. Master List → RACK1 → Display: ANCHOR Qty 2, Price 10.00, Total 20.00; BOLT Qty blank, Total 0.00; Total
₱20.00. Select all → "All 2 items of RACK1" → Print Long → "Print this Stante?" → Print: long bond, Stante RACK1, the
date, both lines and the Total. Or click BOLT → Add → Print Short: only BOLT.
**Rules and messages:** "SAMPLE BOLT is already in the list to print."; more than 2,000 picked: "That's 2,000 items
already. Use Select all instead."; a print over 10,000 lines: "Too many items to print (N). Pick one Stante Location."
**Why this way:** theirs copies the shown items into a print table (ppibl1 / ppibl2) and prints it with pdfinv1 /
pdfinv2 (short) or the L layouts (long). Ours keeps the list to print in the screen (Select all = one line standing for
the whole location, so we never copy or draw thousands of rows) and asks the database for the lines a page at a time
when printing (RULES §10). Count and Total are summed in SQL: about 1 ms for all 5,305 items of the developmental
database. Short / long bond sets the page size of the print. The shared `PrintList` does the pages.
**Where in the code:** `db/inventory_list.rs` (`page`, picked ids through `json_each`); `commands/inventory_list.rs`;
`inventoryListApi`; `src/features/invprint/InventoryListScreen.tsx` (masterList); menus in `menus.ts`; route in
`App.tsx`.
**Tests:** one location by description, hidden items left out, Total per line and in all, a page at a time, picked ids;
not counted = no qty and no total; too many picks refused. Screen: Display, Add, already-in message, Remove; Select
all → Print Long asks then prints; error with Retry.
**Commits (feat/phase-6):** "feat: print inventory by location and the master list".
**Guide:** line in docs/guide/TODO.md (Phase 6).
**Open:** their master list leaves out items by a `rem01` mark we don't know yet; ask the owner what it is.

## 2026-12-08 · Print Daily Expense and Collected Cheque (Phase 6)

**What staff see:** Report → Print Daily Expense opens their Expense Header (it used to open Transactions → Expenses):
today's expenses with Cash Out, Cash Return, Actual Exp, Name of Employee and Particulars, and Total Expense; Edit,
Delete, Print, Download CSV, Exit. Report → Collected Cheque (was Soon) lists the checks customers paid with.
**How it works:** made-up example: the driver gets ₱1,500.00 for GASOLINE (voucher V-1) and brings back ₱200.00. Print
Daily Expense → click the line → Edit → Cash Return 200 → Update: Actual Exp ₱1,300.00 and Total Expense ₱1,300.00;
Home, Reports and the cash flow now count ₱1,300.00 too. Print → Summary of Daily Expense: V-1, 1,300.00, GASOLINE,
the particulars, the driver; Totals; Prepared by. Collected Cheque → Check Date tab, this month: every check with its
customer, invoice, amount, bank and O.R. no; Total Check Amount.
**Rules and messages:** "The Cash Return must be from ₱0.00 to the Cash Out (₱1,500.00)."; "A stock purchase has no
Cash Return: its amount is what its products cost."; Delete asks "Delete this expense?"; a print of more than 5,000
lines: "Too many lines to print (N). Choose fewer days, or use Download CSV."
**Why this way:** their hsxpns keeps cr (cash out), dr (cash return) and bl (actual) per expense, and the Update button
of the Expense Header writes the cash return. We keep the Cash Out in `amount_cents` and add `cash_return_cents`
(schema v29), so every total (`db::expenses` list and totals, Reports CSV, the Daily Expense view) uses Cash Out −
Cash Return. Both screens are the View engine with a config (one Spec each in `db/views.rs`), so they page and sum in
SQL like the Monitoring views. Printing goes through a new shared `PrintList` (heading, lines, totals, footer, many
pages, short or long bond) that the next reports use too.
**Where in the code:** `db/migrations.rs` (v29); `db/expenses.rs::set_cash_return`; `commands/expenses.rs`
(`expense_cash_return`); `db/views.rs` (DailyExpense, ChecksByIssue / CheckDate / DueDate);
`src/components/PrintList.tsx`; `src/features/views/CashReturnDialog.tsx`, `ViewScreen.tsx` (onRow, expenseEdit,
print), `configs.ts` (dailyExpense, collectedCheque); `menus.ts`.
**Tests:** a cash return lowers the actual expense and the totals, too much or below zero refused; the new views run in
every order with filters and CSV; screen: Edit refuses more than the Cash Out and saves 20,000 centavos, Delete asks
then deletes, Print prints.
**Commits (feat/phase-6):** "feat: print daily expense and collected cheque reports".
**Guide:** line in docs/guide/TODO.md (Phase 6).
**Open:** their Lock by Administrator / Validated wait for log on (Phase 8). Their copied expenses have no cash
return (it is 0 on every row), so the import has nothing to add.

## 2026-12-08 · The Monitoring View screens (Phase 5)

**What staff see:** eleven Monitoring items open their View screens (View Supplier Purchase Entry, Sales Per Item,
Stock Delivery / Transfer, Paid and Unpaid and its supplier one, History Customer / Supplier Purchases, Sales Return,
Purchase Return, Expense by Description, Supplier's DueDate). Before, some opened Reports or Transactions and the rest
were Soon.
**How it works:** made-up example: View Paid and Unpaid opens on UNPAID for this month: T0002, SAMPLE BUILDERS, Cramnt
530.00, Paid 0.00, Balance 530.00, Datedue 30 days later; Total Cramnt / Total Balance ₱530.00. PAID shows T0001
(paid ₱1,060). **by Invref** sorts by invoice number. History of Customer Sales Summary → SELECT CUSTOMER → SAMPLE
BUILDERS → Select: only their invoices; the × beside the name shows everyone again. Click a sale's line: its slip.
**Rules and messages:** 'Check the dates: "to" must be on or after "from".' (at most about ten years); "No …
(dates, choice)." when empty; Download CSV → "Saved to …".
**Why this way:** their eleven screens are the same window with a different SELECT, so ours is one engine
(`db/views.rs`: per view its SQL, columns, orders and totals) and one screen (`ViewScreen` + a config per menu item).
A new view is one Spec and one config. Totals are summed in SQL over the whole range and lines go a page at a time
(RULES §10): the busiest year (32,246 sale lines) counts and sums in about 25 ms on the developmental database.
Paid / Unpaid counts returns as paid, the same rule as Payment and the AR Ledger.
**Where in the code:** `db/views.rs`; `commands/views.rs` (CSV through `save_to_downloads`); `viewsApi`;
`src/features/views/ViewScreen.tsx`, `configs.ts`; menus in `menus.ts`.
**Tests:** every view runs in every order with a filter and its CSV has its columns; paid / unpaid split and totals,
customer filter; Sales Per Item pages newest first with whole-range totals, bad dates and file names refused;
screen: tabs and sort ask again, slip on click, SELECT CUSTOMER filters, empty range.
**Commits (feat/phase-5):** "feat: monitoring view screens with totals and CSV".
**Guide:** line in docs/guide/TODO.md (Phase 5).
**Open:** View Customer Sales-Agent waits for sales agents (Phase 8). Old expenses whose description is no longer in
the Expense Description list can't be picked in Select Description (All shows them).

## 2026-12-08 · AR Ledger - Customer and - Supplier (Phase 5)

**What staff see:** Monitoring → AR Ledger - Customer / - Supplier, like their Customer AR Ledger: the list on the left,
Display Ledger, the ledger on the right, CREDIT LIMIT and Total PDC at the bottom.
**How it works:** made-up example: SAMPLE BUILDERS has CHARGE T0001 ₱1,060.00 and T0002 ₱530.00, then pays ₱600.00 on
T0001 (OR-1) and gets an Adjustment − ₱10.00 "Rounding". Display Ledger shows, newest first: Adjustment -: Rounding
credit 10.00 → Avail Bal. 980.00; Payment T0001 OR-1 credit 600.00 → 990.00; CHARGE T0002 530.00 → 1,590.00; CHARGE
T0001 1,060.00 → 1,060.00.
**Rules and messages:** "Click a customer in the list first." (Display Ledger with nobody picked); "Nothing on this
ledger yet: no CHARGE invoice, payment or adjustment."; Beg. Bal shows only when it isn't ₱0.
**Why this way:** their ledger reads `bcbal` (Beg. Bal), `csntry` (charges) and `chpymnt` (payments); ours reads the
same things from our tables (opening_balances, CHARGE sales / deliveries, payment lines, adjustments, returns) with
the running balance worked out in SQL (a window sum), so the last line always equals the balance on every other
screen. Sent a page at a time (RULES §10); on the developmental database the biggest customer (441 CHARGE invoices)
takes 8 ms.
**Where in the code:** `db/ledger.rs`; `commands/ledger.rs`; `ledgerApi`; `src/features/ledger/ArLedgerScreen.tsx`;
menu in `menus.ts`.
**Tests:** charge → payment → adjustment runs to the balance, payments carry their OR and mode, pages; a supplier
ledger with a delivery and a return; screen: pick → Display Ledger → lines, CREDIT LIMIT, Total PDC; nobody picked.
**Commits (feat/phase-5):** "feat: AR ledgers for customers and suppliers".
**Guide:** line in docs/guide/TODO.md (Phase 5).
**Open:** PRINT of the ledger comes with Phase 6 (Statement of Account).

## 2026-12-08 · Expense Entry: their Voucher (Phase 4)

**What staff see:** Transaction → Expense Entry opens the **Voucher**, like theirs, instead of our expense form.
**How it works:** made-up example: New → Ref. no. V-0001, Expense for LIGHT BILL, Received by TEST CLERK, Amount
1500, M O P Check, Check no. 000123, Bank TEST BANK, Particulars "November" → Save → Yes: "Successfully Save: Ref.
no. V-0001, LIGHT BILL, ₱1,500.00 received by TEST CLERK." The ₱1,500 shows in the Expense lists for that day.
**Rules and messages:** "Type the Ref. no. of the voucher."; "Ref. no. X Already Exist."; "Choose what the expense is
for (Expense for)."; "X is not in the Expense Description list: add it first (Setup ▸ Expense Description).";
"Type who received the money (Received by)."; "Type the Amount (more than ₱0)."; "Type the Check no."; "Pick the
Check Date."; "The Transaction Date can't be in the future."; "Particulars: maximum of 254 characters only
including space."
**Why this way:** a voucher is an expense (theirs writes `hsxpns`, which every expense report reads), so v28 adds the
voucher's boxes to `expenses` instead of a new table: the lists and reports keep working and old expenses keep their
place. Ref. no. is checked by the screen, not a unique index, because their old refs repeat. The old program's
expenses now load the same way (Expense for = their description), so View Expense by Description will group like
theirs.
**Where in the code:** v28 in `db/migrations.rs`; `domain/vouchers.rs`; `db/vouchers.rs`; `commands/vouchers.rs`;
`vouchersApi`; `src/features/vouchers/VoucherScreen.tsx`; menu in `menus.ts`.
**Tests:** boxes tidied and check boxes dropped for Cash; each missing box's message; a check keeps its check;
saved as an expense with its boxes; Ref. no. used once; Expense for must be an active description; screen: locked
until New → messages → Save asks → saved.
**Commits (feat/phase-4):** "feat: expense entry is now the voucher, like the old program".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** amount in words and printing the voucher (Phase 6 Print); Employee list for Received by (8.1); our old
expense form (stock purchase with items) is parked, its rows stay.

## 2026-12-08 · Purchase Return and Edit Delete Purchase Return (Phase 4)

**What staff see:** Transaction → Purchase Return and Edit Delete Purchase Return: the same screens as Sales Return,
with the supplier's words.
**How it works:** made-up example: DR-1001 brought 10 BAG TEST CEMENT at ₱240 from TEST STEEL on CHARGE (₱2,400).
Purchase Return → Inv. Ref. No. DR-1001 → click TEST CEMENT → Qty 2 (Price 240) → Accept → SAVE → Yes: "Successfully
Save: REF. NO PRT1, ₱480.00 back on INV REF NO DR-1001 (TEST STEEL)." Stock −2 (PRTRN); Payment ▸ Supplier shows
DR-1001 owing ₱1,920.
**Rules and messages:** "Type the Inv. Ref. No. of the delivery."; "There is no delivery with INV REF NO …"; "Only N
… can go back: N delivered, N already returned."; "Only N … is in stock." (a counted item never goes below 0);
Edit Purchase: "N of X went back (Purchase Return): the Qty can't go below that…", "INV REF NO … has a Purchase
Return: delete it first…".
**Why this way:** one shared screen (`features/returns`, an adapter per kind) and the same rules as Sales Return, so
the two can't drift apart; the return is tied to the delivery's lines (v27).
**Where in the code:** v27 in `db/migrations.rs`; `db/purchase_returns.rs`; supplier balances in `db/payments.rs`,
`db/payment_edit.rs`; guards in `db/purchase_edit.rs`; `commands/purchase_returns.rs`; `purchaseReturnsApi`;
`purchaseAdapter` in `src/features/returns/adapters.ts`.
**Tests:** return takes stock out and lowers what is owed (and caps a payment); never more than delivered less
returned; edit / delete item / delete all, and Edit Purchase guards; screen: delivery → Qty refusal → SAVE.
**Commits (feat/phase-4):** "feat: purchase returns, with edit and delete".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** their old PRTRN returns aren't loaded as returns (their stock lines are).

## 2026-12-08 · Sales Return and Edit Delete Sales Return (Phase 4)

**What staff see:** Transaction → Sales Return and Edit Delete Sales Return, like their screens.
**How it works:** made-up example: SAMPLE BUILDERS bought 4 BAG TEST CEMENT at ₱265 on CHARGE T0001 (₱1,060). Sales
Return → Inv. Ref. No. T0001 → Enter → click TEST CEMENT → Qty 2, Price 265 → Accept → TOTAL DUE 530.00 → Reason
"Wrong item" → SAVE → Yes: "Successfully Save: REF. NO SRT3, ₱530.00 back on INV REF NO T0001 (SAMPLE BUILDERS)."
Stock +2 (SRTRN); T0001 now owes ₱530 in Payment ▸ Customer and Avail. Balance. In Edit Delete Sales Return, SRT3 →
Find → Qty 1 → Update: stock −1 (SRTRN edited), T0001 owes ₱795.
**Rules and messages:** "Type the Inv. Ref. No. of the sale."; "There is no INV REF NO …"; "Pick the items coming
back first: click one in the invoice's list."; "Only N … can come back: N sold, N already returned."; "Type a Qty more
than 0."; "Type a Price of 0 or more."; "The Date can't be before the invoice's date." / "… in the future.";
Edit Sales: "N of X came back (Sales Return): the Qty can't go below that…", "INV REF NO … has a Sales Return:
delete it first…".
**Why this way:** theirs writes SRTRN lines, a stktrns row, a chpymnt row and lowers csntry's balance; ours keeps the
return and its items tied to the invoice's lines (v26), so what can come back is always exact, and the balance is
invoice − payments − returns everywhere (Payment, Edit/Delete Payment, Avail. Balance). The screens are shared with
Purchase Return (`features/returns`, one adapter per kind).
**Where in the code:** v26 in `db/migrations.rs`; `domain/returns.rs` (shared); `db/sales_returns.rs`; balances in
`db/payments.rs`, `db/payment_edit.rs`; guards in `db/sale_edit.rs`; labels in `domain/stock.rs`;
`commands/sales_returns.rs`; `salesReturnsApi`; `src/features/returns/` (`adapters.ts`, `ReturnScreen.tsx`,
`EditReturnScreen.tsx`).
**Tests:** line amount, room, date and items; return puts stock back and lowers the balance; never more than sold
less returned; edit / delete item / delete all follow and REF. NO not reused; a return counts like a payment for the
invoice; Edit Sales guards; screens: Inv. Ref. No. → Qty refusal → SAVE, Find → Update → Delete All.
**Commits (feat/phase-4):** "feat: sales returns, with edit and delete".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** their old SRTRN returns (143 headers) aren't loaded as returns (their stock lines are). Sales reports still
count the original sale in full (theirs too: View Sales Return is its own screen, Phase 5).

## 2026-12-08 · Stock Transfer In / Out and Edit /Delete Stock Transfer (Phase 4)

**What staff see:** Transaction → Stock Transfer - Delivery Item In opens "Display / Deliveries Entry - For Retail";
Item Out opens "Stock Transfer Qty-out"; Edit /Delete Stock Transfer opens their edit screen (also from the
"Edit/Delete Stock Transfer" button on both).
**How it works:** made-up example: TEST CEMENT has 50 BAG. Item Out → click TEST CEMENT → Qty 2 → Accept → Reason
REPACKED → SAVE → Yes: "Successfully Save: REF. NO STK7, 1 item taken out of stock." Stock 48; Stock Movement shows
STK-- −2 "STK7" REPACKED. Edit → STK7 → Find → TEST CEMENT → Edit → Qty Out 1 → Update → Yes: stock 49 (STK edited
+1). Delete All → stock 50 (STK deleted). STK7 is never given again.
**Rules and messages:** "Add the items first: click one in the list and type its Qty."; "Type a Qty more than 0.";
"Only N BAG of X is in stock." (Item Out, counted items); "Only N … is left: the rest was already sold or moved out."
(taking back a Delivery In); "The Date can't be in the future."; "There is no stock transfer with Ref no / Inv No …".
**Why this way:** theirs writes sale01 lines (STK-+ / STK--) and a stktrns header; ours keeps the transfer and its
items (v25) and writes a stock_moves row for every change, so Stock Movement and stock always agree. No prices:
a transfer moves stock, not money. INV TYPE comes from the menu item, so it can't be picked wrong.
**Where in the code:** v25 in `db/migrations.rs`; `domain/transfers.rs`; `db/transfers.rs` (`save`, `next_ref`,
`find`, `update_line`, `delete_line`, `delete_all`, `update_head`); labels in `domain/stock.rs`;
`commands/transfers.rs`; `transfersApi`; `src/features/transfers/TransferScreen.tsx`, `EditTransferScreen.tsx`.
**Tests:** REF. NO / INV TYPE / sign; clean; in and out move stock with notes; out above stock refused with nothing
saved; edit Qty, delete item, delete all put stock back and REF. NO not reused; taking back sold stock refused;
header update; screens: Item Out flow with the Qty refusal, Delivery In and REMOVE DETAIL, edit Qty Out, Delete All.
**Commits (feat/phase-4):** "feat: stock transfers in and out, with edit and delete".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** their old stktrns headers (11,466) aren't loaded as transfers; their stock lines already are (Stock
Movement).

## 2026-12-08 · Payment Adjustment ▸ Customer / Supplier (Phase 4)

**What staff see:** Transaction → Payment Adjustment ▸ Customer (or Supplier) ▸ Adjustment +, Adjustment - and
Edit/Delete, like their Adjust Payment screens.
**How it works:** made-up example: Sample Builders owes ₱530 (CHARGE T0001). Adjustment + → Start → name "sample" →
pick SAMPLE BUILDERS (code 12) → Inv No. INT-1, Description Interest, Interest Amount 150 → Save → Yes: "Successfully
Save". Avail. Balance ₱680. Adjustment - LESS-1 ₱50 → ₱630. In Edit/Delete, change INT-1 to Less ₱30 → Update →
₱500; Delete LESS-1 → ₱550.
**Rules and messages:** "Pick the customer from the list."; "Type the Inv No."; "Type the Interest Amount." /
"Type the Adjust Payment less Amount."; "Inv No. … Already Exist." (once per customer / supplier, like their
COUNT(inv) check); "The Date can't be in the future."; Edit/Delete: "Are you sure you want to Update this Entry?",
"Successfully Update", "Are you sure you want to Delete this Entry?", "Successfully Deleted".
**Why this way:** theirs writes AdjPy+ / AdjPy- rows in the payment table, not tied to an invoice; ours keeps them in
their own table (v24 `adjustments`) and adds them to the balance (plus − less), so invoices and payments stay exact.
Their old data has no adjustments, so nothing to import.
**Where in the code:** v24 in `db/migrations.rs`; `domain/adjustments.rs`; `db/adjustments.rs` (`save`, `list`,
`update`, `delete`, `net_with`), `db/payments.rs` (`owed_with` adds them); `commands/adjustments.rs`; `adjustmentsApi`;
`src/features/payments/AdjustmentScreen.tsx`, `EditAdjustmentScreen.tsx`; menus `adjust-*`.
**Tests:** clean (blank Inv No., amount, future date, length), plus/minus sign; balance with plus and less, newest
first, search; Inv No. once per customer; update and delete follow in the balance, other party refused; screens:
Start → pick → Save, supplier words, Edit → Update, Delete.
**Commits (feat/phase-4):** "feat: payment adjustments for customers and suppliers".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** none.

## 2026-12-07 · Edit/Delete Payment ▸ Customer / Supplier (Phase 4)

**What staff see:** Transaction → Edit/Delete Payment ▸ Customer (or Supplier) opens their Edit / Delete Customer
Payment: a Search box, the grid of every invoice paid (newest first), the boxes below and Edit / Cancel / Update /
Delete / Exit.
**How it works:** made-up example: Payment ID 7 paid ₱530 on T0001 and ₱270 on T0002 (OR-55). Click the T0002 row →
Edit → Amount 500, Mode Check, Bank Test Bank, Check number 0042 → Update → Yes: "Successfully Updated". T0002's balance
goes from ₱790 to ₱560, the T0001 row now also shows Check 0042 (same Payment ID), and Payment ID 7 totals ₱1,030.
Delete the T0002 row → Yes: T0002 is unpaid ₱1,060 again; Payment ID 7 keeps only T0001.
**Rules and messages:** "Type the Amount."; "The Amount ₱… is more than INV REF NO …'s balance (₱…)."; the same
checks as Payment Entry (OR Number for customers and used once, bank / check number / check date, no future date);
"Check Number … Already Exist (Payment ID N)." (theirs: one check number per customer), now also in Payment Entry;
"That payment is no longer saved: search again.".
**Why this way:** their grid is one row per invoice paid (chpymnt) and Update rewrites the check details on every row
of the same Payment ID; ours keeps those details once on the payment, so editing one row changes them for all (said on
screen). Moving a payment to another customer or invoice would break balances: delete and pay again instead.
**Where in the code:** `db/payment_edit.rs` (`list`, `update`, `delete`, `check_unused`), `db/payments.rs` (save
checks the check number), `commands/payment_edit.rs`, `paidApi`, `src/features/payments/EditPaymentScreen.tsx`,
menu `edit-payment-customer` / `edit-payment-supplier`.
**Tests:** list newest first with each row's limit, search by invoice and OR; update amount and shared details with
balances and payment total following; too much / used OR / used check / no amount refused with nothing changed;
delete gives the balance back and the last row takes the payment; screen: columns, Edit → Update with the check, too
much, Delete, Search.
**Commits (feat/phase-4):** "feat: edit or delete a customer or supplier payment".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** none.

## 2026-12-07 · Payment ▸ Customer / Supplier, and submenus (Phase 4)

**What staff see:** Transaction → Payment ▸ Customer (or Supplier) opens their Payment Entry: the list on the left, the
unpaid invoices on the right with Select all / Add, the invoices to pay with Compute / Cancel / Remove / Save, and the
red "Customer - Payment Entry" band. Payment, Edit/Delete Payment and Payment Adjustment in the Transaction menu are
submenus that open under their item. Setup → Customer now fills Avail. Balance and PDC.
**How it works:** made-up example: SAMPLE BUILDERS has CHARGE T0001 ₱530 (Nov 1) and T0002 ₱1,060 (Nov 5). Click them →
Select all → Add: TOTAL AMOUNT ₱1,590.00. TOTAL PAYMENT 800 → Compute: T0001 ₱530, T0002 ₱270. Mode Cash, OR Number OR-55
→ Save → Yes: "Payment ID 7 saved: ₱800.00 from SAMPLE BUILDERS." T0002 now shows Balance ₱790, and their Avail.
Balance is ₱790. A supplier paid by check: pick Test Bank → Check Number 000120 fills in; dated next month → saved as a
PDC, and the bank's next number becomes 000121.
**Rules and messages:** "Pick the unpaid invoices first (tick them, or Select all), then Add."; "Type the TOTAL
PAYMENT."; "Type the OR Number (the receipt given to the customer)." (customers only); "OR Number … is already used
(Payment ID N)."; "Choose the Bank of the check.", "Type the Check Number.", "Type the Check Date.", "The Check Date must
be within a year of the Date of Payment."; "The TOTAL PAYMENT ₱… is more than the TOTAL AMOUNT of the invoices picked
(₱…)."; "An invoice picked is already paid or no longer this one's: pick the invoices again."; no future Date of
Payment. Edits: "This invoice has ₱800.00 in payments, so its total can't go below that…", "INV REF NO … has
payments: delete them first…", and a paid invoice keeps its customer / supplier and CHARGE.
**Why this way:** their chpymnt applies a payment to chosen invoices and keeps each invoice's balance; we store the
payment once and its share per invoice (payment_lines), so a balance is always total − payments and can't drift.
Oldest first matches their Compute. OR Number unique per customer side (PLAN). Cash / Check only, like their list.
**Where in the code:** v23 in `db/migrations.rs` (payments, payment_lines); `domain/payments.rs` (`clean`, `spread`,
`is_pdc`, `next_check_no`), `domain/money.rs` (`pesos`); `db/payments.rs` (`unpaid`, `save`, `owed_with`, `paid_on`,
`next_check`, `next_id`); guards in `db/sale_edit.rs`, `db/purchase_edit.rs`; balances in `db/parties.rs`;
`commands/payments.rs`; `src/features/payments/PaymentScreen.tsx`; submenus in `menus.ts` (`items`, `itemsOf`) and
`MenuBar.tsx`.
**Tests:** clean (OR for customers, check boxes, PDC, future date), spread oldest first and too much, next check number
keeps zeros; unpaid with due dates, a payment spread and balances follow, OR once / paid / too much refused with
nothing saved, supplier check moves the bank number and counts as PDC; edits refused below payments; screens: Select
all → Add → Compute → Save, too much, supplier check number; menus: submenu opens and picks, every item and path has a
NAVIGATION row.
**Commits (feat/phase-4):** "feat: payments from customers and to suppliers".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** old payments from their program aren't loaded yet in the developmental database (their csntry / chpymnt):
until then old CHARGE invoices look unpaid there. Their supervisor log on in Payment Entry comes with 8.1.

## 2026-12-07 · Edit/Delete Purchase (Phase 4)

**What staff see:** Transaction → Edit/Delete Purchase opens their Edit Delete Purchase Entry: Ref. Invoice Number, the
delivery's items, an item row with Edit / Update / Delete Item, and the delivery row (Date, Inv No., Supplier, Total
Amount, Inv. Type, Terms, Remarks and Balance Soon) with Edit, Update, Delete All, Cancel, Exit.
**How it works:** made-up example: DR-1001 from Test Steel brought 20 BAG cement at ₱250 and 5 KLS nails at ₱250 with ₱2
freight (TOTAL DUE ₱6,250, TOTAL FR ₱10). Edit the cement → Qty 18, U-Price 240 → Update: 2 BAG come back out of stock
("Dlvry edited", −2), TOTAL DUE ₱5,570. If 60 of the 75 BAG were sold since, Delete All says "Only 15 BAG of … is left:
the rest of this delivery was already sold." and changes nothing.
**Rules and messages:** "There is no delivery with INV REF NO X."; "This is the delivery's only item: use Delete All to
delete the delivery."; the already-sold refusal above (only for counted items; NaN items may go on); header: supplier
from the list, TERMS 1 to 365 for CHARGE, no future date. An edit never changes the item's saved Cost / Retail Price.
**Why this way:** same pattern as Edit/Delete Cust. Sales Entry; refusing to take back sold stock follows our rule for
the old Stock purchase expenses (no minus stock from a correction).
**Where in the code:** `db/purchase_edit.rs`, `commands/purchase_edit.rs`, `src/features/purchases/EditPurchaseScreen.tsx`.
**Tests:** find / edit / delete line with stock and totals, prices untouched; Delete All refused when sold, else gives
back and frees the number; header supplier, type and due date. Screen: edit with the stock sentence, refusal shown,
header update.
**Commits (feat/phase-4):** "feat: edit or delete a saved purchase".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** once Payment ▸ Supplier exists, refuse deleting a paid delivery and show Remarks / Balance.

## 2026-12-07 · Purchase Entry (Product Delivery Entry) (Phase 4)

**What staff see:** Transaction → Purchase Entry opens a copy of their Product Delivery Entry: the black stock list
with red Cost Price / Retail Price headers on top; below, Search Stock Description, Date, INV TYPE, INV REF NO, P. O.
Number, TERMS Day(s), Due date, SUPPLIER, ADDRESS, the delivery's lines with TOTAL DUE and TOTAL FR, and REFRESH,
REMOVE DETAIL, SAVE, CLOSE. Before, this menu opened our Expenses screen with a Stock purchase form.
**How it works:** made-up example: click TEST CEMENT (cost ₱240, retail ₱265, 50 BAG) → Qty 20, Price 250, Selling Price
275, Freight 5 → Accept: TOTAL DUE ₱5,000.00, TOTAL FR ₱100.00. INV TYPE CHARGE, TERMS 30 → Due date 30 days after the
Date. INV REF NO DR-1001, SUPPLIER Test Steel (ADDRESS fills in) → SAVE → Yes: cement is now 70 BAG, cost ₱250, retail
₱275; Stock Movement shows "Dlvry" +20 from Test Steel at ₱250; Price history shows both changes with "Product Delivery
Entry, INV REF NO DR-1001".
**Rules and messages:** "Add an item first: click it in the list and Accept its Qty."; "Type the INV REF NO (the
supplier's invoice or delivery receipt number)."; "INV REF NO DR-1001 Already Exist." (checked when leaving the box and
on SAVE, unique among deliveries); "Choose the SUPPLIER."; "… is not in the supplier list: pick one from the list (new
suppliers are added in Setup → Supplier)."; "Type the TERMS of this CHARGE delivery: 1 to 365 Day(s)."; "The delivery
date can't be in the future."; "… has two different Selling Prices on this delivery."; "… is hidden: show it in
Product Entry first."; Qty box: "Type a Qty above 0." etc. CASH deliveries have TERMS 0 (Due date = Date).
**Why this way:** replica first (their dlvntry adds stock and sets list_price_g / unit_price / fr on save); one
transaction so a failure leaves stock and prices untouched; freight kept per unit and apart from TOTAL DUE like
their TOTAL FR. The payable (CHARGE, due date) is stored now so Payment ▸ Supplier and the supplier ledgers can use it.
**Where in the code:** v22 in `db/migrations.rs` (purchases, purchase_items); `domain/purchase.rs` (`clean`, `line`,
`totals`), `db/purchases.rs` (`save`, `ref_used`, `set_price`), `commands/purchases.rs`; `domain/stock.rs` (Dlvry
labels); `src/features/purchases/PurchaseScreen.tsx`; menu in `menus.ts`.
**Tests:** due date from terms, blank boxes, future date, line and totals limits; save adds stock, sets and logs prices,
move with supplier and cost; same prices log nothing; Already Exist; unknown supplier, hidden item, two selling prices
refused with nothing saved. Screen: their columns, Qty box → totals → SAVE sends the delivery, checks and Already
Exist, REMOVE DETAIL and CLOSE guard.
**Commits (feat/phase-4):** "feat: purchase entry like their product delivery entry".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** Adjust Retail Price as a separate supervisor step comes with log on (8.1); is their INV REF NO unique per
supplier or for all deliveries? (ours: all, like their MSTREF check; owner).

## 2026-12-07 · Edit/Delete Cust. Sales Entry (Phase 4)

**What staff see:** Transaction → Edit/Delete Cust. Sales Entry opens their Edit Delete Sales Entry: a Ref. Invoice
Number box, the invoice's items in a white grid, an item row (Code, Description, UM, Qty, S-Price, Amount) with Add
Item (Soon), Edit, Update, Delete Item, then SALES AGENT (Soon) and Encode by, and the invoice row (Date, Inv No.,
Customer, Total Amount, Inv. Type, Terms, Remarks and Balance (Soon)) with Edit, Update, Delete All, Cancel, Exit.
**How it works:** made-up example: INV REF NO T0002dr, CHARGE to Sample Builders: 4 BAG cement at ₱265 and 2 KLS nails at
₱85, less ₱10 invoice discount = ₱1,220. Click the cement → Edit → Qty 3, S-Price 250 → Update → Yes: 1 BAG goes back to
stock (Stock Movement: "SALES edited", +1), the invoice is now ₱750 + ₱170 − ₱10 = ₱910 and VAT is worked out again; the
₱10 discount is shared ₱8.15 / ₱1.85 over the lines. Delete Item on the nails gives 2 KLS back. Delete All gives every
item back ("SALES deleted") and frees the number T0002dr. Edit on the invoice row → Inv. Type CASH → Update: it becomes a
CASH invoice paid in Cash, customer Cash / Walk-in.
**Rules and messages:** "Type the Ref. Invoice Number."; "There is no INV REF NO X9."; "Type a Qty above 0 for … (to
take it off, use Delete Item)."; "The discount on … is more than its new amount."; "This is the invoice's only item:
use Delete All to delete the invoice."; "The invoice discount is more than the items left. Delete the whole invoice
(Delete All) and encode it again."; the header uses Customer Sales Entry's checks ("A CHARGE invoice needs the
CUSTOMER.", "Choose the TERMS of this CHARGE invoice.", "The invoice date can't be in the future."). Only invoices from
Customer Sales Entry (with an INV REF NO) are found. The invoice discount stays the peso amount it was saved with.
**Why this way:** theirs changes the invoice but not stock (PLAN: "ours must give stock back"); every change is one
transaction with a stock_moves row so counts can always be explained. A deleted slip number is never reused (the next
number now comes from SQLite's sequence), so old Stock Movement lines never point at a different sale.
**Where in the code:** `domain/sale_edit.rs` (`line_amount`, `retotal`), `db/sale_edit.rs` (`find`, `update_line`,
`delete_line`, `delete_invoice`, `update_header`), `commands/sale_edit.rs`, `db/sales.rs` (next slip number),
`domain/stock.rs` (kind labels), `src/features/billing/EditSalesScreen.tsx`.
**Tests:** line amount and retotal (discount kept and spread, VAT); find, unknown numbers; edit moves the difference
both ways with the customer on the move; Delete Item and the only item; Delete All gives everything back, frees the
number, never reuses the slip number; header checks and CASH ↔ CHARGE. Screen: find, not found, Edit → Update with the
stock sentence, Qty 0 refused, Delete Item / Delete All wording, header update.
**Commits (feat/phase-4):** "feat: edit or delete a saved customer sales entry".
**Guide:** line in docs/guide/TODO.md (Phase 4).
**Open:** once Payment ▸ Customer exists, refuse deleting a CHARGE invoice that has payments, and show Remarks (PD/UP)
and Balance.

## 2026-12-07 · Product Entry in the Stock Maintenance layout (Phase 3)

**What staff see:** Setup → Product Entry looks like their Stock Maintenance: a row of boxes on top showing the clicked
item (Category, Description, Stock Code, Um, Unit Price, Cash Price in red, Credit, Price A, Price B, Stante Location),
the black grid with green text below (their columns, plus Stock on Hand at the end), and Add New, Cancel, Save, Edit,
Update, Delete, Exit, then Add stock and Price history. A Find box and Show hidden sit over the grid.
**How it works:** made-up example: click "TEST HAMMER" → the boxes show it (Cash Price 350.00…). Edit (or double-click)
opens the item window as before; Save there updates the grid and the boxes. Delete → "Are you sure you want to Delete
TEST HAMMER?" → Yes: hidden (can't be sold, old invoices keep it); with Show hidden on, pick it → Bring back.
**Rules and messages:** unchanged from the item window; prices not set are blank in the grid (theirs shows .00).
**Why this way:** replica first. The item window stays because it carries what theirs lacks (board-foot lumber price,
VAT, stock count, reorder level, Generate code), so Cancel / Save / Update in the row stay grey (written in Parity).
**Where in the code:** `src/features/products/ProductsScreen.tsx`, `.stockbox` and `.entry__extra` in `app.css`, `App.tsx`
(Exit).
**Tests:** their columns and buttons in order, boxes fill on click, Edit enabled only with a pick; Delete asks and hides,
Bring back; paging; Price history from the row of buttons.
**Commits (feat/phase-3):** "feat: product entry in the old stock maintenance layout".
**Guide:** line in docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-07 · Invoice Control (Phase 3)

**What staff see:** Setup → Invoice Control opens a copy of the old screen (Control No., Start, End, No of Booklet; Start,
Go, Save, Remove, Cancel, Exit) with the saved booklets listed below. Customer Sales Entry's save dialog says which
booklet the INV REF NO is in, and warns in red when it is in none.
**How it works:** made-up example: Start → Control No. 13, Start 20601, End 20750 → Go: three booklets of 50 (13:
20601–20650, 14: 20651–20700, 15: 20701–20750), No of Booklet 3. Remove 15 → Save → Yes: "Saved 2 booklets." Later, an
invoice with INV REF NO 20605 shows "INV REF NO 20605 (Booklet 13)" when saving; 99999 shows "INV REF NO 99999 is not in
any invoice booklet (Setup → Invoice Control). Check the number." and can still be saved. Refs with letters (T0001dr)
are never checked. With no booklets saved, nothing is shown.
**Rules and messages:** whole booklets of 50 only, at most 500 per Go; Save is all or nothing and refuses a Control No.
or numbers already saved ("…clashes with saved Control No. 14 (20651 to 20700)."). See FEATURES for every message.
**Why this way:** their sales screen looks the booklet up, but they have 88 booklets and 221,254 invoice numbers, so it
can't have refused numbers outside a booklet: a warning keeps the check without blocking a sale. Question for the owner.
**Where in the code:** v21 in `db/migrations.rs`; `domain/invoice_control.rs` (`plan`, `booklet_count`, `ref_number`),
`db/invoice_control.rs` (`save`, `list`, `booklet_of`), `commands/invoice_control.rs`;
`src/features/setup/InvoiceControlScreen.tsx`, `BillingScreen.tsx` (save dialog).
**Tests:** Go's booklets, whole booklets only, all-digit refs; save, newest first, clashes refused and nothing kept;
booklet of a number, outside, letters; screen: Start / Go / Remove / Save, number checks, Exit guard; Customer Sales
Entry: booklet named, warning shown.
**Commits (feat/phase-3):** "feat: invoice control for paper invoice booklets".
**Guide:** line in docs/guide/TODO.md.
**Open:** did their program refuse an INV REF NO outside the booklets? (owner)

## 2026-12-07 · Bank Name, Setup Location, Expense Description (Phase 3)

**What staff see:** four Setup items that were Soon now open copies of the old screens: BANK NAME ENTRY, CUSTOMER BANK
NAME ENTRY, Setup Location (Stante Location, Category, Unit Measurement side by side) and Expense Header. Each has its
box(es), a Find box, the black grid and Start, Save, Edit, Update, Delete (Remove in Expense Header), Cancel; one Exit.
**How it works:** made-up example: BANK NAME ENTRY → Start → Bank Name "TEST BANK", Starting Bank Account No. "0001" →
Save → "TEST BANK was saved." Click it → Edit → "0009" → Update. Delete → Yes: it leaves the list; Start → "test bank" →
Save brings the same one back. Setup Location's Stante list starts with every Stante already typed on products
(FRONT003…). Category: Start → "Glass" → Save adds a category (Product Entry offers it at once).
**Rules and messages:** "Type the Bank Name." (or Stante Location / Description); "Bank Name TEST BANK is already in the
list."; "The starting number may have only digits, letters and dashes (at most 30)."
**Why this way:** replica first. One list table (v20 `setup_lists`) for the four simple lists keeps the code small; the
cheque screens (Phase 4) read the banks, Expense Entry reads the descriptions. Their Setup Location fails to open on
their PC; ours works. Category rename / delete and a Um list you can change would touch products: left Soon.
**Where in the code:** v20 in `db/migrations.rs`; `domain/setup_lists.rs`, `db/setup_lists.rs`,
`commands/setup_lists.rs`; `src/features/setup/SetupListPanel.tsx`, `SetupListScreen.tsx`, `menus.ts`, `App.tsx`.
**Tests:** names required in the screen's words, bank numbers; lists kept apart, update, hide and bring back, Stante seed;
screen: bank Start / Save / Edit / Update / Delete, Expense Header's Remove, Setup Location's three parts, Exit guard,
load error with Try again.
**Commits (feat/phase-3):** "feat: bank names, setup location and expense descriptions".
**Guide:** line in docs/guide/TODO.md.
**Open:** Category Edit / Delete and a changeable Um list (owner to decide if needed).

## 2026-12-07 · Supplier's Entry and Customer's Entry (Phase 3)

**What staff see:** Setup → Supplier and Setup → Customer open copies of the old screens: boxes on top (Cust. no.,
Company, Address, Contact no., and Credit Limit for customers), the black grid with green text below, and Add New,
Cancel, Save, Edit, Update, Delete, Exit. A **Find** box searches the grid.
**How it works:** made-up example: Add New → Company "NEW SUPPLY" → Save → "Save new Suppliers Name?" Yes → "NEW SUPPLY
was added (Cust. no. 360)." (360 = their biggest number + 1). Its ledger starts today at ₱0.00, like their Save. Click
SAMPLE BUILDERS → Edit → Credit Limit 7,500 → Update → Yes: saved as ₱7,500.00. Delete → Yes: gone from the grid and from
the CUSTOMER suggestions, but old invoices still show it; Add New "Sample Builders" again brings the same record back
(same Cust. no.). A customer first typed in Customer Sales Entry gets the next Cust. no. too.
**Rules and messages:** "Type the Company name."; "There is already a customer named …"; "Credit Limit must be a number
(e.g. 5000)."; "Credit Limit can't be below zero."; "\"Cash / Walk-in\" is for sales without a customer…".
**Why this way:** replica first (owner, 2026-12-04). Delete hides instead of deleting, because sales and purchases point
at them (same rule as products). Avail. Balance and PDC need payments, so they show — until Phase 4.
**Where in the code:** `domain/parties.rs` (`Party`, `clean`), `db/parties.rs` (`list`, `save`, `hide`, `next_code`),
`db/customers.rs` (`ensure` gives a code, `search` skips hidden), `commands/parties.rs`;
`src/features/parties/PartyEntryScreen.tsx`, `menus.ts`, `App.tsx`, `.entry*` in `app.css`.
**Tests:** rules; next code and opening balance; unique names and Update; Delete hides and Add New brings back; search and
paging; a sale's new customer gets a code; screen: old columns and buttons, Save / Update / Delete dialogs, search,
empty and error states.
**Commits (feat/phase-3):** "feat: supplier's entry and customer's entry in the setup menu".
**Guide:** line in docs/guide/TODO.md.
**Open:** Avail. Balance and PDC (Phase 4 Payment).

## 2026-12-07 · Stock on Hand check (Phase 2)

**What staff see:** Settings has a **Stock on Hand check** panel when the old data left items to check: "265 items to
check, biggest difference first", a table (Item code, Description, Um, Theirs, From history, Difference) and two
buttons per row, **Keep theirs** and **Use history**. When all are done the panel disappears.
**How it works:** made-up example: TEST HAMMER's history (last count + deliveries − sales ± transfers) adds up to 12, but
the old program said 10 (editing or deleting a sale there never gave stock back). Loading the data kept their 10 and wrote
a closing line −2 "Stock on Hand in the old system". **Keep theirs**: stock stays 10, the line is marked "(checked)".
**Use history**: a Count +2 "Stock on Hand check: the history's number kept" is logged, stock becomes 12, the line is
marked checked. NaN items (not counted yet) are never listed.
**Rules and messages:** each line is decided once; deciding it again (two windows) says "That item was already checked.
Press Try again to see the list now."
**Why this way:** PLAN Phase 2: their stored stock drifts, so the owner picks per item; their number stays until they do.
**Where in the code:** v19 index in `db/migrations.rs`; `db/stock_check.rs` (`list`, `decide`); `commands/stock.rs`;
`src/features/settings/StockCheck.tsx`. Measured on the developmental database: 265 items, the list in under 5 ms.
**Tests:** list shows theirs and the history's, keeping changes nothing, deciding twice is refused; using the history is
a logged count and stock still equals its moves; NaN items not listed; the panel hides when empty, a pick removes the
row, Show more, already-checked error with Try again.
**Commits (feat/phase-2):** "feat: stock on hand check after loading the old data".
**Guide:** line in docs/guide/TODO.md.
**Open:** the owner decides at go-live with the full copy; until then it shows the developmental database's 265.

## 2026-12-07 · Send data to developer (Phase 2)

**What staff see:** Settings → Export all data has a new first button, **Send data to developer**. It saves the same
.zip in Downloads, opens the folder with the file selected, and opens their email app with a new email to the developer
(subject "Big A Lumber and Hardware: data for the developer", a note naming the file). Staff drag the file in and press
Send. Store details has a new box, **Developer's email (for Send data to developer)**.
**How it works:** made-up example: the email is dev@example.com. Pressing the button at 9:30 on 7 Dec saves
lumber-pos-data-2026-12-07-0930.zip, shows it in Downloads, and opens a `mailto:` link to dev@example.com. A mail link
can't attach a file, so the email's text says to drag it in. The green note says "…The email to dev@example.com is
open: attach that file and press Send."
**Rules and messages:** no email typed: "Type the developer's email in Store details above and press Save, then try
again." A wrong one is refused on Save ("Developer's email doesn't look right (like name@example.com)."). No email app:
"The file is saved (…), but no email app opened. Email it to … yourself."
**Why this way:** after go-live there are no USB trips (PLAN Phase 2 step 6). The repo is public, so the developer's
email is typed at install, never in the code. The opener plugin is used from Rust only: the page gets no new permission.
**Where in the code:** `domain/store.rs` (`developer_email`), `domain/export.rs` (`developer_mail`),
`commands/export.rs` (`send_to_developer`), `lib.rs` (opener plugin), `SettingsScreen.tsx`; RULES §5.
**Tests:** the email check; the mail link is encoded and names the file; the screen asks for the email first, then says
the email is open.
**Commits (feat/phase-2):** "feat: send data to the developer from settings".
**Guide:** line in docs/guide/TODO.md.
**Open:** nothing.

## 2026-12-07 · Opening balances kept per customer and supplier (Phase 2)

**What staff see:** nothing yet. This is the base for Utility → Post Customer / Supplier Balance and Forward Balance
(Phase 7) and the AR Ledgers (Phase 5).
**How it works:** each customer or supplier has at most one opening balance: a date and the amount owed on it (below
zero = paid ahead). Made-up example: Sample Builders, 1 Jan, ₱1,500.00. Posting again (say 1 Jun, −₱50.00) replaces it,
like the old program's `bcbal` / `bsbal`. The AR Ledger will start at that date with that amount, then list the charges
and payments after it, as their ledger does.
**Rules and checks:** refused for someone not in the list ("That supplier is not in the list.") and for amounts over
₱10 billion.
**Why this way:** in their data every opening balance is ₱0.00 and only the date matters (where the ledger starts), so
we keep both and copy their one-row-per-party rule.
**Where in the code:** v18 in `db/migrations.rs`; `db/balances.rs` (`post`, `get`).
**Tests:** posting again replaces it, customer and supplier ids don't mix; refused for an unknown party or a huge amount.
**Commits (feat/phase-2):** "feat: keep an opening balance per customer and supplier".
**Guide:** nothing yet (no screen).
**Open:** PDC on hand at go-live comes with Payment (Phase 4).

## 2026-12-07 · Suppliers and customer details from the old program (Phase 2)

**What staff see:** Settings → Import from old system also takes **dbo.s1.txt** (their supplier table). The preview
says "…; 3 suppliers" and the done note "…, and 3 suppliers". Customers now come in with their Cust. no, Contact no and
Credit Limit too. Nothing else changes on screen yet: Supplier's Entry and Customer's Entry (Phase 3) will show them.
**How it works:** the old `c1` (customers) and `s1` (suppliers) tables have the same ten columns (code, company,
amount, contact person, address, contact no, credit limit, …, active). One reader handles both: only active rows
(`actv` = Y), names squeezed, the same name twice kept once. Made-up example: `C1|SAMPLE BUILDERS|…|0917|2500|…|Y`
becomes customer "SAMPLE BUILDERS", Cust. no C1, Contact no 0917, Credit Limit ₱2,500.00. A credit limit that can't
be read is set to 0 and listed in Check these first ("Credit Limit "abc" can't be read: set to 0.").
Every sale now also records which customer it was for (`sales.customer_id`); sales saved before this update are linked
by name when the app updates. Walk-in sales have none.
**Rules and checks:** suppliers have no credit limit. Codes are kept up to 20 characters, contact numbers up to 60.
**Why this way:** the AR Ledger, payments and Statement of Account (Phases 4–6) need each sale tied to a customer
record, not just a typed name, and Purchase Entry needs a supplier list like theirs.
**Where in the code:** v17 in `db/migrations.rs` (`suppliers`, customer columns, `sales.customer_id` + backfill);
`domain/legacy.rs` (`add_suppliers`, `parties`), `db/legacy.rs`, `commands/legacy.rs`, `db/customers.rs` (`ensure`
returns the id), `db/sales.rs`; `src/features/settings/LegacyImport.tsx`.
**Tests:** customers keep code, contact and limit; suppliers from s1 without a limit; the import saves both; a charge
sale points at its customer; v17 links older sales by name.
**Commits (feat/phase-2):** "feat: import suppliers and customer details from the old program".
**Guide:** line in docs/guide/TODO.md.
**Open:** an old sale whose name differs from the customer list (extra spaces, typos) stays unlinked until the
real cleanup merges customers (Phase 2 step 3).

## 2026-12-07 · Stock on Hand NaN: not counted yet (Phase 2)

**What staff see:** an item whose stock nobody knows shows **NaN** in red as its Stock on Hand in Product Entry,
Customer Sales Entry's list and Stock Movement (list, beside the name, and a yellow note over the ledger); hovering
explains it. Home shows "N items have Stock on Hand NaN (not counted yet)" with **Open Product Entry**. The Qty box
says it can still be sold. Edit → Stock on Hand starts empty with "NaN: type the count".
**How it works:** made-up example: an item came from the old program with Stock on Hand −3. It is imported as NaN
(stock 0, `stock_counted` 0). Staff sell 2 at the counter: allowed, no "only N left" check, still NaN (the hidden
number moves to −2). Staff count 15 on the shelf and type 15 in Edit: a **count** row of +17 is logged in Stock Movement
and the item shows 15 from then on. Typing 0 when the hidden number is already 0 still logs a count (+0) so the day it
was counted shows.
**Rules and checks:** NaN items are never "low on stock" (unknown is not low). Import from old system turns blank,
unreadable or minus stock into NaN ("Stock on Hand is below zero (−3): imported as NaN (not counted yet)."). Saving
Edit with the box empty keeps NaN; a typed number (0 or more) is a count.
**Why this way:** the owner's rule (2026-12-06): never a guessed 0 or a minus number. A flag beside the number (instead
of storing NaN, which SQLite turns into NULL) keeps every stock sum and stock move working, and the count simply
switches it off. Reports that total stock (Phase 6) will skip NaN items and say how many.
**Where in the code:** v16 in `db/migrations.rs`; `db/products.rs` (`stock_counted`, `not_counted`, `LOW_WHERE`,
`apply_count`), `db/sales.rs` (counter check), `domain/legacy.rs` + `db/legacy.rs` (import), `db/stock.rs` (ledger
item); `src/lib/format.ts` (`stockText`, `NOT_COUNTED_HINT`), `HomeScreen.tsx`, `ProductsScreen.tsx`, `ProductForm.tsx`,
`StockDialog.tsx`, `BillingScreen.tsx`, `QtyBox.tsx`, `StockMovementScreen.tsx`, `LegacyImport.tsx`.
**Tests:** a NaN item is never low and its first count makes it known (logged even at +0); the counter sells it and it
stays NaN; import makes minus and unreadable stock NaN; Home note and Open Product Entry; Edit starts blank, saves no
count when blank and a count when typed; Customer Sales Entry shows NaN and the Qty box note.
**Commits (feat/phase-2):** "feat: show stock nobody has counted yet as NaN".
**Guide:** line in docs/guide/TODO.md.
**Open:** log on (8.1) will show the NaN count when staff log on, as the owner asked.

## 2026-12-07 · Mode of Payment and Ref No. in Customer Sales Entry (1.3, owner's request)

**What staff see:** Transaction → Customer Sales Entry has a new row at the bottom of the form, under Encode by:
**MODE OF PAYMENT** (Cash, GCash, MariBank, Bank transfer, Cheque) and **REF NO.** For Cheque the label reads
"REF NO. (Cheque no.)". With INV TYPE CHARGE the mode shows "Paid later (CHARGE)" and both are greyed. The Billing
question adds e.g. "· GCash Ref No. 1029384756", the slip prints the mode and "Ref. no.", and Monitoring → View
Customer Sales Entry (and its CSV) has **Mode of Payment** and **Ref No.** as the last two columns.
**How it works:** made-up example: INV REF NO 1201, one bag of cement ₱265.00, MODE OF PAYMENT GCash, REF NO.
1029384756 → saved with `payment_method` "GCash", `reference` "1029384756", paid ₱265.00, change ₱0.00. It still
counts as **Cash** (paid now) in View Customer Sales Entry: only CHARGE goes to Credit. The columns already existed
in `sales` (the counter screen used them), so no migration.
**Rules and checks:** every mode but Cash needs its number. The screen asks first ("Type the Ref No. of the GCash
payment." / "Type the cheque number in Ref No.") and the database checks again (`settle`: "Enter the reference
number of the payment." / "Type the cheque number in Ref No."). A CHARGE invoice is always saved as Charge whatever
was picked; a CASH invoice sent as Charge is refused ("A CASH invoice is paid now: pick its Mode of Payment.").
After SAVE (Next invoice) the mode goes back to Cash and REF NO. empties.
**Why this way:** the old billing window had no payment mode (they recorded it only in Payment Entry for charges);
the owner wants to know how each cash invoice was paid. Added as a row at the end so nothing on their screen moves
(PLAN → Parity). Cheque uses the same Ref No. box rather than a separate Bank / Check Date: those belong to Payment
▸ Customer (Phase 4), where a dated cheque becomes a PDC.
**Where in the code:** `domain/sale.rs` (`MariBank`, `Cheque`, `needs_reference`, `label_of`), `domain/invoice.rs`
(`payment_method`), `db/sales.rs` (checkout, `EntryRow.payment_method` / `reference`), `db/reports.rs` (CSV columns),
`src/features/billing/BillingScreen.tsx` (`MODES_OF_PAYMENT`), `src/features/salesview/ViewSalesEntryScreen.tsx`,
`src/lib/format.ts` (`PAYMENT_LABELS`).
**Tests:** MariBank and Cheque need their number; CASH keeps the picked mode and CHARGE is owed; a GCash or cheque
invoice is refused without it and saved with it (db); the screen lists the five modes, refuses a blank Ref No.,
shows it in the confirm, sends it, resets after Next invoice and greys it on CHARGE; the view and CSV show both.
**Commits (feat/phase-1):** 5c2d87f "feat: mode of payment and ref no. in customer sales entry".
**Guide:** line in docs/guide/TODO.md.
**Open:** whether a cheque on a CASH invoice should also ask the bank and cheque date (comes with Payment ▸ Customer,
Phase 4).

## 2026-12-06 · Old system history in every screen; low stock fixed

**What staff see:** Stock Movement lists an item's whole history from the old system: every sale (SALES), delivery
(Dlvry, with the supplier and unit cost), stock transfer (STK-- out, STK-+ in), return (SRTRN, PRTRN) and stock count
(Count, "Beg. Bal (counted)"). Where the old program's Stock on Hand differs from what the movements add up to, one last
line "Stock on Hand in the old system" brings the balance to it. Purchase Entry / View Supplier Purchase Entry list the
old deliveries as Stock purchases with their items, and the expense screens list the old expenses. Home and Reports
count low stock right.
**How it works:** made-up example: an item counted at 10 on 1 March, then a delivery of 20 and sales of 5 and 3 shows
Count → 10, Dlvry +20 → 30, SALES −5 → 25, SALES −3 → 22; if the old program said 21, a last line −1 → 21. This is
how their own Stock Movement worked (their count in BPROD, then every line since except DELETED), checked against their
data: it matches their Stock on Hand for almost every item. Old moves keep their Customer / Supplier and price in two
new `stock_moves` fields (v14). The screen shows the newest 1,000 lines; older ones are added into Beg. Bal (CSV has
all). Low stock was counting items whose warn level is 0 (stock 0 ≤ 0) and stopped at 100 while saying 100: now a
level of 0 means no warning, and the real count is shown with the 100 lowest.
**Rules and messages:** "Showing the newest N of M lines (the older ones are counted in Beg. Bal). Pick a shorter Show
period, or Download CSV for every line." Product Entry: the warn level box says "0 = no warning".
**Why this way:** the owner found Stock Movement empty while View Customer Sales Entry had years of sales: the history
had only been loaded into sales. The rule (CLAUDE.md, "Everything copied from the store is organized, loaded and shown")
now covers every screen: each copied table is loaded where a built screen shows it. Price history now sends the newest
500 sales (was 2,000) and finds them through an index (v15), per RULES.md §10.
**Where in the code:** `db/migrations.rs` (v14, v15), `db/stock.rs` (party and price, newest lines kept),
`domain/stock.rs` (kind labels), `db/products.rs` (`is_low`, `low_stock` total), `HomeScreen.tsx`, `ReportsScreen.tsx`,
`ProductForm.tsx`, `StockMovementScreen.tsx`, `db/prices.rs`. Loading scripts are private (`old-system/tools/`).
**Tests:** old-system moves show supplier, price and kind; too many lines keep the newest with the rest in Beg. Bal;
level 0 is no warning and the total counts every low item; Home and Reports mocks updated.
**Commits (feat/phase-1):** "feat: show the store's whole stock history and fix low stock".
**Guide:** TODO line "Old system history in every screen".
**Open:** loading customer balances, payments and suppliers waits for their screens (AR Ledger, Payment, Supplier's Entry).

## 2026-12-06 · View Customer Sales Entry pages while scrolling; speed rules (RULES.md §10)

**What staff see:** Monthly and Yearly open without lag. The newest 200 lines show first; scrolling near the bottom
loads the next 200 ("Showing the newest 200 of N lines (the totals count them all); scroll for more" with a
**Show more** button). Total Cash / Credit / Cost / Profit still count every line of the range.
**How it works:** measured on the developmental database (real size): reading a whole year took ~83 ms and its first
200 lines ~8 ms; the lag was sending ~5,000 lines (~0.5 MB) to the screen and drawing them. Now `sales_entries` takes
`offset` / `limit` (200 by default, at most 1,000) and returns that page plus the totals of every line; the screen
asks for the next page when a marker under the grid comes near (IntersectionObserver), and drops an answer for an
older Trandate (‹ › clicked quickly).
**Rules and checks:** none new for staff.
**Why this way:** paging newest first is the simplest fix where the time was spent; a cache wasn't needed (the query is
already fast) and could show old totals. The owner asked for a rule so every screen is built this way: RULES.md §10
(speed), pointed to from CLAUDE.md.
**Where in the code:** `db/sales.rs` (`entries` offset / limit, `ENTRY_PAGE`), `commands/sales.rs`, `src/lib/api.ts`,
`ViewSalesEntryScreen.tsx` (`loadMore`, sentinel, request counter). Rules: `docs/RULES.md` §10.
**Tests:** `db::sales` pages continue where the last ended and keep the totals; screen: Show more appends the next
page in order, a late answer for an older range is dropped.
**Commits (feat/phase-1):** ed75a12 "perf: open a month or year of sales right away".
**Guide:** TODO line for View Customer Sales Entry.
**Open:** Stock Movement shows up to 5,000 lines of one item: page it the same way when the history of deliveries and
sales is loaded into it.

## 2026-12-06 · Newest first everywhere (View Customer Sales Entry, Stock Movement print and CSV, CSV downloads)

**What staff see:** View Customer Sales Entry lists the newest day first, and in a day the latest invoice first
(Display by Description: newest day first, then by Description). Stock Movement's PRINT and Download CSV now read
newest first like the screen (Beg. Bal last). Reports → Download sales / items / expenses CSV: newest first.
**How it works:** made-up example: invoices A-1 and B-2 today and 0-OLD yesterday show A-1 / B-2 (latest first),
then 0-OLD. A year shown with more than 5,000 lines now shows the newest 5,000 (totals still count every line).
**Rules and checks:** none new.
**Why this way:** the owner reads the latest first on every list (their old screens were oldest first; Parity row updated).
**Where in the code:** `db/sales.rs` (`entries_with` order), `db/reports.rs` (CSV orders), `domain/stock.rs` (`csv`),
`StockMovementScreen.tsx` (print).
**Tests:** `db::sales` entries newest day first; `db::reports` sales CSV newest first; `domain::stock` CSV newest first.
**Commits (feat/phase-1):** c4691ba "feat: newest date at the top of every list".
**Guide:** TODO line "newest date at the top everywhere".
**Open:** none.

## 2026-12-06 · Past sales in the developmental database; warn levels from a year of sales (Phase 2)

**What staff see:** nothing (dev app only). View Customer Sales Entry in `pnpm dev` now shows their sales from 2011 to
their last data day (pick Yearly and a year). "Warn when stock is at or below" is set on every item sold in the last
year of data.
**How it works:** `old-system/tools/import_sales_history.py` runs at the end of `rebuild_dev_db.sh`: one sale per old
sale number (receipt "OLD-<number>"), their INV REF NO (blank when it repeats an earlier one, kept in the reference),
INV TYPE (CASH / CHARGE → Cash / Charge), TERMS, customer, P.O.; each line with its price, qty, amount and Unit Cost,
pointing at the item with that code, or the kept item of a merge, or a hidden item for a code no longer in their list.
Stock on Hand is not changed (their stock is already after these sales). Warn level = 14 days of average sales over
the last 365 days of data, at least 1 if sold at all (made-up example: 52 sold in a year → 2).
**Rules and checks:** impossible years (typing errors) are skipped and counted; dates kept as they are (their clock may be off).
**Why this way:** the owner expected the copied history in the app; we had copied it but never loaded it. A 90-day
window left slow sellers at 0 (no warning).
**Where in the code:** no app code changed; private scripts in `old-system/tools/`; PLAN.md Phase 2 checklist.
**Tests:** none (private data); checked sales per year, foreign keys and integrity.
**Commits (feat/phase-1):** ac896d7 "docs: past sales in the dev database".
**Guide:** nothing staff see.
**Open:** deliveries, transfers and payments history (Stock Movement and AR Ledger still start from the import);
View Customer Sales Entry shows the first 5,000 lines of a year (totals count all).

## 2026-12-06 · Developmental database rebuilt from their real data (Phase 2)

**What staff see:** nothing (dev app only). Product Entry in `pnpm dev`: their items with their real codes,
categories, Stante and Stock on Hand, "Warn when stock is at or below" set from sales, and their customers.
(Counts and names stay in `old-system/`: the repo is public.)
**How it works:** `old-system/tools/rebuild_dev_db.sh` (private; dev app closed): `build_dev_database.py` cleans
their export (`old-system/raw/sql/stock_mstr.txt`, `category.txt`, customers and sales from `data/bigA.sqlite`) into
`old-system/export-clean/`, then the app's own importer loads it into a fresh `developmental_database.db`, then reorder
levels are set. Rules: active items only; one item per clean name (NEW / NEW n / OLD dropped, "1-1/2" = "1 1/2"; kept:
has a Cash Price, then NEW n > NEW > plain > OLD, then sold most recently) with the group's stock added up; minus stock
anywhere in a group = NaN (0 for now, listed in `nan-stock.csv`); category from the item code's first 3
letters when theirs is blank; category names "A&B" = "A & B"; reorder level = 14 days of the item's average sales over
its last 90 days (e.g. 9 sold in 90 days → 2). Dates kept as they are (their clock may be off).
**Rules and checks:** the script refuses to run with the dev app open; a backup of the old dev file goes to
`old-system/dev-db-backup-<date>/`. Reports for the owner: `merges.csv`, `no-price.csv`, `nan-stock.csv`.
**Why this way:** the owner's rule (CLAUDE.md): the dev database is their real data, cleaned to look final, and the same
script later makes their real `app.db`. The stand-in (OLD-#### codes, 0 stock, "Others") made the app look wrong.
**Where in the code:** no app code changed. CLAUDE.md (developmental database rule), PLAN.md Phase 2.
**Tests:** none (private data); checked: no repeated names, no minus stock, integrity ok.
**Commits (feat/phase-1):** 26b6e45 "docs: make the dev database the store's real data, cleaned", 757b1c4 (store names out of the log).
**Guide:** nothing staff see.
**Open:** NaN stock feature (marks the listed items); categories that look like the same thing (a singular and a
plural name) and items with no category: owner decides; items with no Cash Price (`no-price.csv`).

## 2026-12-06 · Developmental database cleaned, plan for cleaning the real data (Phase 2)

**What staff see:** nothing (the dev app only). In `pnpm dev`: one item per name (no
"… NEW", "… NEW 1", "… OLD"), every Stock on Hand 0, no sales yet.
**How it works:** `old-system/tools/clean_dev_database.py` (private) on the dev file with the app closed:
removes the practice sales and their stock moves and price changes; merges names that differ only by NEW /
NEW n / OLD or "1-1/2" vs "1 1/2" (keeps the newest variant's prices and code: NEW n > NEW > plain > OLD), e.g.
made-up example: TEST BAR NEW / NEW 1 / OLD (₱100 / ₱100 / ₱102) → TEST BAR at ₱100 (code of NEW 1); then the
same name in two units keeps the real one (the bag item, not a "pc" copy); sets stock to 0. Lists in `old-system/notes/dev-db-merges-2026-12-06*.csv`.
Backup first: `old-system/dev-db-backup-2026-12-06/`.
**Rules and checks:** the script refuses any file not named `developmental_database.db`.
**Why this way:** the owner found NEW / NEW 1 / OLD confusing and wants no minus stock. The practice data had
no real counts (all 0); the minus numbers came only from our practice sales.
**Where in the code:** no app code changed; PLAN.md → Phase 2 (data path step 3, NaN stock).
**Tests:** none (practice data, private script); checked with SQLite: no repeated names, no NEW / OLD names,
no negative stock, integrity and foreign keys ok.
**Commits (feat/phase-1):** 50e6f6a "docs: plan for cleaning the store data and nan stock". Replaced the same day by the entry above.
**Guide:** nothing staff see.
**Open:** the owner should check merges where prices differ a lot (maybe a box and a piece).

## 2026-12-06 · Stock Movement newest first and graph; Trandate shows at once (1.1 follow-up, View Customer Sales Entry)

**What staff see:**
- Stock Movement: the newest line is on top and **Beg. Bal** is the last line. A **Table / Graph** switch above the
  lines; Graph draws Avail Bal. after each movement as steps, with the number on each step, the dates under it and
  the part below 0 shaded red ("Below 0: sold before it came in").
- View Customer Sales Entry: no **Display** button. Picking a Trandate from or to shows those days at once, and
  Daily / Monthly / Yearly go grey (no button lit). Clicking one of them lights it up and shows that period again.
  **Display by Description** now turns the sort on (blue) and off.
**How it works:** a wrench with Beg. Bal 0, 3 sold on 12/04, 1 sold on 12/06: the table reads 12/06 (-4), 12/04 (-3),
Beg. Bal (0) from the top; the graph goes 0 → -3 → -4 left to right, in the red part. The screen only reverses the
lines it got; PRINT STOCK MOVEMENT and Download CSV stay oldest first like the old printout.
**Rules and checks:** a wrong Trandate range ("to" before "from", more than a year) still shows the warning and loads nothing.
**Why this way:** the owner reads the latest movement first and wanted to see the stock over time. The Display button
did nothing that picking the dates couldn't; Display by Description is a different sort, so it stays (old screen).
**Where in the code:** `src/features/stock/StockChart.tsx` (`StockChart`, `stockTicks`), `StockMovementScreen.tsx`,
`src/features/salesview/ViewSalesEntryScreen.tsx` (`typeDates`, `toggleByDescription`), `PeriodPicker` `active` prop,
`.report__pickers.is-off` and `.stockchart__*` in `app.css`.
**Tests:** Stock Movement order and graph (labels, below-0 shading, Table back), `stockTicks`; View Customer Sales Entry
typed dates load at once and grey Daily, Display by Description on / off, a wrong range loads nothing.
**Commits (feat/phase-1):** bf6097e + b6b620c "feat: newest stock movement first, a stock graph, and instant sales dates".
**Guide:** two TODO lines (Stock Movement, View Customer Sales Entry).
**Open:** none.

## 2026-12-06 · Stock Movement: Show period and Stock on Hand (1.1 follow-up)

**What staff see:** Monitoring → Stock Movement. Next to the item's name: **Show** with All (default), This year,
This month, This week, Today, Custom. Custom brings back the From / To boxes, then Display Ledger. The item list
has a third column, **Stock on Hand**, and the picked item's name shows "Stock on Hand: -4 PC" (red below 0).
**How it works:** each choice is a From / To: on Sunday 12/06/2026, This week = 11/30 (Monday) to 12/06, This month
= 12/01 to 12/06, This year = 01/01 to 12/06, All = from the first movement. Picking one shows the ledger at once;
**Beg. Bal** is the balance before From (e.g. a wrench with 3 sold on 12/04 and 1 on 12/06: Today shows Beg. Bal -3,
then -4).
**Rules and checks:** Custom: "To" must be on or after "From" (same message as before); an empty From = first movement.
**Why this way:** the owner asked for All / year / month / week / day / custom. The blank From box looked like today's
date and confused the reader, so From / To show only with Custom. Stock on Hand sits in the list so a minus count is
seen before opening the ledger.
**Where in the code:** `src/features/stock/StockMovementScreen.tsx` (`PERIODS`, `periodDates`), `.stockmove__onhand` in `app.css`.
**Tests:** `StockMovementScreen.test.tsx`: Show periods call the ledger with the right start, Stock on Hand in list and
label, `periodDates` (week from Monday, month from the 1st).
**Commits (feat/phase-1):** 4e72f85 "feat: show stock movement by year, month, week or day, with stock on hand".
**Guide:** TODO line for Stock Movement.
**Open:** none.

## 2026-12-06 · Developmental database (Phase 2, the data path)

**What staff see:** nothing. Only the developer's `pnpm dev` app changes: its status bar shows
"Developmental database: practice data, not the store's" in amber.
**How it works:** the dev app's file is now `developmental_database.db` (in the dev app's own data folder,
`com.dann.lumberpos.dev`). The first time it starts, its old `app.db` (and `-wal` / `-shm`) is renamed to the new
name, so nothing typed so far is lost. Store apps keep `app.db` and never look for the other file.
**Rules and checks:** the rename happens once, only when the new file doesn't exist yet; a later `app.db` is never touched.
**Why this way:** we don't have all of their data yet (the copy from the store is incomplete). We keep building on a
practice copy we may edit freely, and the name makes it impossible to mix it up with the store's data. When all their
data is copied and cleaned with the owner, the store starts on a fresh `app.db` from the cleaned export (PLAN.md →
Phase 2 → The data path).
**Where in the code:** `src-tauri/src/db/mod.rs` (`database_file`, `adopt_dev_file`), `src-tauri/src/lib.rs`,
`src/App.tsx` (status bar), `.statusbar__dev` in `app.css`.
**Tests:** `the_dev_app_renames_its_old_file_once_and_keeps_its_data`.
**Commits (feat/phase-1):** 15f3ac5 "chore: keep the dev app's data in developmental_database.db".
**Guide:** nothing staff see.
**Open:** the next visit to the store: copy all data, check counts on their screens (`old-system/VISIT-2-GET-THE-DATA.md`).

## 2026-12-06 · Pencil on list prices, new cost, profit in the graph (1.2 / 1.3 follow-up)

**What staff see:**
- Customer Sales Entry list: hover a row and a small **pencil** shows at the left of Unit Price, Retail
  Price and Credit Price. Clicking it opens "Change Retail Price" (or Unit / Credit): "TEST TINSNIP · Retail
  Price now ₱340.00", a box with the new price, "Save price changes it in Product Entry and Price history
  right away. Old sales keep their price.", Cancel / Save price. Clicking the row itself still opens the
  Qty box. The pencils are hidden while the Date is an earlier day (those are old prices).
- Qty box, New Retail Price of this item: a **New Unit Price (cost)** box, filled with today's cost.
- Price history graph: Retail (Cash) Price and Unit Price (cost) as two step lines, the gap between them
  shaded green (red if the price is under cost) with "profit ₱194.00 (57%)" written in it; each step is
  one set of prices.

**How it works:** made-up example: TEST TINSNIP Retail ₱340.00, cost ₱146.00. Pencil on Unit Price → 150 →
Save price: Product Entry's cost becomes ₱150.00 at once and Price history gets "Unit Price ₱146.00 →
₱150.00, Customer Sales Entry (price list)"; lines of that item in Customer Query Details are priced
again. Qty box: Price 360, New Retail Price, New Unit Price (cost) 155, SAVE INV 1234: both prices change
with the invoice (one transaction), the line is costed at ₱155.00, so its profit is ₱205.00.

**Rules and messages:** "Type a price above 0." (Retail above 0; Unit / Credit 0 or more); "Type the Unit
Price (cost) above 0."; a new cost without a New Retail Price is refused: "A new Unit Price (cost) for X is
set together with its New Retail Price."; Price A / B stay in Product Entry ("That price is changed in
Product Entry.").

**Why this way:** owner's request: change prices where they are seen, but "even if they accidentally
clicked it, nothing gets wrong", so the pencil (on hover, as they suggested) opens a box and nothing is
saved until Save price. The graph shows both prices because the owner wants to see the profit, not only
the price.

**Where in the code:** `domain/sale.rs` `LineAdjust.new_cost_cents`, `new_cost` → `db/sales.rs`
(`quote_with` costs the line, `save_new_retail_prices` saves the cost) → `db/prices.rs` `set_one` →
`commands/prices.rs` `product_set_price` → `api.ts` `pricesApi.set`, `LineAdjust.newCostCents` →
`billing/GridPriceBox.tsx`, `BillingScreen.tsx` (pencil cells, `gridEdit`), `QtyBox.tsx`;
`PriceHistoryDialog.tsx` `PriceChart`; `components/Icon.tsx` `pencil`.

**Tests:** domain `new_cost`; db: one price changed with its history, wrong prices refused; new cost saved
with the invoice and costs the line (profit, history note). Screen: pencil asks, Cancel saves nothing,
Save price saves and the list shows it; Qty box sends the new cost; graph has both prices and the profit
labels.

**Commits (feat/phase-1):** 0f778ab "feat: change list prices with a pencil and see profit in the graph".

**Guide:** two TODO lines.

**Open:** none.

## 2026-12-06 · Disc in the Qty box, clearer price graph (1.2 / 1.3 follow-up)

**What staff see:** the Qty box has a **Disc** box under Price (filling the empty space on the left). Type
50 for ₱50.00 off the line or 5% for five percent; Total changes as you type. In Price history the graph
now shows each price as its own step of the same width, the price written above it (₱350.00, ₱340.00),
dotted lines where it changed, "before" at the left, the change dates in between and "now" at the right.
The scale starts near the lowest price, not at ₱0.

**How it works:** made-up example: TEST TINSNIP Retail ₱350.00 since Dec 4, changed to ₱340.00 today at
10:22. Before, the graph spread Dec 4 → now by time, so today's change sat in the last pixel and the
₱0–₱400 scale made ₱10 look flat. Now it is two halves: ₱350.00 on the left, ₱340.00 on the right, on a
₱330–₱360-ish scale. Sales sit as dots inside the step they belong to. Unit Price (cost) is drawn dashed
only when it fits that scale; otherwise the legend says "Unit Price (cost) now ₱146.00: see Price
changes below". Qty box: Qty 2 × ₱25.00, Disc 10% → Total ₱45.00; the line gets the ₱5.00 discount.

**Rules and messages:** "Disc: pesos (e.g. 50) or a whole percent (e.g. 5%).", "The discount is more than
the line."; a discount that goes below the Unit Price (cost) needs the tick, same as in the grid (also
checked again on SAVE).

**Why this way:** owner's screenshots: the empty space under Total was the natural place for a discount,
and "I don't get the graph… the line graph isn't visible": a time scale hides recent or small changes; a
step per price shows every change.

**Where in the code:** `QtyBox.tsx` (Disc box, `onAccept(…, { discount, belowCostOk })`),
`BillingScreen.tsx` `accept`, `PriceHistoryDialog.tsx` `PriceChart`, `fitTicks`; styles
`.pricechart__value`, `.pricechart__cut`.

**Tests:** Qty box Disc (percent Total, wrong text refused, peso discount sent with the line); graph (a
change a minute old is its own step in the middle, price labels, before/now, no ₱0 on a ₱340–₱375 item);
`fitTicks`.

**Commits (feat/phase-1):** 16f7ad9 "feat: discount in the qty box and a clearer price graph".

**Guide:** two TODO lines.

**Open:** none.

## 2026-12-06 · Prices of the Date in Customer Sales Entry (1.2 follow-up)

**What staff see:** change the **Date** to an earlier day and the note under it adds "**The prices shown are
the prices on that day** (from Price history)". Unit Price, Retail Price and Credit Price in the grid, the Qty
box choices and TOTAL DUE use that day's prices; SAVE charges them.

**How it works:** example (sample item): Retail ₱350.00 until Dec 5, then ₱300.00 (a New Retail Price on
Dec 6). Encoding a Dec 4 invoice with Date Dec 4: the grid shows ₱350.00 and the line is charged ₱350.00;
the Unit Price (cost) of Dec 4 is stored on the line, so View Customer Sales Entry's profit is that day's.
Rule (`domain::prices::value_at`), per price: the last change on or before noon of the Date; before the
first change, the price it replaced (an item added later: its first price); no history: today's price. The
Date is sent as noon of that day (as before), so a price changed later on the same day doesn't count.

**Rules and messages:** a New Retail Price on an invoice with an earlier Date is refused: "A new Retail Price
is set on today's invoices. The Date is not today." (and the choice is hidden on screen).

**Why this way:** the owner's request after New Retail Price: an invoice typed late must be charged what
the item cost that day, not today's price. Price history (1.2) already keeps every change, so no new table.

**Where in the code:** `domain/prices.rs` `value_at` → `db/prices.rs` `prices_at`, `dated` → `db/sales.rs`
`quote_with(…, prices_at)`, `quote_at`, `checkout` (passes the invoice's Date) → `commands/sales.rs`
`cart_quote(pricesAt)`, `commands/prices.rs` `products_prices_at` → `src/lib/api.ts` → `BillingScreen.tsx`
(`pricesAt`, `shown`), `QtyBox.tsx` (`allowNewRetail`).

**Tests:** domain: the price on a day from the changes (on the moment, before the first, no history). db: an
invoice dated before a change is charged the old price and cost (profit too), the quote and the grid prices
agree, today uses today's price, New Retail Price refused on a past Date. Screen: the note, the grid at that
day's prices, the quote sent with the Date.

**Commits (feat/phase-1):** c2f73e8 "feat: price an invoice with an earlier date at that day's prices".

**Guide:** one TODO line.

**Open:** the stand-in data has no price history before its import, so earlier days show today's prices
until real history builds up (or Phase 2 imports their old price lists).

## 2026-12-06 · New Retail Price from Customer Sales Entry, and Price history in the Qty box (1.2 / 1.3 follow-up)

**What staff see:** in the Qty box (and the Change price box), once a different price is typed, two choices:
**Only this invoice (special price, discount)**, which asks a reason as before, or **New Retail Price of
this item**, which asks no reason and says "Saved in Product Entry and Price history when you SAVE. Old
sales keep their price." The line shows "· New Retail Price" in green. At the top right of the Qty box a
**Price history** button opens the item's changes and graph; Close goes back to the Qty box with what was
typed still there.

**How it works:** made-up example: TEST TINSNIP Retail ₱350.00, cost ₱146.00. Type Price 300, pick New
Retail Price, Accept, SAVE invoice 1234. In the same transaction: the line is charged ₱300.00 as an
ordinary sale (list price ₱300.00, no override, no reason), Product Entry's Cash Price becomes ₱300.00, and
Price history gets "Cash Price ₱350.00 → ₱300.00, Customer Sales Entry, INV REF NO 1234". If the SAVE is
refused (e.g. INV REF NO used), no price changes. Earlier invoices keep ₱350.00.

**Rules and messages:** only from Retail Price ("A new Retail Price for X is set from Retail Price, not
another price choice."); a price above 0; below the Unit Price (cost) needs the tick ("The new Retail Price
of X is below its Unit Price (cost)."); one item with two different new prices on one invoice: "X has two
different new Retail Prices on this invoice."

**Why this way:** the encoder asked for a way to say "this is the new price", not only a one-time override
(their screenshots, 2026-12-06). Saving it with the invoice (not at Accept) means a cancelled invoice changes
nothing, and the price history keeps the old price, the owner's main worry (1.2).

**Where in the code:** `domain/sale.rs` `new_retail_price` (+ `LineAdjust.new_retail_price`) →
`db/sales.rs` `quote_with` (prices the line at the new price) and `save_new_retail_prices` (UPDATE + 
`db::prices::record`) → `src/lib/api.ts` `LineAdjust.newRetailPrice` → `QtyBox.tsx`, `PriceEditBox.tsx`,
`BillingScreen.tsx`; `components/Modal.tsx` `headerAction` for the Price history button.

**Tests:** domain: becomes the shelf price with no reason; refused without a price, off Retail, zero, below
cost unconfirmed. db: saved with the invoice, history note, old sale keeps its price; refused invoice
changes nothing; two new prices refused. Screen: choice, no reason, sent to the quote, line tag; Price
history opens and Close keeps the Qty.

**Commits (feat/phase-1):** 93cc420 "feat: set a new retail price while encoding an invoice".

**Guide:** two TODO lines.

**Open:** none.

## 2026-12-06 · Typing in Customer Query Details, Override in the Qty box (1.3 follow-up)

**What staff see:** in **Transaction → Customer Sales Entry**, the **Qty**, **Uprc** and **Disc** of each
line in Customer Query Details are boxes: click, type, Enter (or click away) applies it, Esc puts it back.
In the Qty box the **Price** can be typed: typing picks **Override** by itself, a **Reason for the new
price** box appears, and below cost a tick. Everywhere, quantities show as 2 or 0.5 (not 2.00) and amounts
with the peso sign (₱25.00).

**How it works:**
- Qty: any number above 0, up to 3 decimals. Their real sales have ½ and ¼ quantities on about 1 line in
  13 (half a kilo of nails), so whole numbers only would break their work; only the display changed.
- Uprc typed in the grid: the same as the list price takes the override off. Another price needs a
  reason: if the line has none yet, the Change price box opens with the price filled in and the cursor in
  Reason. A line that already has its reason takes the new price straight away.
- Disc typed in the grid: "50" = ₱50.00, "5%" = 5 percent, "" or "0" = none.
- Below the Unit Price (cost) after the change: the Change price box opens for the tick; nothing changes
  on the line until Accept. Example: item ₱25.00, cost ₱7.00, Qty 1, Disc 20 → ₱5.00 < ₱7.00 → the box asks.
  Disc 2 → ₱23.00, applied at once.
- Qty box Override: e.g. Qty 2, Price 6 (list ₱25.00, cost ₱7.00) → Total ₱12.00, reason "damaged", tick
  → line ₱6.00 × 2. Adjust Retail Price reopens the box on Override; picking Retail Price again goes back to
  the list price. A discount already on the line stays.
- The same preview math is in one place (`lineMath.ts`); the database checks everything again on SAVE
  (`db::sales::checkout`, unchanged).

**Rules and messages:** "Qty: type a number above 0." · "Uprc: type a price above 0." · "Disc: pesos (e.g.
50) or a whole percent (e.g. 5%)." · "The discount is more than the line." · in the Qty box: "Type the price
to charge (above 0).", "Say why the price was changed (e.g. suki, damaged, bulk).", "This sells below the
Unit Price (cost). Tick the box to confirm."

**Why this way:** the owner (via the encoder, 2026-12-06) wants Customer Query Details editable and the
Qty box's Override usable, typed where the eye already is. Theirs has Override only for a supervisor; that
waits for log on (8.1). The reason and the below-cost tick stay, so a typed price never slips through
without them. "Encode by" is greyed ("Soon", with a note naming Phase 8) instead of a box anyone can type
any name in: with log on (8.1) it fills itself from the logged-on user and the admin sees it in the
activity log. Until then new invoices save it empty (older ones keep what was typed).

**Where in the code:** `src/features/billing/lineMath.ts` (preview math, parse Qty / Disc) →
`QtyBox.tsx` (Override) → `PriceEditBox.tsx` (focus on Reason) → `BillingScreen.tsx` (`CellInput`,
`typeQty` / `typePrice` / `typeDisc`) → `billing/format.ts` (₱) and `lib/format.ts` `qty` for every grid. No
Rust or schema change.

**Tests:** `BillingScreen.test.tsx`: typed Qty (2.5, refused 0), a typed price asks its reason then goes
straight in, Disc 10%, SAVE sends it; Esc puts a cell back; a too-big discount; below cost asks the tick;
typing in Price picks Override (reason, tick, sent to the quote); Adjust Retail Price reopens on Override.
Other screens' tests updated for ₱ and 2 / 0.5.

**Commits (feat/phase-1):** 32c3d28 type qty, price and discount · the next commit greys out Encode by.

**Guide:** three TODO lines (typing in the grid, Override in the Qty box, ₱ and quantities).

**Open:** should a customer's ADDRESS typed on an invoice update an existing customer? Today only a new
customer is saved (with its address); an existing one keeps its old address.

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
