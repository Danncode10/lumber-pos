# Guide: not written up yet

Changes staff will see or do that the guide (in the app: **Guide**, top bar) doesn't explain yet.
Every feature, change or bug fix that changes a screen, a step or a message adds a line here in the
same commit. `/update-guide` writes them into the guide (with pictures) and then deletes them here.

How to add one (newest at the bottom):

```
- [ ] <date> · <screen, menu path> · <what changed, in plain words> · guide: <new section | update "<chapter> → <section>"> · log: <WORKLOG entry title> · <commit or branch>
```

How it works inside (examples, messages, rules) is in that `docs/WORKLOG.md` entry: read it before writing.

**Grouped by phase** (owner, 2026-12-07): the guide is written one phase at a time, later, while the owner explores
the app. Each phase starts with **How to get around**: in plain words, which menu and screen each new thing is in and
what to click, so it can be followed in the app before the guide pages exist. Add new lines under their phase.

Changes that staff never see (refactors, tests, build) don't go here.

## Pending

### Phase 1: the owner's first features

**How to get around.** Everything is in the old menus along the top.
- **Transaction → Customer Sales Entry** is where invoices are encoded. New here: type a line's **Qty**, **Uprc** or
  **Disc** right in Customer Query Details (Enter applies, Esc puts it back); **Disc** under TOTAL DUE gives a discount
  on the whole invoice; the Qty box has **Price history** (top right), a **Disc** box and **Override** (type a price in
  Price); the pencil on a price in the list changes the item's price; **MODE OF PAYMENT** and **REF NO.** are the last row
  of the form (GCash, MariBank, Bank transfer, Cheque need the Ref No.).
- **Monitoring → Stock Movement** shows an item's whole history (or the blue **Stock Movement** link in Customer Sales
  Entry for the picked item).
- **Setup → Product Entry** → an item → **Price history** shows its price changes and graph.
- **Monitoring → View Customer Sales Entry** lists every line sold, with Mode of Payment and Ref No. at the end.
- **Settings → Export all data** saves everything in one .zip in Downloads.

