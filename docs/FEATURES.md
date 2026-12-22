# Features

What Lumber POS can do, in user words. Update this with every feature.

## Look
- Big A Lumber and Hardware logo in the top bar, on the Settings page and as the app icon.
- Big A blue and red colors, in a light or dark look: **Settings → Appearance** → Same as computer (default), Light or Dark. Saved on each computer.
- A soft blue and red glow behind the screens, with a frosted top bar.

## Main menu (the old program's menus)
- The top bar has the old back-office program's menus, in its words and order: **Setup · Transaction · Monitoring · Report · Utility**.
  Click one, or press **Alt** + its underlined letter; arrows move, Enter opens, Esc closes.
- Every old menu item is there. Items not built yet show greyed with **Soon**, so staff find everything where it always was.
- Every menu item and the screen it opens: `docs/NAVIGATION.md` → **Every menu item**.
- A line under the top bar shows where you are (Home › Transaction › Purchase Entry); click **Home** or the logo to go back.

## Home
- The app opens on Home: today's date, sales, expenses, sales minus expenses, and how many items are low on stock.
- **Daily work** buttons: Customer Sales Entry, Purchase Entry, Expense Entry, Product Entry, View Customer Sales Entry, Sales Summary and Charts.
- The items to reorder, with their Stock on Hand.
- When items have Stock on Hand **NaN** (not counted yet), a yellow note says how many, asks to count them in the shop, and
  **Open Product Entry** goes there.

## Stock on Hand NaN (not counted yet)
An item whose Stock on Hand nobody knows (blank, below zero or not adding up in the old data) shows **NaN** in red
wherever Stock on Hand is shown: Product Entry, Customer Sales Entry's list, Stock Movement (the list, beside the name,
and a note above the ledger). Hovering says "Not counted yet: count it in the shop and enter the count (Product Entry →
Edit)." It can still be sold: the Qty box says "Stock on Hand is NaN … You can still sell it", the counter skips the
"only N left" check, and the stock stays NaN after the sale. It is never counted as low on stock. **When stock comes in, NaN counts as
0**: a delivery of 2 makes it 2 (Purchase Entry, Add stock, Stock Transfer - Delivery Item In, Sales Return). Stock Movement then shows
a Count line "NaN counted as 0" just before what came in, and the counter checks "only N left" from then on. In **Edit** the Stock
on Hand box starts empty ("NaN: type the count"); saving without a number leaves it NaN, typing one (0 too) saves a
count, logged in Stock Movement, and from then on the number shows. Import from old system brings blank, unreadable
and minus stock in as NaN.

## Customer Sales Entry (Transaction menu)

