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

- **Log on** (Lesson 1, Tablet lesson): the Log on window now has the shop photo behind the card; retake the Log on screenshots. log: docs/WORKLOG.md 2026-12-20 · Log on: the shop's photo
- **Customer Sales Entry and Tablet Sell** (Selling lesson, Tablet lesson): INV REF NO takes letters; a used number is saved with the first free mark (19103dr), shown in the yes/no window; blank when the app opens, then after each SAVE the next number with the same mark (1234567dr// → 1234568dr//). log: docs/WORKLOG.md 2026-12-20 · INV REF NO: letters, and a used number gets the next free mark
- **Tablet Receive** (Tablet lesson): SUPPLIER opens a list to tap (search, Show more, + Add supplier). log: docs/WORKLOG.md 2026-12-20 · Tablet Receive: a real supplier list
- **About** (Settings and support lesson): the feature request window, December 18, 2026 to June 18, 2027. log: docs/WORKLOG.md 2026-12-20 · About: feature request window
- **Customer Sales Entry** (Selling lesson): a used INV REF NO offers free marked ones; ↓/↑ move in the Qty window. log: docs/WORKLOG.md 2026-12-20 · Customer Sales Entry: next INV REF NO, used numbers, arrow keys in the Qty window
- **Payment ▸ Customer / Supplier** (Payments lesson): the Payment amount of each invoice can be typed (one invoice paid by several checks; TOTAL PAYMENT follows). log: docs/WORKLOG.md 2026-12-20 · Payment ▸ Customer / Supplier: type the amount paid on each invoice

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
- [ ] 2026-12-05 · Reports · Sales by category and Best sellers are now after discounts (hint under the list says so) and add up to Total sales · guide: update "Reports" if it explains these lists · log: Discount on the whole invoice · 763d26b
- [ ] 2026-12-06 · every screen with amounts or quantities · quantities show as 2 / 0.5 (not 2.00), amounts with ₱ · guide: retake pictures that show amounts · log: Typing in Customer Query Details, Override in the Qty box · feat/phase-1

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

- [ ] 2026-12-07 · Settings → Import from old system · also takes dbo.s1.txt (suppliers); customers keep Cust. no, Contact no, Credit Limit · guide: update "Import from old system" · log: Suppliers and customer details from the old program · feat/phase-2
- [ ] 2026-12-07 · Settings · Send data to developer button; Developer's email in Store details · guide: the Settings lesson (Export all data: Settings → Export all data → a .zip in Downloads for the developer) · log: Send data to developer · feat/phase-2
- [ ] 2026-12-07 · Settings → Stock on Hand check · new panel: Keep theirs / Use history per item · guide: new section "Stock on Hand check" · log: Stock on Hand check · feat/phase-2

### Phase 3: the Setup menu

Written: `lesson-03-setup.md` (2026-12-15). Left for other lessons:

### Phase 4: the Transaction menu

Written: `lesson-04-stock-coming-in.md`, `lesson-05-selling.md`, `lesson-06-fixing-a-saved-invoice.md`, `lesson-07-payments.md`, `lesson-08-returns-and-transfers.md`, `lesson-09-expenses.md`. All Transaction screens are in the guide.

### Phase 5: the Monitoring menu

Written: `lesson-10-monitoring.md` (2026-12-17). All 6 unified Monitoring screens (Stock Movement, AR Ledger, Customer Sales + Insights, Supplier Purchases + Insights, Paid & Unpaid, Returns & Transfers) are in the guide.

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

- [ ] 2026-12-08 · Report → Collected Cheque · new screen (Print Daily Expense is in Lesson 9) · guide: new section "Collected checks" · log: Print Daily Expense and Collected Cheque · feat/phase-6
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

- [ ] 2026-12-17 · Utility → Activity Log (admin) is a new screen: Find, Staff, Kind of work, days, page numbers, Print, Download
  CSV; every add, change and delete is in it, with old → new; click a line for everything before and after · guide: the Utility lesson, "Activity Log", from the table below ·
  log: Activity Log: every staff action, and a screen to find it · feat/activity-log

#### Activity Log, lesson by lesson

What staff do in each lesson and the line the admin then sees. Add a row when a section is explored.

| Lesson | What staff do | What the Activity Log says |
|---|---|---|
| 1 Getting around | Log on, log off, close the program, a wrong password | Log on · Log off · Log off (closed the program) · Log on refused (what was typed as Username) |
| 2 Staff and log on | Add, change or remove staff; new Level; new password | Staff added · Staff changed (old → new) · Level changed (ana · cashier → encoder) · Password changed (ana, never the password) · Staff removed |
| 3 Items and lists | Item, stock count, customer, supplier, shelf, category, bank, expense description, invoice booklets | Item added / changed / deleted (hidden) / brought back / deleted forever · Stock changed (Stock on Hand NaN → 12) · Customer / Supplier added, changed, deleted · Stante Location, Category, Bank, Expense Description added, renamed or changed, deleted · Invoice booklets added |
| 4 Stock coming in | Save a delivery, with a new selling price; fix or delete it | Delivery saved · Price changed (₱75.00 → ₱80.00, delivery D-0001) · Purchase changed · Purchase item changed / deleted · Purchase deleted |
| 5 Selling | Sale, discount approved by a supervisor, price changed in the list, terms price, utang paid | Sale saved · Override / discount approved (by whom) · Price changed (Terms 45 Days) · Payment saved (from whom, how much, which invoice) |
| 6 Fixing a saved invoice | Fix an item's Qty or price; delete one item; change Date, Customer, CASH/CHARGE or Terms (+ new customer); change Sales Agent; change the date of many invoices or deliveries; delete one or many | Invoice item changed (old → new Qty, Price, Amount, Invoice Total) · Invoice item deleted (what was deleted) · Invoice changed (old → new Date, Customer, INV TYPE, Terms, Mode) · Customer added (if new) · Sales agent set (old → new) · Invoice dates changed / Purchase dates changed (each INV REF NO with old → new date) · Invoice deleted / Purchase deleted (one line per paper, with its items) |
| 7 Payments | Save a customer or supplier payment (cash, check, PDC); add a bank while paying; edit or delete a saved payment; add, edit or delete a payment adjustment (+ or −) | Payment saved (Payment ID, customer or supplier, amount, mode, PDC, invoices paid) · Bank added (if new) · Payment changed (old → new amount, date, mode, bank, check, OR) · Payment deleted (what was deleted, balance restored) · Adjustment added / Adjustment changed (old → new) / Adjustment deleted (customer or supplier, Inv No., + or − amount, Reason) |
| 8 Returns and stock transfers | Save, edit or delete a Sales Return, Purchase Return, or Stock Transfer (Delivery Item In / Item Out) | Sales Return saved / item changed / item deleted / changed / deleted (REF. NO `SRT…`, invoice, customer, items, old → new) · Purchase Return saved / item changed / item deleted / changed / deleted (`PRT…`, delivery, supplier, items) · Stock Transfer saved / item changed / item deleted / changed / deleted (`DLR…` / `STK…`, items, reason, old → new) · a transfer item's change shows Code, Description, Um, Qty In, Qty Out and Note, old → new (2026-12-22) |
| 9 Expenses | Save a cash or check voucher; add a new expense description on the spot; record Cash Return (change brought back) or delete an expense | Expense added (Ref. no., Expense for, Received by, Amount, M O P) · Expense Description added (if new) · Cash Return changed (old → new Cash Return and Actual Expense) · Expense deleted (what was deleted) |
| 10 Monitoring | Check Stock Movement, AR Ledger (Customer / Supplier), Customer Sales & Insights, Supplier Purchases & Insights, Paid & Unpaid (incl. Bills Due & Checks), Returns & Transfers; print or export CSV | Read-only screens — checking history, ledgers, insights, printing, or exporting CSV never changes data, so nothing is written to the Activity Log |

- [ ] 2026-12-08 · Utility → Connected Devices (admin): Let tablets connect, the address to open, the device list with Disconnect; the top bar shows Tablets: N; the tablet page (Log on, search, tap to add, CASH / CHARGE, INV REF NO, SAVE) · new screen and a new way to sell · guide: new section "Selling from a tablet" (with the Windows "Allow on private networks" question) · log: Tablets on the shop Wi-Fi · feat/phase-8
- [ ] 2026-12-15 · Utility → Connected Devices · the steps to connect are always on the screen; new list "Devices that have logged on" (who used which tablet or phone, and when) · guide: section "Selling from a tablet" · log: Connected Devices: how to connect and device history · feat/device-history
- [ ] 2026-12-15 · Transaction → Purchase Entry, Customer Sales Entry, Stock Transfer; Utility → Post Balance · "+ Add new …" for a supplier, customer or item, right in the screen (Expense Entry is in Lesson 9) · guide: Purchase Entry, Setup lists · log: Add it where you are, no trip to Setup · feat/no-trips-to-setup
- [ ] 2026-12-15 · every Edit/Delete screen, Setup → Invoice Control · no Edit or Start button: click a row and type, then Update · guide: every lesson that says "press Edit" or "press Start" · log: Boxes open right away, everywhere · feat/no-trips-to-setup
- [ ] 2026-12-16 · every long list (Product Entry, Customer, Supplier, Purchase Entry, Stock Transfer, AR Ledger, Statement, Post Balance) · page numbers instead of Previous / Next · guide: pictures that show a long list · log: Page numbers under long lists · feat/modern-purchase-entry
- [ ] 2026-12-17 · Statement, Inventory lists, Post Balance, Post Beg. Inventory, Update Pricelist · modern look: Inventory/Post/Pricelist auto-load items; plain-English menu hints everywhere · guide: Report, Utility lessons · log: Modern look across remaining unexplored screens · feat/modern-unexplored
- [ ] 2026-12-18 · Monitoring → Customer Sales · Daily / Monthly / Yearly and the Trandate stay the same when switching All Sales / By Item / Insights / By Customer · guide: Lesson 10 (Monitoring) · log: none (small fix) · fix/customer-sales-keep-period
- [ ] 2026-12-18 · Setup → Product Entry · new column Warn at (when to warn of low stock); NaN = not set yet, every imported item starts NaN; Edit window: empty box = NaN, 0 = never warn · guide: Product Entry lesson, Home low stock · log: none yet · feat/warn-low-stock-nan
- [ ] 2026-12-18 · whole app · the program is called Big A POS on screen (the Start menu shortcut and installer keep the name Lumber POS) · guide: every lesson that says Lumber POS, About · log: none (rename) · feat/big-a-pos-name
- [ ] 2026-12-18 · Transaction → Customer Sales Entry · Unit column after Qty; item window: separate Qty (starts at 1) and Unit boxes; slip: Qty | Unit | Articles | Unit price | Amount · guide: Customer Sales Entry lesson · log: Unit next to Qty in Customer Sales Entry · feat/qty-unit-on-sales
- [ ] 2026-12-18 · Home · Tablets toggle (admin), QR code to scan with the tablet camera, address and Connected Devices link; tablets on at every start; Connected Devices: bigger QR + Add to Home screen step · guide: Home, Selling from a tablet · log: Tablets switch on Home, on at every start · feat/qty-unit-on-sales
- [ ] 2026-12-18 · Home · Daily work first in big buttons (Customer Sales Entry in blue), then totals, Utang, low stock, Check Issue last · guide: Home · log: Home: Daily work first and big, Check Issue last · feat/home-daily-work-first
- [ ] 2026-12-18 · Tablet · New look: Sell (UM, Stock on Hand with warning, Unit Price, Retail; invoice Qty | Unit), Stock (count, Low on stock, Stock Movement), Receive (delivery, + Add supplier); cashiers may count and receive · guide: Selling from a tablet · log: Tablet: Sell, Stock and Receive · feat/tablet-cashier-stock-receive
- [ ] 2026-12-18 · Levels · Profit and sales totals admin only (Home Sales today / Sales minus expenses, Sales Summary and Charts, Insights, Net/Cm/Tcm/Total Profit, Price history shading) · guide: Log on and levels, Home, Monitoring · log: Profit and sales totals: the admin only · feat/admin-only-profit
- [ ] 2026-12-18 · Every Download CSV / Export all data · the saved window (Saving…, Open, Show in folder); Setup → Update Description removed · guide: Reports, Settings → Export all data · log: Saving a file: one window · feat/save-file-window
- [ ] 2026-12-18 · Tablet Sell = Customer Sales Entry (Qty window, Past customers, MODE OF PAYMENT) · guide: Tablet · log: Tablet Sell = Customer Sales Entry · feat/tablet-cashier-qty-unit
- [ ] 2026-12-18 · Tablet: Invoices (fix a saved invoice), To do, ? Guide; cashiers may change an invoice item's Qty or remove it · guide: Lesson 11 written (add pictures), Lesson 6 (cashier may fix an item on the tablet) · log: Tablet: Invoices, To do, Guide · feat/tablet-cashier-qty-unit
- [ ] 2026-12-18 · Tablet: New item / Edit item (encoder, admin), more-on-the-PC note, 60-day invoices, icons · guide: Lesson 11 updated (pictures still to add) · log: Tablet: encoders add and edit items · feat/tablet-cashier-qty-unit
- [ ] 2026-12-18 · Tablet Sell = PC Qty window (price change, discount, Price history, supervisor), TERMS other days / due date, Price pencil, P. O. Number blank · guide: Lesson 11 updated; Customer Sales Entry lesson (TERMS other days, pencil beside Price) · log: Tablet Sell uses the PC's Qty window · feat/tablet-cashier-qty-unit
- [ ] 2026-12-18 · Tablet: Add a customer window; More on the PC pop-up at log on · guide: Lesson 11 updated · log: Tablet: add a new customer's info · feat/tablet-cashier-qty-unit
- [ ] 2026-12-18 · Tablet Sell item window: short view (Qty, Unit, Price with Change pencil, Total, Accept, Cancel) with Discount, Select Price and Price history behind **More options** · guide: Lesson 11 section 2 updated (add pictures) · log: Tablet: simpler Qty window (More options) · feat/tablet-cashier-qty-unit
- [ ] 2026-12-18 · Tablet Sell & Receive inline − / + qty steppers right on the item list; Receive big blue Back to items; Invoices Qty window uses − / + and normal keyboard (no second pad) · guide: Lesson 11 updated (add pictures) · log: Tablet: inline − / + qty steppers on Sell & Receive, drop last number pad · feat/tablet-cashier-qty-unit
- [ ] 2026-12-22 · Transaction → Edit/Delete Stock Transfer, Edit/Delete Sales Return, Edit/Delete Purchase Return · new menu items; the tabs Saved transfers / Saved returns are now called Edit/Delete saved · guide: Lesson 8 (words, pictures, and the tab names in `shots/lesson-08.json`) · log: Edit/Delete for stock transfers and returns, right in the menu · fix/edit-delete-transfers-in-menu
- [ ] 2026-12-22 · Stock Transfer (In / Out), Sales Return, Purchase Return · Edit / Delete shows on an added item, opens a window with Qty, Delete Item, Update; no more Remove Detail button · guide: Lesson 8 (steps and pictures) · log: Edit / Delete on an item you added · fix/edit-delete-transfers-in-menu
- [ ] 2026-12-22 · Transaction → Edit/Delete Stock Transfer · an item's window: Change item (Code, Description, Um), Qty In, Qty Out, Note; Activity Log shows each old → new · guide: Lesson 8 · log: Edit/Delete Stock Transfer: change everything on an item, like theirs · fix/edit-delete-transfers-in-menu