- [ ] 2026-12-05 · Reports · "Discounts given" now includes line discounts from Customer Sales Entry (the number may be higher than before) · guide: update "Reports" tiles, if it lists them · log: Reports: "Discounts given" counts line discounts too · 99a9d2f
- [ ] 2026-12-05 · Monitoring → View Customer Sales Entry · a discount on the whole invoice is taken off each line's Cash / Credit and profit (in proportion), so Total Cash = what was paid · guide: update "View Customer Sales Entry" (reading the columns) · log: Discount on the whole invoice · baa6b22
- [ ] 2026-12-05 · Reports · Sales by category and Best sellers are now after discounts (hint under the list says so) and add up to Total sales · guide: update "Reports" if it explains these lists · log: Discount on the whole invoice · 763d26b
- [ ] 2026-12-05 · Transaction → Customer Sales Entry · new Disc under TOTAL DUE: discount on the whole invoice (pesos or %), Subtotal shown beside it, tick to confirm when it sells below cost; the Billing confirm shows it · guide: update "Customer Sales Entry" (new step: discount on the invoice, with a picture) · log: Discount on the whole invoice · d4311de
- [ ] 2026-12-06 · Transaction → Customer Sales Entry · Qty, Uprc and Disc are typed right in Customer Query Details (Enter applies, Esc puts back; Disc takes 50 or 5%); a new price without a reason or below cost opens Change price · guide: update "Part 1 → 3. Change the price on a line" and "4. Give a discount on a line" (no click-to-open box any more), new step "change the Qty of a line" · log: Typing in Customer Query Details, Override in the Qty box · feat/phase-1
- [ ] 2026-12-06 · Transaction → Customer Sales Entry, Qty box · Override works: typing in Price picks Override, a reason is asked, below cost needs a tick · guide: update "Customer Sales Entry" (Qty box step) and "Part 1 → 3" · log: Typing in Customer Query Details, Override in the Qty box · feat/phase-1
- [ ] 2026-12-06 · every screen with amounts or quantities · quantities show as 2 / 0.5 (not 2.00), amounts with ₱ · guide: retake pictures that show amounts · log: Typing in Customer Query Details, Override in the Qty box · feat/phase-1
- [ ] 2026-12-06 · Transaction → Customer Sales Entry · Encode by is greyed with "Soon": it will fill itself with whoever is logged on (Phase 8); staff no longer type it · guide: update "Customer Sales Entry" (fields list) · log: Typing in Customer Query Details, Override in the Qty box · feat/phase-1
- [ ] 2026-12-06 · Transaction → Customer Sales Entry, Qty box / Change price · a typed price is either "Only this invoice" (reason) or "New Retail Price of this item" (Product Entry + Price history change on SAVE; old sales keep their price) · guide: update "Part 1 → 3. Change the price on a line", new step "set a new Retail Price while encoding" · log: New Retail Price from Customer Sales Entry · feat/phase-1
- [ ] 2026-12-06 · Transaction → Customer Sales Entry, Qty box · Price history button (top right) opens the item's price changes and graph; Close goes back with the Qty kept · guide: update "Part 1 → 6. See an item's price history" (second way to open it) · log: New Retail Price from Customer Sales Entry · feat/phase-1
- [ ] 2026-12-06 · Transaction → Customer Sales Entry, Date · with an earlier Date the grid, Qty box and SAVE use the item's prices on that day; the note under the Date says "The prices shown are the prices on that day" · guide: update "Customer Sales Entry" (encoding late invoices) · log: Prices of the Date in Customer Sales Entry · feat/phase-1
- [ ] 2026-12-06 · Transaction → Customer Sales Entry, Qty box · new Disc box under Price (pesos e.g. 50, or percent e.g. 5%); Total follows · guide: update "Part 1 → 3. Change the price on a line" (discount can be typed in the Qty box) · log: Disc in the Qty box, clearer price graph · feat/phase-1
- [ ] 2026-12-06 · Product Entry / Qty box → Price history · the graph has one step per price with the price written on it, "before" … "now" underneath, scale fitted to the prices · guide: update "Part 1 → 6. See an item's price history" (new screenshot) · log: Disc in the Qty box, clearer price graph · feat/phase-1
- [ ] 2026-12-06 · Transaction → Customer Sales Entry, item list · pencil on hover over Unit / Retail / Credit Price → "Change … Price" box → Save price (saves at once to Product Entry + Price history); Qty box: "New Unit Price (cost)" with New Retail Price · guide: new step "change a price from the list", update "set a new Retail Price while encoding" · log: Pencil on list prices, new cost, profit in the graph · feat/phase-1
- [ ] 2026-12-06 · Price history graph · Retail and Unit Price together, profit per piece shaded and written · guide: update "Part 1 → 6. See an item's price history" (new screenshot) · log: Pencil on list prices, new cost, profit in the graph · feat/phase-1
- [ ] 2026-12-06 · Monitoring → Stock Movement · new Show choice (All, This year, This month, This week, Today, Custom → From / To) replaces the always-visible From / To; Stock on Hand column in the item list and beside the item's name · guide: update "Stock Movement" (new screenshot) · log: Stock Movement: Show period and Stock on Hand · feat/phase-1
- [ ] 2026-12-06 · Monitoring → Stock Movement · newest line on top (Beg. Bal at the bottom); Table / Graph switch shows the stock over time · guide: update "Stock Movement" (how to read it bottom to top, graph picture) · log: Stock Movement newest first and graph; Trandate shows at once · feat/phase-1
- [ ] 2026-12-06 · Monitoring → View Customer Sales Entry · Display button gone: picking a Trandate shows it at once and greys Daily / Monthly / Yearly; Display by Description is on / off · guide: update "View Customer Sales Entry" · log: Stock Movement newest first and graph; Trandate shows at once · feat/phase-1
- [ ] 2026-12-06 · View Customer Sales Entry, Stock Movement (print, CSV), Reports CSV downloads · newest date at the top everywhere · guide: update screenshots and any "read from the top" wording · log: Newest first everywhere · feat/phase-1
- [ ] 2026-12-06 · Monitoring → View Customer Sales Entry · newest 200 lines first, more load while scrolling (or Show more); the totals count every line · guide: update "View Customer Sales Entry" · log: View Customer Sales Entry pages while scrolling · feat/phase-1
- [ ] 2026-12-06 · Monitoring → Stock Movement, Home, Reports, Product Entry · Type column has STK-- / STK-+ / SRTRN / PRTRN; newest 1,000 lines on screen; Low stock counts only items with a warn level, "0 = no warning" under Warn when stock is at or below · guide: "Stock Movement", "Home", "Product Entry" · log: Old system history in every screen · feat/phase-1
- [ ] 2026-12-07 · Transaction → Customer Sales Entry · new MODE OF PAYMENT (Cash, GCash, MariBank, Bank transfer, Cheque) and REF NO. under Encode by; every mode but Cash needs its Ref No. (cheque number for Cheque); CHARGE = paid later; View Customer Sales Entry shows both at the end · guide: update "Customer Sales Entry" (fields list, new step: how it was paid) and "View Customer Sales Entry" (columns) · log: Mode of Payment and Ref No. in Customer Sales Entry · feat/phase-1