A copy of the old **Customer Query & Billing Window**. Keyboard: INV TYPE → INV REF NO → Enter →
Search Stock Description → ↑↓ (the picked item's description shows in the search box, as in the old screen) → Enter, or click the item → Qty box (Qty, **Select Price**: Retail Price, Terms 30 Days =
Credit, Terms 60 Days = Price A; **Override**: type another price in Price and Override is picked; choose
**Only this invoice** (needs a reason) or **New Retail Price of this item** (no reason; on SAVE the item's
Retail Price in Product Entry becomes it, with a Price history row "Customer Sales Entry, INV REF NO …";
old sales keep their price); below cost needs a tick; **Price history** at the top right shows the item's
price changes and graph without losing what was typed; a **Disc** box under Price takes pesos (50) or a
percent (5%) and Total follows; with New Retail Price a **New Unit Price (cost)** can be typed too, saved
with the invoice). In the item list, hovering a Unit / Retail / Credit Price shows a **pencil**: it opens
"Change … Price" and saves to Product Entry and Price history only on **Save price** (Cancel changes
nothing; hidden while the Date is an earlier day). The Price history graph shows Retail and Unit Price as
steps with the profit per piece shaded and written between them → Enter → back to the search. Lines in **Customer Query
Details** (Qty, Sdesc, Uprc, Tamount, Disc); select one for **REMOVE DETAIL** or **Adjust Retail Price**.
Quantities show as 2 or 0.5 (half and quarter quantities are allowed); money shows with ₱.
**SAVE** asks "Are you sure all detail are correct and final", re-prices from the database in one
transaction, refuses a blank INV REF NO, and prints the slip. INV REF NO takes letters too (ALEX 01); one already
used is saved with the first free mark after it (19103dr, 19103dr/, 19103dr//, 19103dr///, 19103/, 19103//, then more
slashes), and the "are you sure" window says so. INV REF NO is blank when the app opens; after a SAVE the next invoice
gets the next number with the same mark (1234567dr// → 1234568dr//; 1234568dr/// if that is used), PC and tablet. CASH is paid in full and starts on
"Cash / Walk-in", or type any customer name; CHARGE needs TERMS (the list, or **Other days or due date…**: any number of days or a picked due date) and a CUSTOMER and is owed. As you type
in CUSTOMER, known customers are suggested and picking one fills ADDRESS if it is empty; any new customer
(other than "Cash / Walk-in") is added to the list with its ADDRESS when the invoice is saved. Like the
old program, an encoded invoice may take stock below zero. **Encode by** shows the logged-on staff
(read-only, written by the program).
Date starts on today; for invoices encoded late, pick the earlier Date: a warning shows under it ("The
prices shown are the prices on that day"), the grid, the Qty box and SAVE use each item's prices and Unit
Price (cost) on that day from Price history (so profit uses that day's cost), the SAVE question says "This
is for Date: …", and the Date stays for the next invoices until changed. A New Retail Price is only set on
today's invoices.
CLOSE asks before losing lines, and so does leaving through a menu, Home or Settings.
**Typing in Customer Query Details** (owner's request): click a line's **Qty**, **Uprc** or **Disc** and type;
Enter (or leaving the cell) applies it, Esc puts it back. Disc takes pesos (50) or a percent (5%). A new
Uprc without a reason, or anything below the Unit Price (cost), opens the **Change price** box for the
reason (e.g. suki, damaged) or the tick; a line that already has its reason takes a new price straight away.
In the box: Uprc, reason, **Disc** in pesos or percent; Tamount shows the result. Selling below the Unit Price (cost) needs a tick. Changed prices show
in red; **Back to list price** undoes it. SAVE checks it all again against the database; the sale keeps the
list price, the price charged, the discount and the reason. VAT is on what was charged. The slip shows
"less ₱…" under a discounted item, and View Customer Sales Entry counts the discount off the profit.
**Discount on the whole invoice** (owner's request): click **Disc** under TOTAL DUE, type pesos or a
percent (taken off after the line discounts). TOTAL DUE shows the new amount with the Subtotal beside Disc;
below the Unit Price (cost) of the whole invoice needs a tick (asked again after the lines change). SAVE
checks it again; the slip shows Subtotal, Discount and TOTAL, VAT is on the discounted total, and each
line keeps its share of the discount (in proportion) for View Customer Sales Entry and the reports.
**Mode of Payment and Ref No.** (owner's request): a new row at the bottom of the form. A CASH invoice is
paid now by **Cash** (default), **GCash**, **MariBank**, **Bank transfer** or **Cheque**; every mode but Cash
needs its **REF NO.** (the GCash / bank reference, or the cheque number: the label says "Cheque no."). SAVE
refuses it blank ("Type the Ref No. of the GCash payment." / "Type the cheque number in Ref No."), the
Billing question shows the mode and Ref No., and the slip prints them. A CHARGE invoice shows "Paid later
(CHARGE)": it is paid later in Payment ▸ Customer. Both go back to Cash and empty after each invoice.

## View Customer Sales Entry (Monitoring menu)

A copy of the old screen: **Trandate** from / to (newest day and invoice first) and **Display by
Description** (on / off). Picking a Trandate shows it at once (no Display button) and greys Daily / Monthly /
Yearly until one is clicked again. One row per item sold: Trandate, Inv. no, Customer, Description, Qty, Unit
Cost, S-Price, Cash, Credit, Net, Freight, Cm, Tcm, and ours adds **Mode of Payment** and **Ref No.** at
the end (also in the CSV). Cash or Credit by INV TYPE; Cm = S-Price − Unit Cost;
Tcm = Cm × Qty; Net = Tcm − Freight. A discount (on the line, or its share of a discount on the whole
invoice) comes off the line's Cash or Credit and off Tcm and Net; the cost stays. **Total Cash, Total
Credit, Total Cost, Total Profit** count every line. The Unit Cost is the item's cost when it was sold. **PRINT-Summary** prints the totals; **Exit**
goes Home. Ours also has **Download sales CSV** (the same columns and totals) and a click on a row shows
its slip. Shows the newest 200 lines and loads 200 more while scrolling (or **Show more**), so a whole year opens at once; the totals and the CSV always count every line.

## Stock Movement (Monitoring menu)

A copy of the old screen: search box and item list (Description, Code) on the left; click an item (or ↑↓
and Enter) or **Display Ledger** to show its movement on the right: Date, Inv. No. (the INV REF NO of a
sale, "Expense #N" of a stock purchase), Customer / Supplier, Price (selling price of the sale, unit cost of
the purchase), Qty-in, Qty-out, **Avail Bal.** (running balance), Agent, Sec no. (our slip no.), Encoder.
The first line is **Beg. Bal**: the balance before From. Ours adds **Show** (All, This year, This month,
This week from Monday, Today, or Custom with From / To; From empty = from the first movement; picking a period
shows it at once), a **Stock on Hand** column in the item list and beside the item's name (red below 0), the newest line on top (Beg. Bal at the
bottom; print and CSV the same), **Price history** of the item shown (the same window as in Product Entry), the staff who changed the stock ("Stock counted by …", their username under Encoder), **Table / Graph** (names under each date, details when pointing at a step; Avail Bal. after each movement as steps, below 0
shaded red), a **Type** column (SALES, Dlvry, STK-- / STK-+ transfers, SRTRN / PRTRN returns, Count,
Old system, Opening stock), **Download CSV**
(every line; the screen shows the newest 1,000 lines, the older ones counted in Beg. Bal) and **PRINT STOCK MOVEMENT**. Their screen overwrote Stock on Hand with the ledger's balance
each time it was opened; ours never changes stock: when the movements don't add up to Stock on Hand it says
so and shows the difference. The blue **Stock Movement** link in Customer Sales Entry opens it on top of
the invoice for the picked line (or the highlighted item); Exit goes back to the invoice unchanged.

## Sell (counter screen, parked: no menu opens it)
- Items show as cards with their category icon and color, price and stock left (green, amber when low, red when out). Search by name, item code or category; press **/** to jump to the search box.
- **Category buttons** above the cards (All, Lumber, Plywood & Boards…, each with its icon and how many items): click one to show only that category, click it again (or All) to show everything. The search works inside the chosen category; if nothing matches there, **Search all categories** looks everywhere. Each default category has its own icon and color; categories you add get a tag icon and a color of their own. The name is always written next to the color.
- The first 60 cards load at once; **Show more** loads the next 60.
- **Enter** adds the first item that is in stock; clicking an item adds it too. Adding it again adds 1 more.
- Items out of stock can't be added; low stock shows in amber.
- Change the quantity in the cart. Items sold by kg, meter, foot, board foot, cubic meter or liter accept decimals (e.g. 2.5 kg); pieces, sacks, sheets and lengths need whole numbers.
- Optional customer name and a discount (percent or peso amount).
- Totals always show the 12% VAT already included.
- **VAT included (12%)** checkbox in the totals: uncheck it to ring up the sale without VAT. Each price drops by its VAT (₱112.00 → ₱100.00) and the slip shows "Non-VAT sale" and VAT ₱0.00. The next sale starts the same way as the last completed one (also after restarting the app); a new store starts with VAT on.
- **Charge** (or **Ctrl/⌘ + Enter**) opens payment: Cash (with Exact / next ₱100 / ₱500 / ₱1,000 buttons and the change shown), GCash, Maya, Card or Bank transfer (reference number required for GCash, Maya and bank).
- The sale is refused (and nothing is saved) if there isn't enough stock or the cash is short.
- After the sale: the sales slip with **Print**, then **New sale**.

## Sales slip
- Store name, address, phone and TIN from Settings; slip number; date and time; customer; items; subtotal, discount, total, payment, change, reference number; VATable sales and 12% VAT (or "Non-VAT sale" and VAT ₱0.00 for a sale without VAT).
- Says "THIS IS NOT AN OFFICIAL RECEIPT" (the app is not a BIR-accredited receipt system).
- Sized for 58/80 mm receipt printers.

## Supplier's Entry and Customer's Entry (Setup → Supplier / Customer)
- Like the old screens: **Code** (their Cust. no.: type one, or leave it empty for the next number, or press the **sparkle** in the box to see that number first; it can be changed later), **Company**, **Address**, **Contact no.**
  and, for customers, **Credit Limit** on top; the list below (Supplier, Code, Address, Contact No. / Customer,
  Code, Address, Avail. Balance, PDC, Credit Limit), A–Z, 50 a page, with a **Find** box (Company or Code).
- The boxes are always open: type and **Save** for a new one ("Save new Suppliers Name?"), or click a row, change it and
  **Update** ("Are you sure you want to Update this … Name?"); **Delete** asks, then hides it (old sales and purchases
  keep showing the name; adding the same name again brings it back). **Add New** empties the boxes, **Cancel** puts them back;
  **Exit** goes Home. Anything typed and not saved is asked about first (another row, Add New, Exit, the menus). A button
  that can't be used yet says what to do ("Click a supplier in the list first.").
- Rules: the same Code twice is refused ("Code 359 is already used by …"), deleted ones count too; Company required; the same name twice is refused ("There is already a supplier named …"); Credit Limit 0 or
  more. A new one starts its ledger today with a balance of 0 (like theirs). Avail. Balance and PDC show — until Payment.
- Customers typed in Customer Sales Entry are added here too, with the next Code; deleted ones are no longer suggested.

## Bank Name, Setup Location, Expense Description (Setup menu)
- **Bank Name - Supplier** (Bank Name Entry, the banks the store writes checks from: Bank Name, Starting Bank Account No.) and **Bank Name - Customer**
  (Customer Bank Name Entry: Bank Name, Starting Check Account No.); **Expense Description** (Expense Header:
  Description, grid Expense, Remove instead of Delete). Each is one list, A–Z, 50 a page, with a Find box.
- **Add New** (top right) opens a small window: type → **Save** (or Enter). Point at a row and a **pencil** shows: click it
  (or the row) and the same window opens to change it → **Save**, **Cancel** (Esc) or **Delete / Remove**, which asks, then
  hides it (adding the same name again brings it back). Closing it asks first when something was typed. "… was saved."
  shows in the title row, so the list never moves.
- **Setup Location**: three parts like theirs: **Stante Location** (starts with every Stante already typed on products; saved
  in capitals like on the items), **Category** and **Unit Measurement** (view only).
- Renaming a Stante Location or a Category takes its items along, hidden ones too: "RACK2 was updated. 12 items moved with it."
  A name already in the list is refused. A Category can be deleted only when no item is in it. **Lumber** can't be renamed or
  deleted (the board-foot price needs it). Renames that moved items and Category deletes are in the Activity Log.
- Messages: "Type the Bank Name." / "Type the Stante Location." / "Type the Description."; "Bank Name … is already in
  the list."; the bank number may have only digits, letters and dashes.

- The menu says which is which: Supplier = "Our banks, for checks we write", Customer = "Customers' banks, for checks we receive".
- A missing bank can also be added while paying: see **+ Add new bank…** under Payment.

## Log on, staff and levels (8.1)
- The program opens on their **Log on** window (BIG A, User Validation): Username, Password, **OK**, **Exit**, as a
  glass card that pops up over a photo of the shop at dusk (the photo shows clear first, then dims; the tablet's log on
  has the same photo and card). A wrong
  one says "Wrong Username or Password." The very first start asks for the administrator instead.
- **Setup → Employee** (admin): their Username Entry: Username, Password, Confirm Password, Staff Name and **Level**
  (Admin, Encoder, Cashier); Retrieve by staff name; New, Save, Edit, Update, Remove, Cancel, Close.
  The boxes are always open: empty = a new staff (**Save**), click a staff in the list = change them (**Update**). A button
  that can't do anything yet says what to do first, and typed text is never lost without asking.
- Each level gets its own menus, like their three: a **Cashier** rings up sales, takes payments and enters papers;
  an **Encoder** also edits, deletes and enters returns; the **Admin** has everything. The program refuses an action
  above the staff's level even when asked another way ("Only encoders and the admin can do this. …").
- **Profit and sales totals are the admin's only** (owner, 2026-12-18): Home's **Sales today** and **Sales minus
  expenses**, Report → **Sales Summary and Charts**, the **Insights** tabs, and the profit columns (Net, Cm, Tcm,
  Profit, Total Profit) and Price history's profit shading. Cashiers and encoders still see the invoices, Cash and
  Credit, Unit Price (cost) and Retail. Cashiers may also count stock and receive deliveries (PC and tablet).
- A **cashier's** override or discount in Customer Sales Entry needs a supervisor: at SAVE an encoder or the admin
  types their Username and Password (the Activity Log says who approved it).
- **Encode by** in Customer Sales Entry (and on Purchase Entry's papers) is the logged-on staff, written by the
  program; nobody types it.
- The top bar shows who is logged on and **Log off**. **Utility → Activity Log** (admin) lists who did what and when, the
  latest first under a title for each day: every log on / off and everything added, changed or deleted, with old → new
  ("Cash Price ₱75.00 → ₱80.00"). A new password or Level has its own line; the password itself is never written. Find
  takes any words; Staff, Kind of work and the days (Today, Last 7 days, Last 30 days, All, Pick dates) narrow it down;
  50 lines a page; Print and Download CSV give what the filters show.

## Activity Log: click a line
- Opens a window: who, when, then **Changed / Before / After**, and under it what did not change. Something new shows "What was saved",
  something deleted "What was deleted", both with their items (or the invoices a payment paid). A posted count or price list shows each item.
- It is saved with the line, so a deleted invoice can still be read. Lines written before this show their text and the stock and prices
  that changed at that same moment.

## Sales agents (8.4)
- **Automatic (the user, 2026-12-17):** saving a sale, on the PC or a tablet, sets SALES AGENT to who is logged on.
  Stock Movement's Agent column shows it.
- **Edit/Delete Cust. Sales Entry → SALES AGENT** (to correct it): find the invoice, pick a name: it is saved for the whole invoice at
  once ("SALES AGENT ROMY set for INV REF NO T0002dr."); "(none)" clears it. The names: only current staff (Setup → Employee).
  An old invoice without one says "Not recorded".
- **Monitoring → View Customer Sales-Agent**: View Customer Sales Entry's grid and totals, with **SALES AGENT** +
  **Display** and **ENCODER** + **Display**: only that agent's or that encoder's lines of the Trandate range, with
  their Total Cash, Credit, Cost and Profit. "(everyone)" shows all. Names: **Staff now** first, then **Only on old sales**.
- Example: T0002dr (₱1,230.00 CHARGE) with SALES AGENT ROMY → View Customer Sales-Agent, SALES AGENT ROMY, Display:
  its two lines, Total Credit 1,230.00.

## Tablets on the shop Wi-Fi (8.2; Utility → Connected Devices)
- **On at every start** (owner, 2026-12-18): tablets can connect as soon as the app opens. **Home** shows a **Tablets** toggle
  switch (admin only; others see it), a **QR code** to scan with the tablet's camera (no numbers to remember), the address under it, and a **Connected Devices** link. Off lasts until the app is closed.
- The admin clicks **Let tablets connect** (Port 8787, can be changed while off). The screen shows the address to
  open on a tablet, e.g. `http://192.168.1.20:8787`, and the devices: Device (from its browser, e.g. "Android tablet ·
  Chrome"), Address, Staff, Connected, Last seen, Status (**Online** / **Away** after 45 seconds), **Disconnect**.
  **Turn tablets off** asks first when tablets are online. The top bar shows **Tablets: N** while tablets are on.
- The screen always shows the steps to connect (same Wi-Fi, Let tablets connect, type the address, log on, keep the PC
  on). **Devices that have logged on** lists every tablet or phone used, now or before: Device, Address, Staff, Log ons
  (how many times), First, Last; newest first, at most 100. Phones work the same way as tablets.
- On the tablet: **User Validation** (Username, Password, OK), then **Sell · Invoices · To do · Stock · Receive** at the
  bottom and **Guide** at the top (owner and user, 2026-12-18; light look, built for an 11" tablet held either
  way and for phones):
  - **Sell** (first, the cashier's main page) = Customer Sales Entry: search; every item shows Description, Code, Stante,
    **UM**, **Unit Price**, **Retail Price**, **Credit Price** (when set) and **Stock on Hand** (red "Low · warn at 5" or
    "Out of stock", amber "Not counted (NaN)"). Quick **+ 1** and inline **− / +** buttons adjust Qty right on the list;
    tapping an item opens the short **Qty window** (the PC's own Qty window in
    simple mode): **Qty** (starts at 1, selected, with **− / +**) and **Unit** side by side, **Price** with its **Change** pencil,
    **Total**, full-width **Accept** and **Cancel**, and **More options** (reveals Discount, Select Price — Retail,
    Terms 30 / 60 Days, Other terms, Override with reason — and Price history; opens by itself when needed). The
    invoice reads **Qty | Unit | Sdesc | Uprc | Tamount | Discount**, a blue **Discount on the whole invoice** button above TOTAL DUE; cashiers save overrides and discounts directly (recorded in the Activity Log under their name); TOTAL DUE priced by the PC, then INV TYPE, INV REF NO, TERMS, P. O.
    Number, **CUSTOMER** (tap → **Past customers**, newest buyer first, search, "+ New customer" opens **Add a customer**: Company, Address, Contact no., Add customer or Just the name; picking one fills the
    ADDRESS), ADDRESS, Encode by, MODE OF PAYMENT and REF NO. (required for GCash, MariBank, bank transfer, cheque).
    SAVE → "Are you sure all details are correct and final?" → Yes. Upright or on a phone, the invoice opens from the
    blue bar at the bottom ("2 items · ₱600.00 · Invoice ›").
  - **Invoices**: the saved invoices of the last 60 days, newest first, or one by its INV REF NO; tap an item to change
    its Qty or **Remove** it (asks first). Stock follows at once. Cashiers may do this (PC and tablet); deleting a whole
    invoice stays on the PC for encoders and the admin.
  - **To do**: "N to count" (Stock on Hand NaN) and "N low on stock", each with its list; tap an item to type the count.
  - **Stock**: every item's Stock on Hand, **All items** / **Low on stock** / **To count**; tap one to type a new count
    (− / +, note optional, **Save count**) and see its **Stock Movement** of the last 90 days. Saved like Product Entry →
    Edit → Stock on Hand (a Count line, an Activity Log line with old → new). Cashiers may count (owner, 2026-12-18).
  - **Receive**: a delivery from a supplier like Purchase Entry: tap an item to add 1 and adjust its Qty right on the
    list with **− / +** (or type the number), then in **Delivery** tap SUPPLIER for the list of suppliers (search, Show more, or **+ Add supplier**), INV REF NO,
    CASH / CHARGE with TERMS in days, check Unit Price and Retail (filled from the item); SAVE adds the stock at once.
    Cashiers may receive.
  - **Guide** (top bar): Lesson 11 (The tablet) of the staff guide, the same file the PC's Guide shows.
  - **Encoders and the admin** also get **New item** (Stock) and **Edit item** (in an item's window; not lumber), saved
    like Product Entry (Description, Category, Item Code suggested, Um, Stante, Unit Price, Retail Price, Credit Price,
    Warn at, Stock on Hand for a new item), and a **More on the PC** window right after they log on (once per log on) saying what is only on the PC.
  - **Invoices older than 60 days** are fixed on the PC only: "INV REF NO 123 is older than 60 days. Fix it on the
    PC: Transaction → Edit/Delete Cust. Sales Entry."
  - Line icons (no emoji) on the tabs and buttons.
  - The screen keyboard never hides what is typed: while it is open the bottom bars step aside, windows sit above it
    and the box scrolls into view.
- The PC saves it like Customer Sales Entry: prices from the database, stock down at once, Encode by = the tablet's
  staff, a line in the Activity Log. A level that may not sell, a removed staff or a Disconnect sends the tablet back
  to its log on. Five wrong passwords from one tablet: "Too many wrong passwords: wait a minute, then try again."
- Example: Ana (cashier) taps SAMPLE CEMENT twice (₱265.00 each), INV REF NO T-501, CASH, SAVE → "Saved INV REF NO
  T-501 · ₱530.00"; Stock on Hand goes from 50 to 48; View Customer Sales Entry shows T-501 with Encode by ana.

## Check Issue panel (Home)
- Home shows their main window's **Check Issue** panel: the checks the store gave suppliers (Payment ▸ Supplier, MOP
  Check), by Check Date: Date Issue, Supplier, Inv no., Check Amt, Check no., Check Date, Bank Name, O.R. no., and the
  blue total.
- **Check Issue** (shown when Home opens) = Check Date from today to 30 days ahead; **Display all Check Issue** = all
  of them. 200 at a time, **Show more** for the rest.
- Example: a ₱12,500.50 check to SAMPLE SUPPLY dated two days from now shows under Check Issue; the total reads
  12,500.50.

## Exit (Utility menu, F12)
- **Utility → Exit** or **F12** anywhere asks "Exit the program?", then closes it. Everything saved is already in the
  database; when Customer Sales Entry has items not saved yet, the question warns that they will be lost.

## View Deleted Items and View Deleted Item-individual (Utility menu)
- **View Deleted Items** has their two tabs: **View Deleted Sales Entry** lists the sale lines deleted in Edit Delete
  Sales Entry (Delete Item or Delete All) by the date they were deleted, with Inv. no, Customer, Description, Qty,
  Price, Amount and the totals; **View Deleted Items** lists the items hidden from the lists (no dates). PRINT prints
  the tab's list.
- **View Deleted Item-individual** opens Stock Movement with only the hidden items in its list; click one to see its
  whole ledger.
- Example: T0001 (2 sacks at ₱265.00) deleted today → View Deleted Sales Entry: T0001, Sample Builders, Portland cement,
  Qty 2, Price 265.00, Amount 530.00.

## Update Pricelist (Utility menu)
- Their **Setup Price List**: type part of a **Description** and / or pick a **Stante**, **Display**: Code,
  Description, Um, Stante, Base Price, Retail Price, 30 Days, 60 Days, W S Price.
- Click an item, type its new prices (VAT included), **Add** (Enter). Changed prices show in bold on the list to post.
  **POST** changes every item at once (none if one is wrong) and writes each change into the item's Price history, so
  sales already made keep their old prices.
- Example: SAMPLE CEMENT Retail 265.00 → 280.00, 30 Days 275.00 → 290.00 → Add → POST → "POSTED: 1 item changed."
  Price history shows both changes with the note "Update Pricelist 12/08/2026".

## Post Beg. Inventory (Utility menu)
- Their **Post inventory by location**: pick a **Stante Location** (or All), **Display**; click an item, type what was
  **Counted**, **Add** (Enter). Do the others, then **Post**: each item's Stock on Hand becomes what was counted, all at
  once (none if one is wrong, e.g. half a sack), each logged in Stock Movement as a count "Beg. Inventory <date>".
- An item not counted yet (blank Qty) is counted from now on. Products → Edit → Stock on Hand still works for one item.
- Example: RACK1 → Display → Portland cement 40kg (Qty 50) → Counted 42 → Add → Post → "POSTING SUCCESSFUL: 1 item."
  Qty shows 42; Stock Movement shows −8 "Beg. Inventory 12/08/2026".

## Post Customer / Supplier Balance (Utility menu)
- The beginning balance of each customer (or supplier): what they owed on the **Date**, before the first invoice in
  the app. Their AR Ledger starts from it (Beg. Bal), and Avail. Balance, Payment and the Statement count it.
- Click a name, type the **Balance** (below zero = paid ahead), **Add**; do as many as needed, then **Post Beg.
  Balance**: all of them at once, or none if one is wrong. Posting again replaces the old one.
- Example: SAMPLE BUILDERS → 1,250.50 → Add; SAMPLE HOMES → -300 → Add → Post Beg. Balance → "Posted 2 beginning
  balances dated 12/08/2026."

## Statement of Account - Customer (Report menu)
- Click a customer: their unpaid CHARGE invoices (Customers Unpaid Inv) with amount, balance and due date; From starts
  on the oldest one and to on today. Customer - Invoice Payment History shows the payments (and returns) of the
  clicked invoice with the balance left after each.
- **Select all** puts the unpaid invoices dated From–to on the statement; **Add** puts the clicked one. Each line:
  Amount, Payment (payments and returns), Balance, Due Date and **Avail Bal.** (running from the oldest);
  **PLEASE PAY THE AMOUNT OF** = the sum of the balances. Worked out in the database (Compute does it again).
- **Print** asks first, then prints their Statement of Account: store, Tel. No., Date Period, the customer, Tran Date,
  Ref. Inv. No., Ref. Amount, Balance, PLEASE PAY…, the two notes and "Received Unpaid Original Copies by".
- Example: T0001 ₱1,060.00 paid ₱600.00 → Balance 460.00; T0002 ₱265.00 unpaid → Balance 265.00, Avail Bal. 725.00;
  PLEASE PAY THE AMOUNT OF 725.00.

## Print Inventory by Location and Print Inv. Master List (Report menu)
- Pick a **Stante Location** (or All locations) and **Display**: its active items by description, with Code, Um and
  Stock on Hand (blank = not counted yet). The **master list** adds Price, Total (Qty × Price) and the grand Total.
- **Select all** puts every item shown on the list to print; or click an item and **Add** (double-click / Enter).
  **Remove** and **Cancel** take items off. **Print Short** / **Print Long** ask "Print this Stante?" and print on short
  (8.5 × 11 in) or long (8.5 × 13 in) bond, over as many pages as needed, with the Stante and the date on top.
- Example: RACK1 → Display → Select all → Print Long: "All 2 items of RACK1"; the master list prints SAMPLE ANCHOR,
  2 PCS × 10.00 = 20.00, Total ₱20.00.

## Print Daily Expense and Collected Cheque (Report menu)
- **Print Daily Expense** opens their **Expense Header**: today's expenses (any From / to), Display by date, Description or
  Ref. no., Select Description. Each line shows the **Cash Out**, the **Cash Return** (what the employee brought back)
  and the **Actual Exp**; **Total Expense** is the Actual Exp of the whole range.
- Click a line → **Edit** → type the Cash Return → **Update**: the Actual Exp, Total Expense, Home, Reports and cash flow
  all count the new amount. Not more than the Cash Out; a stock purchase has none (its amount is its products).
  **Delete** asks first (a stock purchase still takes its products back out of stock).
- **Print** prints their **Summary of Daily Expense** on as many pages as it needs: Ref. No., Actual Exp., Expense
  Heading, Particular, Received by, the total and "Prepared by:".
- **Collected Cheque** lists every check customers paid with, by **Date Issue** (the payment date), **Check Date** or
  **Due Date** (of the invoice): customer, Inv no, amount, check no., check date, bank, O.R. no; Total Check Amount;
  Name of Customer picks one customer. **Print** prints the list.
- Example: GASOLINE, Cash Out ₱1,500.00 → Edit → Cash Return 200 → Actual Exp ₱1,300.00, Total Expense ₱1,300.00.

## The View screens (Monitoring menu)
- **View Supplier Purchase Entry**, **View Sales Per Item**, **View Stock Delivery / Stock Transfer**, **View Paid and
  Unpaid** (customers and suppliers), **View History Customer / Supplier Purchases**, **View Sales Return**, **View
  Purchase Return**, **View Expense by Description** and **View Supplier's DueDate** all work like theirs: Trandate
  From / To (typed dates show at once), their Display buttons (by date, by Description, by Refno / Invref), Select
  Description / Customer / Supplier where theirs has it, tabs where theirs has them (UNPAID / PAID; Due Date / Date
  Issue; Display Purchase Entry / Display Purchase item Entry), the blue totals, PRINT-Summary and Exit.
- Lines come newest first (Supplier's DueDate: soonest first, and it opens with To 30 days ahead so bills coming
  due show), 200 at a time, more while scrolling; the totals always
  count the whole range. Download CSV saves every line of the range to Downloads. Click a sale's line for its slip.
- Example: View Paid and Unpaid → UNPAID: T0002 SAMPLE BUILDERS Cramnt 530.00 Paid 0.00 Balance 530.00; Total
  Balance ₱530.00. After a ₱530 payment it moves to PAID.

## AR Ledger - Customer / - Supplier (Monitoring menu)
- Like their **Customer AR Ledger**: the list (Customer, Code) with a find box on the left; click a name → **Display
  Ledger** (or double-click / Enter) → its ledger: Date, Inv. No., Description, Debit, Credit, **Avail Bal.** after each
  line, and a payment's M O P, Bank, Check No., Check Date, OR No. **CREDIT LIMIT** and **Total PDC** at the bottom.
- Lines: Beg. Bal, each CHARGE invoice (debit), each payment line (credit), Adjustment + / −, Sales Return (credit).
  Example: T0001 ₱1,060.00 CHARGE → Avail Bal. 1,060.00; Payment OR-1 ₱600.00 → 460.00. The newest line's Avail
  Bal. is the balance Payment and Customer's Entry show.
- Newest first, 100 lines at a time, more while scrolling. **AR Ledger - Supplier** is the same for suppliers
  (CHARGE deliveries, payments to them, adjustments, Purchase Returns).

## Expense Entry: Voucher (Transaction menu)
- Like their **Voucher**: the boxes are open right away: Transaction Date, Ref. no., Expense for (their Expense Description
  list; **+ Add new expense…** adds one there, every staff may), Received by (names from earlier vouchers), Amount, M O P (Cash or Check: Check no., Check Date, Bank) and
  Particulars (max 254 characters, with how many are left). **Save** → "Save this Voucher?" → "Successfully Save:
  Ref. no. V-0001, LIGHT BILL, ₱1,500.00 received by TEST CLERK."
- Ref. no. is required and never used twice ("Ref. no. V-0001 Already Exist."). An Expense for that was removed from
  the list can't be used. The Transaction Date can't be in the future.
- Saved as an expense: the Expense lists, View Expense by Description and Print Daily Expense show it.

## Purchase Return (Transaction menu)
- Unified two-pane page with **New return | Edit/Delete saved** tabs (the second also opens from its own Edit/Delete menu item):
  - **New return:** searchable list of saved deliveries on the left (no memorizing Inv. Ref. No.); click a delivery → its Supplier and items (Qty delivered, Returned, Price = its cost) show on the right. Click an item → Qty and Price → Accept. Date, Reason, REF. NO (PRT…), TOTAL DUE → **Save** ("Successfully Save: REF. NO PRT1, ₱480.00 back on INV REF NO DR-1001 (TEST STEEL).").
  - **Edit/Delete saved:** searchable, paginated list of saved purchase returns on the left (newest first); click one to edit Qty/Price, Delete Item, Update Header, or Delete All.
- The items go out of stock (Stock Movement: PRTRN) and what the store owes on the delivery goes down. Never more than delivered less already returned; Edit/Delete Purchase Entry can't cut a returned item below what went back or delete the delivery while it has a return.

## Sales Return (Transaction menu)
- Unified two-pane page with **New return | Edit/Delete saved** tabs (the second also opens from its own Edit/Delete menu item):
  - **New return:** searchable list of saved invoices on the left (by number, customer or item); click an invoice → its Customer and items (Qty sold, Returned, Price) show on the right. Click an item → Qty (starts at what is left) and Price → Accept. Date, Reason, REF. NO (SRT…), TOTAL DUE → **Save** → "Are you sure all detail are correct and final?" → "Successfully Save: REF. NO SRT3, ₱530.00 back on INV REF NO T0001 (SAMPLE BUILDERS)."
  - **Edit/Delete saved:** searchable, paginated list of saved sales returns on the left (newest first); click one to edit Qty/Price, Delete Item, Update Header, or Delete All.
- The items go back in stock (Stock Movement: SRTRN) and the amount comes off the invoice's balance. Never more than sold less already returned; Edit/Delete Cust. Sales Entry can't cut a returned item below what came back or delete the invoice while it has a return.

## Stock Transfer (Transaction menu)
- **Stock Transfer - Delivery Item In** ("Display / Deliveries Entry - For Retail", `DELIVER` / `DLR…`, Stock Movement `STK-+`) and **Stock Transfer - Item Out** ("Stock Transfer Qty-out", `STK TRA` / `STK…`, Stock Movement `STK--`), each unified with **New transfer | Edit/Delete saved** tabs (the second for encoders & admins):
  - **New transfer:** searchable item list on the left (with **+ Add new item**); click an item → Qty → Accept; point at an added item and **Edit / Delete** shows → change its Qty (**Update**) or **Delete Item**; Date, Inv. Ref. No. (optional), Supplier (optional), Reason → **Save** → stock moves with ₱0 bill/sale.
  - **Edit/Delete saved** (also **Transaction → Edit/Delete Stock Transfer**, which lists Item In and Item Out together)**:** searchable, paginated list of saved transfers on the left (newest first); click one, then an item: **Change item** (another Code / Description / Um), **Qty In** or **Qty Out** (one of the two), **Note**, or Delete Item; Update Header (Date, Inv No, Supplier, Reason) or Delete All. Stock follows (`STK edited` / `STK deleted`); the question before Update lists every old → new, and so does the Activity Log, with who.
- Item Out never takes more than a counted item has ("Only 5 BAG of TEST CEMENT is in stock.").

## Payment Adjustment ▸ Customer / Supplier (Transaction menu)
- Unified two-pane page for **Customer** and **Supplier** (replaces the old 6 nested submenu items):
  - **Left pane (add / edit):** switch **Add (+) · owes more** (late interest, extra charge) or **Subtract (−) · owes less** (rebate, discount, write-off); pick the customer/supplier (shows Code and live **Balance now → after this** preview; **+ Add customer** / **+ Add supplier** adds a new one right here) → Date, Inv No., Reason (Description), Amount → **Save** → "Are you sure all detail are correct and final?".
  - **Right pane (saved list):** searchable list of past adjustments (Date, Inv. no, Customer/Supplier, Type, Amount, Reason), newest first; encoders and the admin click any row to load it on the left, **Update**, or **Delete**.
- The Inv No. is used once per customer / supplier ("Inv No. INT-1 Already Exist.").
- Example: Sample Builders owes ₱530; Add (+) ₱150 (late interest) → ₱680; Subtract (−) ₱50 → ₱630.

## Utang (Charge) (Transaction menu)

- Every CHARGE invoice, newest first: Not paid, Late, Paid; Find by customer or invoice number; the total still owed
- Mark as paid: all of it or a part, Cash or Check, OR Number optional
- Home → Utang to collect: late (up to a year) or due in the next 7 days

## Edit/Delete Payment ▸ Customer / Supplier (Transaction menu)
- Like their **Edit / Delete Customer Payment**: every invoice paid, newest first, 50 a page: Trandate, Inv. no,
  Customer, Amount, M O P, Bank Name, Check No., Check Date, Orno, Remarks (PDC for a check dated later). **Search**
  matches the customer, Inv. no, OR Number or check number.
- Click a row → its boxes fill (Trandate, Inv. No., Customer's Name, Amount, Mode of Payment, Bank Name, Check number,
  Check Date, O.R. No.). Type over them → **Update** → "Are you sure you want to Update this Customer Payment
  Entry?" → "Successfully Updated". Trandate, Mode, Bank, Check and O.R. No. change every invoice of the same Payment
  ID; Amount is this invoice's only and can't be more than its balance ("The Amount ₱1,060.01 is more than INV REF NO
  T0002's balance (₱1,060.00).").
- **Delete** → "Are you sure you want to Delete this Customer Payment Entry?" → the amount is unpaid again; a payment
  goes when its last invoice does. The customer and invoice can't be changed: delete and pay again.
- A check number is used once per customer / supplier, here and in Payment Entry ("Check Number 777 Already Exist
  (Payment ID 7).").

## Payment ▸ Customer / Supplier (Transaction menu)
- **Payment**, **Edit/Delete Payment**, and **Payment Adjustment** are submenus (▸) with **Customer** and **Supplier**. Every menu item also has an **i** info tooltip and every screen breadcrumb has **What is this?** explaining it in plain English.
- Modern two-pane layout: customers (or suppliers) on the left with Code and Balance, and a Find box. Click one →
  their unpaid CHARGE invoices (deliveries for suppliers) on the right, oldest first: Inv no., Date, Due (red when
  past), Inv. Total, Balance. Tick them or **Select all** → **Add**.
- Payment details flow top to bottom on the right: **TOTAL PAYMENT** (starts at the TOTAL AMOUNT; type less for a part payment), Date of Payment, Mode of Payment (**Cash** default / **Check** toggle; check fields stay gray "Check only" under Cash), OR Number, Bank (Setup → Bank Name), Check Number, Check Date (later than the payment = **PDC**), next **Payment ID**, and **TOTAL AMOUNT** at the bottom right.
- **+ Add new bank…**, the last choice in Bank (also in Edit/Delete Payment), adds one without leaving the payment and picks it.
  A customer's bank needs only its name, and every staff may add it. One of our own banks (Payment ▸ Supplier) also takes the
  next check number; only encoders and the admin may add it, and a cashier reads who to ask. A name already in the list is just picked.
- **Auto-computed live (no Compute button):** the oldest-first split updates immediately as you add invoices or type TOTAL PAYMENT, with a live *"Still owed"* hint (example: ₱800 on ₱530 + ₱1,060 → ₱530 and ₱270; the second keeps ₱790 to pay). **Save** asks "Are you sure all detail are correct and final?". **Cancel** empties the list, **Exit** asks while there is work.
- Customers need the **OR Number**, never used twice ("OR Number OR-55 is already used (Payment ID 7)."). A check needs
  its bank, number and date (within a year). For suppliers, picking a Bank fills its next Check Number, which moves on
  after Save. More than the invoices picked is refused.
- Setup → Customer's **Avail. Balance** and **PDC** columns are now filled: opening balance + CHARGE invoices −
  payments, and checks dated after today. Edit/Delete Cust. Sales Entry and Edit/Delete Purchase refuse to delete a
  paid invoice or bring its total below what was paid.

## Purchase Entry (Transaction menu)
- The old **Product Delivery Entry**, side by side: find the item on the left, the delivery on the right. Only the two lists
  scroll; Save and the totals are always in view.
- Left: **Find** (Enter opens the first match) and the stock list (Description, Code, Um, **Cost Price**, **Retail Price**,
  Stock on Hand, Location), 50 a page. Smaller windows hide Location, then Code; the Qty box shows both.
- Not in the list yet? **+ Add new item** beside Find (encoders and the admin; also in Customer Sales Entry and Stock
  Transfer) and **+ Add supplier** beside Supplier (every staff) add it on the spot; the delivery being typed stays.
- Click an item (or Enter on it) → the Qty box: **Qty**, **Price** (what the supplier charges per unit, starts at the
  item's Cost Price; a different one shows "Was ₱240.00, up ₱15.00"), **Selling Price**, **Freight** per unit, **Total** →
  **Accept**. **Select Selling Price**: **Same Retail Price** or **New price** (typing in Selling Price picks it). It shows
  what the store earns per unit, in red when it sells for the cost or less (allowed). **Price history** (top right) opens
  the item's price changes and graph; what was typed stays.
- Right: **Date** (an earlier day is fine), **Inv Type** (starts with CASH = paid now; CHARGE = pay the supplier later, "utang"), **Inv Ref No** (the
  supplier's invoice or DR number: "INV REF NO DR-1 Already Exist." as soon as a used one is typed), **Terms, Day(s)** and
  the **Due date** it gives, **P. O. Number**, **Supplier** (from Setup → Supplier) and its **Address**.
- Its lines (Description, Qty, Price, Amount, Selling Price, Freight): click one to change it or **Remove Detail**.
  **Total Due** (Qty × Price) and **Total FR** (Qty × Freight). **Refresh** starts over (asks first; shows once there is
  something to clear), **Close** asks while there is work. A missing box is told under it, with the cursor there.
- **Save** → "Are you sure all detail are correct and final?" → Yes: in one go, stock goes up (Stock Movement: "Dlvry"
  with the supplier and cost), and each item's Cost Price and Retail Price become the ones typed (written in its price
  history, "Product Delivery Entry, INV REF NO …"). Nothing is saved if something is wrong. Example: 20 BAG cement at
  ₱250, selling ₱275, freight ₱5 → TOTAL DUE ₱5,000.00, TOTAL FR ₱100.00; stock 50 → 70.
- A CHARGE delivery is owed to the supplier until it is paid (Payment ▸ Supplier, coming).

## Edit/Delete Purchase (Transaction menu)
- Like the old **Edit Delete Purchase Entry**. Left: every saved delivery, newest first, 50 a page. **Find** takes the Ref. Invoice
  Number, the supplier or an item; each row shows the item that matches. Enter opens the delivery with exactly that number, else the
  first in the list. Right: its Date, Supplier, Inv. Type, Terms and Due date, its items (Stock Code and Um in the item's box),
  **Remarks** (Paid / Unpaid), **Balance** (still owed) and Total Amount.
- Click an item → change Qty, U-Price or Freight → **Update** (the box says "2 BAG comes back out of stock.").
  **Delete Item** takes its Qty back out of stock (not the only item: **Delete All**). **Delete All** deletes the
  delivery and takes all its items back out of stock. Taking back stock that was already sold is refused: "Only 15
  BAG of … is left: the rest of this delivery was already sold." The item's saved prices stay as they are.
- Changing the boxes at the top right, then the **Update** that appears there, changes the Date, Supplier (from the list), CASH / CHARGE and Terms; the Due
  date follows.
- **Wrong dates, many at once** (here and in Edit/Delete Cust. Sales Entry): tick the boxes on the left (Shift+click or Shift+↓ for a
  run, the top box for the page, up to 500 over several pages) → **Change date**. Of several days: **Keep the days apart** moves them
  together, **All on the same day** gives one date. It asks "Are you sure?" with the old and new dates first. All or none; due dates and Stock Movement follow.
- **Delete selected**: a red warning (how many, the total, their numbers; No has the cursor), then all or none, stock follows. One with a
  payment or a return is named and nothing is deleted. While some are selected the right side only lists them, with their total.

## Edit/Delete Cust. Sales Entry (Transaction menu)
- Like the old **Edit Delete Sales Entry**. Left: every saved invoice, found by Ref. Invoice Number (INV REF NO), customer or item,
  the same way as Edit/Delete Purchase. Right: its Date, Customer, Inv. Type, Terms and Sales Agent, its items, **Remarks**, **Balance**
  and Total Amount.
- Click an item → change **Qty** and **S-Price** (Amount follows) → **Update** → "Are you sure, all detail
  are correct and final?" with what happens to stock ("1 BAG goes back to stock."). **Delete Item** → "Are you sure,
  you want to delete this item?": its Qty goes back to stock. The only item can't be deleted that way ("…use Delete
  All to delete the invoice.").
- Typing in the invoice row, then its **Update**, changes the Date, Customer, Inv. Type and Terms, checked like Customer Sales
  Entry (a CHARGE invoice needs the customer and terms; no future date). **Delete All** → "Are you sure, you want to
  delete all item?": the invoice is deleted, every item goes back to stock, and its INV REF NO can be used again.
- Unlike the old program, stock always follows, with a Stock Movement line ("SALES edited", "SALES deleted"); totals,
  VAT and the invoice discount's share per line are worked out again, so View Customer Sales Entry, Reports and the
  customer's balance follow. **Exit** asks first while an edit isn't updated.

## Invoice Control (Setup menu)
- Like the old screen, ready to type in (no Start first): **Control No.**, **Start** and **End** (the first and last INV REF NO) → **Go**
  lists booklets of 50 numbers, Control No. counting up (Start 20601, End 20750, Control No. 13 → 13: 20601–20650,
  14: 20651–20700, 15: 20701–20750; No of Booklet 3). Click one and **Remove** to leave it out; **Save** asks "Are you
  sure you want to Save this Control number?" and saves them all, or none if one clashes with a saved booklet.
  **Cancel**; **Exit** asks first. Below: the saved booklets, newest first, 50 a page.
- Messages: "Type the Control No., Start and End as numbers."; "Start to End must be whole booklets of 50 (e.g. 20601
  to 20650): this is 40 numbers."; "End must be after Start."; "Control No. 20 (…) clashes with saved Control No. 14 (…)."
- **Customer Sales Entry**: the save dialog shows "INV REF NO 20605 (Booklet 13)". When booklets are kept and an
  all-digit INV REF NO is in none, it says so in red ("…is not in any invoice booklet…"); the sale can still be saved.

## Products (Setup → Product Entry)
- **Find** by Description, Stock Code, category or Stante (type FRONT003 to see what is on that shelf), a **Category** filter,
  and **Show hidden**. Enter in Find picks the first one. The list: Stock Code, Description, UM, Unit Price (cost), Cash Price,
  Stante, Stock on Hand (NaN in red, low stock marked), 50 a page.
- Click an item: the panel on the right shows its Cash Price and Stock on Hand, its buttons **Edit**, **Add stock**, **Price
  history**, **Delete**, then Unit Price, Credit, Price A, Price B, Um and Stante Location ("Not set" when empty).
- **Add New** (top right) and Edit (or a double-click on a row) open the item window, where Save and Cancel are. **Delete**
  asks and hides the item; with Show hidden, **Bring back** undoes it.
- **Delete forever** (a hidden item, the admin only) erases an item added by mistake, with its price history and counts, and
  frees its code; it asks first and can't be undone. An item that was ever sold, bought, returned or moved is refused, even if
  that paper was deleted since: "… was already used …, so it can't be deleted forever." It is in the Activity Log.
- **New Item** form, in the old screen's order: Category first (picking it fills a free Stock Code), Stock Code, Description, Um (starts empty),
  Cash Price, then **Other prices** (Credit, Price A, Price B, optional), **Unit Price** (cost), **Stante Location** (suggests the
  shelves already used), Stock on Hand and the reorder warning.
- **Can't be empty**, new or edited: Category, Stock Code, Description, Um, Cash Price, Unit Price. Save turns each empty box
  red with what to type under it ("Type the Description."), puts the cursor in the first one and saves nothing. A Unit Price of
  0 counts as empty. An old item that came without a Unit Price asks for it the next time it is edited.
- Credit, Price A and Price B are typed the same way as the Cash Price (with or without VAT) when selling, Credit is the Terms 30 Days price and Price A the Terms 60 Days price; Price B (wholesale) is only kept.
- Add, edit, hide and show products. Hidden products can't be sold but stay on old slips.
- **Generate** next to Stock Code makes a free code from the category: Lumber → LUM-0001, Plywood & Boards → PB-0001, then the next number (no category → ITM-0001). Codes of hidden products are never reused. Changing the category afterwards makes a new code (a code you typed yourself is kept).
- Category is picked from a list. **+ Add new category…** at the bottom of the list adds your own (e.g. Glass & Aluminum); it is then in the list for every product. "paint" and "Paint" count as the same category.
- Lumber priced by board foot (offered for every category with the word "lumber" in its name, e.g. Lumber, GOOD LUMBER, COCO LUMBER, and on by default there; untick it to type an Um and a Cash Price as usual): enter thickness (in), width (in), length (ft) and the selling price per board foot; the app shows the board feet and the price per piece (e.g. 2"×4"×10' = 6.67 bd ft × ₱55 = ₱366.85 per piece). The cost field is what the store paid for one piece (or one unit).
- **Price includes VAT (12%)** under the Cash Price (and the lumber price per board foot): untick it to type the price before VAT. The app adds 12% and saves the price customers pay (₱100.00 → ₱112.00); the form shows "customers pay ₱112.00 (₱100.00 + ₱12.00 VAT)". Editing shows the price the way it was typed. A new product always starts ticked (the store is VAT-registered).
- A new product starts with empty boxes (no 0 to erase): a blank stock counts as 0; a blank **Warn when stock is at or
  below** stays **NaN** (not set, no warning) until a number is typed (0 = never warn). The list's last column, **Warn at**,
  shows it; items from the old system start at NaN.
- Units: pc, length, sheet, sack, box, roll, set, pair, gal, can, bottle, bag, pack, kg, m, ft, bd ft, cu m, L, yd, load (the last few are units the store's old system uses).
- **Edit** shows **Stock on Hand**: change it to what you counted and save. It is recorded as a physical count, together with the other changes (if the number is refused, nothing is saved).
- **Add stock** (beside the list) adds what arrived: "Now 65 → after 115". To also record what you paid, use Transaction → Purchase Entry instead (it adds the stock too). To correct the number after counting, use **Edit** and type the stock you counted. Every change is recorded.
- Reorder warning level per product.
- **Price history** (owner's request; button on each item): every change of the Cash Price, Unit Price,
  Credit, Price A and Price B with its date and where it came from (New item, Product Entry, the old
  system), a graph of Cash Price and Unit Price over time with a dot for each sale, and the prices it was
  actually sold at (newest 50; Stock Movement has them all). Changing a price never changes old sales.
  Items already in the store when this came in start with their prices of that day.
- **Same item?** While typing a Description, items that look the same (same sizes, the same words give or
  take a typo) are named under it, with a reminder to change that item's price instead of adding a copy.
- The list shows 50 products a page: "51–100 of 230" and page numbers (‹ 1 2 3 4 5 ›) to go straight to one. Each category shows its icon.
- A new store starts with no products: the owner adds each item with its price and current stock.

## Transactions
- One place for money in and out: pick **Daily**, **Monthly** or **Yearly** and the day, month or year (‹ › and **Today**).
- Tiles: **Sales** (and how many), **Expenses** (and how many), **Sales minus expenses** (red when below 0). This is money in minus money out for the period, not profit.
- **Sales**: every sale of the period, newest first, 50 a page. Click one to see its sales slip and print it again.
- After **Save expense**, the list shows the expense's day with "Expense saved: …", so it never seems to vanish.
- **Download sales CSV** (on Sales) and **Download expenses CSV** (on Expenses).
- **Expenses**: every expense of the period, 50 a page, with **Download expenses CSV** (Date, Category, Note, Products bought, Amount; saved to Downloads like the other CSVs).
- **Add expense**: what it was for (Stock purchase, Electricity, Water, Rent, Salaries & wages, Transport & delivery, Internet & phone, Repairs & maintenance, Taxes & permits, Supplies, Other), the date paid (today or earlier), a note and the amount.
- **Stock purchase**: search for the products you bought (**Enter** adds the first one found), and type how many and either the **cost of one** (filled in from the product's cost) or the **total cost** of the line, whichever the receipt shows; the other is shown worked out (₱2,808 for 20 → ₱140.40 each). The total of the purchase is worked out for you. Saving adds the quantities to stock (recorded in the stock history as "Expense #N"). A stock purchase can also be just an amount, without products.
- **Delete** (asks first) removes an expense entered by mistake. Deleting a stock purchase also takes its products back out of stock; it is refused if some were already sold (correct the stock in Products first).

## Reports
- **Daily**, **Monthly** or **Yearly**. Pick the day (calendar), the month and year, or the year; **‹ ›** go to the previous/next one, **Today** comes back.
- Totals: total sales, number of transactions, average sale, VAT included, discounts given (on whole sales and on single lines).
- Charts: sales by hour (daily), by day (monthly) or by month (yearly), with the best hour/day/month labeled. Point at a bar (or Tab to it) to see its exact amount and number of sales.
- Payment methods, sales by category and the 10 best sellers, each with amount and share. Category and
  best-seller amounts are after every discount (a whole-sale discount is shared by its lines), so the
  categories add up to Total sales.
- Each sale and its slip, and the expenses, are in **Transactions** (Monitoring → View Customer Sales Entry).
- **Download sales CSV** (one row per sale, with a "VAT applied" Yes/No column) and **Download items CSV** (one row per item sold) save to the Downloads folder, named like `sales-2026-12.csv`; an earlier file is never overwritten. They open in Excel or Google Sheets and include every sale of the period.
- **Print / Save as PDF** prints the report with its charts (always light, on as many pages as needed); choose "Save as PDF" in the print window to keep or send a file.
- Low stock list: items at or below their **Warn when stock is at or below** level, the furthest below first
  (the 100 lowest, with the real count). A level of 0 means no warning.

## Settings
- Store name, address, TIN, phone, and the message at the bottom of the slip.
- **Appearance**: Same as computer, Light or Dark. Changes at once (title bar too) and is kept on this computer.
- **Export all data** (for support): one `lumber-pos-data-<date>-<time>.zip` in Downloads with a copy of the
  database, every table as CSV and `info.txt` (app version, database version, row counts). The store sends
  it to the developer when something looks wrong; nothing is sent by itself and it never overwrites a file.
- **Send data to developer** (beside it): the same .zip, then the folder with the file opens and an email to the
  developer opens with a subject and a note ("…drag the file from the folder that opened into this email"). The
  developer's email is typed in **Store details** ("Developer's email"); without it the button says to type it first.
- **Stock on Hand check** (only when there is something to check, after loading the old system's data): the items
  whose old Stock on Hand differed from what their history adds up to, biggest difference first, 50 at a time
  (**Show more**). Columns: Item code, Description, Um, Theirs, From history, Difference. **Keep theirs** leaves the
  stock; **Use history** sets it to the history's number, logged in Stock Movement as a Count ("Stock on Hand check:
  the history's number kept"). Either way the item leaves the list.

## Updates
- The app checks for a new version when it opens, every few hours, and when the internet comes back.
- When one is ready: "Lumber POS X is available." → **What's new**, **Later**, **Update and restart**. Your data is kept.

## Guide
- **Guide** (top right): the staff guide with pictures, one part per screen area, built into the app so it
  works offline and matches the installed version. The list on the left jumps to each task; click a picture
  to see it bigger. A **lesson** goes step by step: do the steps, compare with the green **You should see** box,
  press **Mark as done**. **Open in web** shows every lesson as one page in the web browser, to read beside the app (works
  offline too); the bar at the top counts them (kept per staff on that computer). Written from `docs/guide/*.md` (changes waiting to be written up: `docs/guide/TODO.md`).

## About
- **About** (top right): version, the feature request window (new features can be suggested from December 18, 2026 up
  to June 18, 2027; after that the store keeps the software but no new features are added), **Check for updates**, and
  where the log files are (**Copy log folder** to send when reporting a problem).

## Always one window
- Opening the app again brings the open window to the front instead of starting a second copy.

## Import from old system (Settings)
- **Settings → Import from old system → Choose export files…**: pick `stock_mstr.txt` (the products exported from the old back-office program) and `category.txt` (its category list, for the category names), and optionally `dbo.c1.txt` (their customer table, from the export's `trhata` folder): active customers come in with their Cust. no, address, Contact no and Credit Limit (for the CUSTOMER suggestions in Customer Sales Entry and, later, Customer's Entry and the AR Ledger); the same name twice is kept once. Optionally `dbo.s1.txt` (their supplier table, same folder): active suppliers come in with their code, address and Contact no.
- Nothing is saved yet: the preview shows how many products, how many are hidden (not active in the old system), how many have stock, the categories, the first products (Item code, Description, Category, Um, Stock on Hand, Cash Price, Unit Price) and **Check these first**: every line left out or changed, grouped (new item code given, unknown Um set to pc, Stock on Hand blank or below zero comes in as NaN (not counted yet), numbers that couldn't be read, no Cash Price yet) with the line and item.
- **Import N products** saves them all in one go, or nothing if something fails. Their item codes are kept; a missing, unusable or repeated code gets `OLD-0001`, `OLD-0002`… Their "Unit Price" becomes the cost and their Cash Price the selling price; Stock on Hand is recorded in the stock history.
- Only into an empty store (no products, no sales): the preview says so and keeps Import off otherwise.