### Phase 2: their real data

**How to get around.**
- **Home** says how many items have Stock on Hand **NaN** (not counted yet); **Open Product Entry** goes to the list,
  where NaN shows in red. Count the item in the shop, then **Edit** it and type the count in **Stock on Hand**.
- **Settings → Import from old system** (only into an empty store): choose stock_mstr.txt, category.txt, dbo.c1.txt
  (customers) and dbo.s1.txt (suppliers) together; read the preview, then **Import**.
- **Settings → Send data to developer**: saves everything, opens the folder with the .zip and an email to the developer;
  drag the file into the email and press Send. Type the **Developer's email** once in Store details (Save).
- **Utility → Maintenance** (opens Settings) → **Stock on Hand check**: for each item whose old stock didn't match its
  history, press **Keep theirs** or **Use history** (count it in the shop first if you can).

- [ ] 2026-12-07 · Product Entry, Customer Sales Entry, Stock Movement, Home · Stock on Hand NaN = not counted yet (red, with a hint); Home says how many and opens Product Entry; Edit → type the count to make it known; NaN items can still be sold · guide: new section "Stock on Hand NaN (not counted yet)", update "Product Entry" (counting) · log: Stock on Hand NaN: not counted yet · feat/phase-2
- [ ] 2026-12-07 · Settings → Import from old system · also takes dbo.s1.txt (suppliers); customers keep Cust. no, Contact no, Credit Limit · guide: update "Import from old system" · log: Suppliers and customer details from the old program · feat/phase-2
- [ ] 2026-12-07 · Settings · Send data to developer button; Developer's email in Store details · guide: update "Settings" (Export all data) · log: Send data to developer · feat/phase-2
- [ ] 2026-12-07 · Settings → Stock on Hand check · new panel: Keep theirs / Use history per item · guide: new section "Stock on Hand check" · log: Stock on Hand check · feat/phase-2

### Phase 3: the Setup menu

**How to get around.**
- **Setup → Supplier** (Supplier's Entry) and **Setup → Customer** (Customer's Entry): type in **Find** to look someone
  up, click their row to see it in the boxes. **Add New** → type → **Save**; **Edit** → change → **Update**; **Delete**
  removes them from the list (old invoices keep the name). **Exit** goes back Home.
- **Setup → Bank Name - Supplier / Bank Name - Customer / Setup Location / Expense Description**: **Add New** → type
  → **Save**. Point at a row, click its **pencil**, change it → **Save**. **Delete** (Remove in Expense Header) is in the same
  place. Renaming a Stante Location or Category moves its items too. Setup Location has three lists side by side: Stante Location, Category, Unit Measurement.
- **Setup → Invoice Control**: Control No., Start, End of the new invoice pads → **Go** → **Save**. When saving
  an invoice in Customer Sales Entry, the Yes / No box now says which booklet the INV REF NO is in.
- **Setup → Product Entry**: type in **Find** (or pick a Category), click the item, and it opens on the right with its prices and
  stock: **Edit** (or double-click) to change it, **Add stock**, **Price history**, **Delete** to hide it. **Add New** is at the top.

- [ ] 2026-12-07 · Setup → Supplier, Setup → Customer · new screens Supplier's Entry and Customer's Entry (Credit Limit) · guide: new section "Suppliers and customers" · log: Supplier's Entry and Customer's Entry · feat/phase-3
- [ ] 2026-12-07 · Setup → Bank Name - Supplier / - Customer, Setup Location, Expense Description · new list screens · guide: new section "Setup lists" · log: Bank Name, Setup Location, Expense Description · feat/phase-3
- **Explanation to use for "Invoice Control" (the user asked "what does this even do?", 2026-12-15; write it when they say so).**
  Start from the screen that uses it, Customer Sales Entry, then the Setup page:
  1. The store writes sales on paper invoice pads. Each pad has 50 sheets with numbers already printed, e.g. 20601 to 20650.
  2. Invoice Control is the list of pads the store has: "Pad 13 = numbers 20601 to 20650."
  3. In Customer Sales Entry you copy the number from the paper into INV REF NO. On SAVE the program looks in the list. It is
     there: "INV REF NO 20605 (Booklet 13)". It isn't (you typed 26005 by mistake): a red warning to check the number.
  4. It only warns; you can still save. Nothing in stock, prices or money changes. With no pads listed it never warns.
  5. When: only when new pads arrive from the printer. Control No. = the pad's number, Start = the first sheet's number,
     End = the last sheet's number → Go → Save. Several pads at once: 20601 to 20750 makes 3 pads (13, 14, 15).
  Words: booklet = pad; Control No. = the pad's own number; one line to keep: "a list of our invoice pads, to catch a wrongly typed number".
- [ ] 2026-12-07 · Setup → Invoice Control; Customer Sales Entry save dialog · new screen; the save dialog names the booklet / warns · guide: new section "Invoice booklets", update "Customer Sales Entry" (saving) · log: Invoice Control · feat/phase-3
- [ ] 2026-12-07 · Setup → Product Entry · new layout (boxes on top, black grid, button row; per-row buttons gone) · guide: update "Product Entry" (every picture) · log: Product Entry in the Stock Maintenance layout · feat/phase-3

### Phase 4: the Transaction menu

**How to get around.**
- **Transaction → Edit/Delete Cust. Sales Entry**: type the INV REF NO in **Ref. Invoice Number**, press Enter. To fix an
  item: click it → **Edit** (top) → change Qty or S-Price → **Update** → Yes. To take an item off: click it → **Delete
  Item**. To fix the date, customer or CASH / CHARGE: **Edit** (bottom) → change → **Update**. To cancel the whole
  invoice: **Delete All**. Stock always follows; Stock Movement shows "SALES edited" / "SALES deleted".
- **Transaction → Purchase Entry** (Product Delivery Entry): type in **Search Stock Description**, click the item → type
  Qty, Price (cost), Selling Price, Freight → **Accept**. Repeat for each item. Fill Date, INV TYPE, INV REF NO, TERMS,
  SUPPLIER → **SAVE** → Yes. Stock goes up and the prices change.
- **Transaction → Edit/Delete Purchase**: works like Edit/Delete Cust. Sales Entry, for deliveries: type the supplier's
  INV REF NO, fix an item (Edit → Update), take one off (Delete Item), or delete the delivery (Delete All).
- **Submenus**: in Transaction, **Payment**, **Edit/Delete Payment** and **Payment Adjustment** have a ▸. Click one (or
  press →) and its choices open just under it; click again (or ←) to close.
- **Transaction → Payment ▸ Customer** (or Supplier): click the customer on the left → tick their invoices on the right
  (or **Select all**) → **Add** → type the **TOTAL PAYMENT** → **Compute** → Mode of Payment, OR Number (and Bank, Check
  Number, Check Date for a check) → **Save** → Yes. The customer's Balance goes down; Setup → Customer shows it.
- **Transaction → Edit/Delete Payment ▸ Customer** (or Supplier): type in **Search** (name, invoice, OR or check
  number) → click the row → **Edit** → fix it → **Update** → Yes; or **Delete** → Yes to make that invoice unpaid again.
- **Transaction → Payment Adjustment ▸ Customer ▸ Adjustment +** (interest, owes more) or **Adjustment -** (owes less):
  **Start** → type the name and click it in the list → Inv No., Description, amount → **Save** → Yes. Fix or remove one
  in **Edit/Delete** (click the row → Edit → Update, or Delete).
- **Transaction → Stock Transfer - Delivery Item In** (stock in) or **Item Out** (stock out: repacked, loss, display):
  click the item in the top list → Qty → Accept → Reason (and Supplier) → **SAVE** → Yes. The REF. NO (DLR… / STK…) is
  given. Fix one in **Edit /Delete Stock Transfer**: type the REF. NO → Find.
- **Transaction → Sales Return**: type the sale's **Inv. Ref. No.** → Enter → click the item coming back → Qty and Price
  → Accept → Reason → **SAVE** → Yes. Stock goes up and the customer owes less. Fix one in **Edit Delete Sales Return**.
- **Transaction → Purchase Return**: same steps with the delivery's **Inv. Ref. No.**: stock goes down and the store owes
  the supplier less. Fix one in **Edit Delete Purchase Return**.
- **Transaction → Expense Entry** (the Voucher): **New** → Ref. no., Expense for, Received by, Amount, Cash or Check,
  Particulars → **Save** → Yes.

- [ ] 2026-12-07 · Transaction → Edit/Delete Cust. Sales Entry · new screen: find an invoice, edit or delete items, change its date / customer / type, delete it; stock follows · guide: new section "Fixing a saved invoice" · log: Edit/Delete Cust. Sales Entry · feat/phase-4
- [ ] 2026-12-07 · Transaction → Purchase Entry · now their Product Delivery Entry (was the Expenses screen's Stock purchase form): Qty box with Price / Selling Price / Freight, TOTAL DUE / TOTAL FR, SAVE adds stock and sets prices · guide: new section "Receiving a delivery" (replace any Stock purchase steps) · log: Purchase Entry (Product Delivery Entry) · feat/phase-4
- [ ] 2026-12-07 · Transaction → Edit/Delete Purchase · new screen: fix or delete a saved delivery; stock follows, sold stock can't be taken back · guide: new section "Fixing a saved delivery" · log: Edit/Delete Purchase · feat/phase-4
- [ ] 2026-12-07 · Transaction → Payment ▸ Customer / Supplier; Transaction menu; Setup → Customer · new payment screens; Payment / Edit/Delete Payment / Payment Adjustment are submenus; Customer's Entry shows Avail. Balance and PDC · guide: new section "Receiving and making payments", update "Menus" (submenus) and "Customers" (balance columns) · log: Payment ▸ Customer / Supplier, and submenus · feat/phase-4
- [ ] 2026-12-07 · Transaction → Edit/Delete Payment ▸ Customer / Supplier · new screen to fix or delete a payment · guide: "Receiving and making payments" (fixing a payment) · log: Edit/Delete Payment ▸ Customer / Supplier · feat/phase-4
- [ ] 2026-12-08 · Transaction → Payment Adjustment ▸ Customer / Supplier ▸ Adjustment + / - / Edit/Delete · new screens; Avail. Balance includes adjustments · guide: "Receiving and making payments" (adjustments), "Customers" (balance) · log: Payment Adjustment ▸ Customer / Supplier · feat/phase-4
- [ ] 2026-12-08 · Transaction → Stock Transfer - Delivery Item In / Item Out, Edit /Delete Stock Transfer · new screens (Delivery Item In no longer opens Product Entry) · guide: new section "Moving stock in and out", update "Stock" · log: Stock Transfer In / Out and Edit /Delete Stock Transfer · feat/phase-4
- [ ] 2026-12-08 · Transaction → Sales Return, Edit Delete Sales Return; Edit/Delete Cust. Sales Entry (returned items) · new screens; returns lower the invoice's balance · guide: new section "Returns", update "Fixing a sale" · log: Sales Return and Edit Delete Sales Return · feat/phase-4
- [ ] 2026-12-08 · Transaction → Purchase Return, Edit Delete Purchase Return; Edit/Delete Purchase Entry (returned items) · new screens; returns lower what is owed to the supplier · guide: section "Returns", update "Fixing a delivery" · log: Purchase Return and Edit Delete Purchase Return · feat/phase-4
- [ ] 2026-12-08 · Transaction → Expense Entry (Voucher) · replaces the expense form · guide: rewrite "Recording an expense" · log: Expense Entry: their Voucher · feat/phase-4

### Phase 5: the Monitoring menu

**How to get around.**
- **Monitoring → AR Ledger - Customer** (or **- Supplier**): type part of the name in the box above the list, click the
  name → **Display Ledger** (or double-click it). The newest line's **Avail Bal.** is what they owe now; scroll down for
  older lines. **Total PDC** = post-dated checks not yet due.
- **The Monitoring View screens** (Paid and Unpaid, History, Sales Per Item, Returns, Expense by Description, Supplier's
  DueDate…): change **Trandate** From / To, pick how to sort (**Display**, **by Description**, **by Invref**), use
  **Select…** to see one item / customer / supplier (× to see all again). Click a sale's line to see its slip.
  **Download CSV** saves the whole range for Excel.

- [ ] 2026-12-08 · Monitoring → AR Ledger - Customer / - Supplier · new screens · guide: new section "Checking what a customer owes" · log: AR Ledger - Customer and - Supplier · feat/phase-5
- [ ] 2026-12-08 · Monitoring → View Supplier Purchase Entry, Sales Per Item, Stock Delivery / Transfer, Paid and Unpaid (+ Supplier), History Customer / Supplier Purchases, Sales Return, Purchase Return, Expense by Description, Supplier's DueDate · new screens · guide: new section "Looking things up (Monitoring)" · log: The Monitoring View screens · feat/phase-5

### Phase 6: the Report menu

**How to get around.**
- **Report → Print Daily Expense**: today's expenses. Change the dates and press **Display**. To record change the
  employee brought back: click the line → **Edit** → type the **Cash Return** → **Update**. **Print** prints the Summary
  of Daily Expense.
- **Report → Collected Cheque**: pick **Date Issue**, **Check Date** or **Due Date**, set the dates; **Name of Customer**
  shows one customer's checks. **Print** prints the list.
- **Report → Print Inventory by Location** (or **Print Inv. Master List** for prices and totals): pick the **Stante
  Location**, **Display**, then **Select all** (or click an item and **Add**), then **Print Short** or **Print Long**.
- **Report → Statement of Account**: click the customer, set **From** / **to**, **Select all** (or click an invoice and
  **Add**), check **PLEASE PAY THE AMOUNT OF**, then **Print** for the customer to sign.

- [ ] 2026-12-08 · Report → Print Daily Expense (Expense Header: Cash Return, Edit, Delete, Print) and Collected Cheque · new screens · guide: new section "Daily expenses and collected checks" · log: Print Daily Expense and Collected Cheque · feat/phase-6
- [ ] 2026-12-08 · Report → Print Inventory by Location and Print Inv. Master List · new screens · guide: new section "Printing the inventory" · log: Print Inventory by Location and Print Inv. Master List · feat/phase-6
- [ ] 2026-12-08 · Report → Statement of Account - Customer · new screen · guide: new section "Sending a customer their statement" · log: Statement of Account - Customer · feat/phase-6

### Phase 7: the Utility menu

**How to get around.**
- **Utility → Post Customer Balance** (or **Post Supplier Balance**): set the **Date**, click a name, type what they
  owed then (minus = paid ahead), **Add**. Do the others, then **Post Beg. Balance**.
- **Utility → Post Beg. Inventory**: pick the **Stante Location**, **Display**, click an item, type what you
  **Counted**, **Add**. Do the others, then **Post**.
- **Utility → Update Pricelist**: type part of the description (or pick the **Stante**), **Display**, click an item,
  type the new prices (VAT included), **Add**. Do the others, then **POST**. Old sales keep their old prices.
- **Utility → View Deleted Items**: **View Deleted Sales Entry** shows sale lines that were deleted (set the dates);
  **View Deleted Items** shows items hidden from the lists. **View Deleted Item-individual** shows a hidden item's
  Stock Movement.
- **Utility → Exit** or **F12**: closes the program after asking.
- **Home → Check Issue**: checks given to suppliers due in the next 30 days; **Display all Check Issue** for all.

- [ ] 2026-12-08 · Utility → Post Customer Balance / Post Supplier Balance · new screens · guide: new section "Starting balances" · log: Post Customer / Supplier Balance · feat/phase-7
- [ ] 2026-12-08 · Utility → Post Beg. Inventory (was Products → Edit) · changed menu item, new screen · guide: section on counting stock is out of date · log: Post Beg. Inventory · feat/phase-7
- [ ] 2026-12-08 · Utility → Update Pricelist (Setup Price List) · new screen · guide: new section "Changing many prices at once" · log: Update Pricelist · feat/phase-7
- [ ] 2026-12-08 · Utility → View Deleted Items, View Deleted Item-individual · new screens · guide: new section "Finding what was deleted" · log: View Deleted Items and View Deleted Item-individual · feat/phase-7

### Phase 8: log on, staff and the owner's later features

**How to get around.**
- The program opens on **Log on**: type your **Username** and **Password**, **OK**. The first time, it asks the owner
  to make the administrator. **Log off** is at the top right, next to your name.
- **Setup → Employee** (admin): type Username, Password twice, Staff Name, pick the **Level**, **Save**.
  To change someone: click them in the list (or **Retrieve** them), type over it, **Update**.
- Each level has its own menus: **Cashier** (sales, payments, entries), **Encoder** (also edits, deletes, returns),
  **Admin** (everything, plus **Utility → Activity Log**).
- **Utility → Connected Devices** (admin): **Let tablets connect**, then on the tablet open the address it shows
  in Chrome or Safari, log on, tap items, type the **INV REF NO**, **SAVE**.

- [ ] 2026-12-08 · Customer Sales Entry → Encode by is filled in with whoever is logged on · changed box · guide: Customer Sales Entry section (Encode by no longer "Soon") · log: Encode by is the logged-on staff · feat/phase-8
- [ ] 2026-12-08 · Utility → Activity Log lists sales, deletes, payments, returns, price and stock changes · more lines in the log · guide: the Utility lesson, "Activity Log" (what the admin sees) · log: Activity log records the store's work · feat/phase-8
- [ ] 2026-12-08 · Edit/Delete Cust. Sales Entry → SALES AGENT works (saved at once); Monitoring → View Customer Sales-Agent (SALES AGENT / ENCODER + Display) · changed box and a new screen · guide: Edit/Delete Cust. Sales Entry section, new "View Customer Sales-Agent" under Monitoring · log: Sales agents · feat/phase-8
- [ ] 2026-12-08 · Utility → Connected Devices (admin): Let tablets connect, the address to open, the device list with Disconnect; the top bar shows Tablets: N; the tablet page (Log on, search, tap to add, CASH / CHARGE, INV REF NO, SAVE) · new screen and a new way to sell · guide: new section "Selling from a tablet" (with the Windows "Allow on private networks" question) · log: Tablets on the shop Wi-Fi · feat/phase-8
- [ ] 2026-12-08 · Customer Sales Entry → SAVE asks a supervisor (encoder or admin) for a cashier's override or discount · new box in the save dialog · guide: Customer Sales Entry section (prices and discounts) · log: A cashier's override or discount needs a supervisor · feat/phase-8
- [ ] 2026-12-15 · Utility → Connected Devices · the steps to connect are always on the screen; new list "Devices that have logged on" (who used which tablet or phone, and when) · guide: section "Selling from a tablet" · log: Connected Devices: how to connect and device history · feat/device-history
- [ ] 2026-12-15 · Setup → Supplier / Customer · new look; the boxes are open right away (no Add New or Edit needed first), and they empty after Save; Cust. no. is now Code and can be typed or changed, and the sparkle in the box gives the next free one · guide: the Setup lesson, Supplier and Customer · log: Modern look: Supplier and Customer, and Supplier and Customer: type the Code · feat/modern-supplier
- [ ] 2026-12-15 · Transaction → Payment ▸ Customer / Supplier · with Cash, Bank, Check Number and Check Date are gray ("Check only") · guide: the Payment lesson · log: Locked boxes look locked · fix/gray-locked-boxes
- [ ] 2026-12-15 · Setup → Bank Name - Supplier / - Customer, Setup Location, Expense Description · new look; boxes open right away, they empty after Save; Setup Location's Exit is at the top right · guide: the Setup lesson, "Bank Name" (start with what it is for: the store's own checkbooks and the next check number; the user asked "what does this page even do?"; write it when they say so) and "Setup lists" · log: Modern look: Bank Name, Setup Location, Expense Description · feat/modern-setup-lists
- [ ] 2026-12-15 · Setup → Product Entry → Show hidden · **Delete forever** for a hidden item never used (the admin only) · guide: the Product Entry lesson, "Delete an item" · log: Product Entry: Delete forever · feat/delete-item-forever
- [ ] 2026-12-15 · Setup → Product Entry → Add New · Price by board foot shows for GOOD LUMBER and COCO LUMBER too · guide: the Product Entry lesson, "Lumber by board foot" · log: Price by board foot for every lumber category · fix/board-foot-lumber-categories
- [ ] 2026-12-15 · Setup → Product Entry → Add New · "Price includes VAT (12%)" always starts ticked (it used to copy the last item) · guide: the Product Entry lesson, "Add an item" · log: "Price includes VAT" always starts ticked · fix/vat-ticked-by-default
- [ ] 2026-12-15 · Setup → Product Entry → Add New / Edit, Utility → New Item, "+ Add new item" · Category, Stock Code (was "Item code"), Description, Um (starts empty), Cash Price and Unit Price can't be empty: red message under each · guide: the Product Entry lesson, "Add an item" (picture, and say which boxes are required) · log: An item needs its Stock Code, Description, Um and Unit Price · fix/item-required-boxes
- [ ] 2026-12-15 · Setup → Product Entry · new, simpler layout: find left, the picked item and its buttons right; Category filter; Credit / Price A / Price B in the panel · guide: the Product Entry lesson (every picture; Part 1 → 6 and "Add an item" too) · log: Product Entry made simple · feat/modern-product-entry
- [ ] 2026-12-15 · Transaction → Payment and Edit/Delete Payment · "+ Add new bank…" at the end of Bank (our own banks: encoders and the admin only); the Setup menu has a line under both Bank Names · guide: the Payment lesson, "Bank Name", and pictures of the Setup menu · log: Add a bank while paying · feat/add-bank-while-paying
- [ ] 2026-12-15 · Setup → Setup Location, Bank Name - Supplier / - Customer, Expense Description · simpler: Add New at the top, a pencil on the row pointed at, Save / Cancel / Delete in a small window (Start, Edit, Update are gone); a Category can be renamed and deleted; items follow a new name · guide: the Setup lesson, "Bank Name" and "Setup lists" (every picture) · log: Setup lists: a pencil and Add New · feat/modern-setup-location
- [ ] 2026-12-15 · Transaction → Expense Entry, Purchase Entry, Customer Sales Entry, Stock Transfer, Payment Adjustment; Utility → Post Balance · "+ Add new …" for an expense, supplier, customer or item, right in the screen; Expense Entry has a new look and no New button · guide: the Expense Entry lesson (start with an example: gas money for the driver), Purchase Entry, Setup lists · log: Add it where you are, no trip to Setup · feat/no-trips-to-setup
- [ ] 2026-12-15 · every Edit/Delete screen, Payment Adjustment, Setup → Invoice Control · no Edit or Start button: click a row and type, then Update · guide: every lesson that says "press Edit" or "press Start" · log: Boxes open right away, everywhere · feat/no-trips-to-setup
