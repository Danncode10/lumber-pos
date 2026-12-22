# Changelog

## Unreleased

- Edit/Delete Stock Transfer changes everything on an item, like the old program: the item itself (Code, Description, Um), Qty In, Qty Out and a Note; stock follows, and the Activity Log says who changed what, old → new
- Stock Movement shows who saved, edited or deleted a stock transfer
- Stock Transfer (Item In / Item Out), Sales Return and Purchase Return: point at an item you added and **Edit / Delete** shows; click it to change its Qty (and Price on a return) or delete it, before or after Save
- Transaction menu: **Edit/Delete Stock Transfer** (saved Item In and Item Out in one list), **Edit/Delete Sales Return** and **Edit/Delete Purchase Return** have their own items; on the entry screens the tab is now called **Edit/Delete saved**
- A new look for the Log on window, on the PC and the tablet: a photo of the Big A shop at dusk, then the User Validation card pops up over it as glass
- INV REF NO takes letters as well as numbers (PC and tablet); a number already used is saved with the next free mark after it (19103dr, 19103dr/, 19103dr//, then more slashes), and the confirm window says so
- INV REF NO is blank when the app opens; after an invoice is saved, the next one is filled in with the next number and the same mark (1234567dr// → 1234568dr//, or 1234568dr/// when that is used), on the PC and the tablet
- Tablet Receive: tap SUPPLIER for a real list of suppliers (search, Show more, + Add supplier); the old suggestion list didn't show on phones and tablets
- About: says new features can be suggested from December 18, 2026 up to June 18, 2027; after that the software stays yours, without new features
- Customer Sales Entry: when an INV REF NO is already used it says so and offers the free marked ones; ↓ / ↑ move between Qty, Price and Discount in the Qty window
- Payment ▸ Customer / Supplier: the **Payment** amount of each invoice in "Invoices to pay" can be typed, so one invoice can be paid by several checks or a payment split any way; TOTAL PAYMENT follows the amounts typed; paying more than an invoice owes is allowed after a warning and recorded in the Activity Log
- Selling (PC and tablet): cashiers save price overrides and discounts directly without a supervisor Username/Password popup (all changes stay recorded in the Activity Log under their name); item Discount has ₱ / % toggle buttons; Override reason sits right below More options with quick chips; whole-invoice discount button stands out above TOTAL DUE
- Tablet: inline `−` / `+` quantity buttons while choosing items on Sell and Receive (and in the Qty window), big blue Back to items on Receive, and removed the last custom number pad on Invoices
- Tablet: simpler item window (Qty, Unit, Price with Change pencil, Total, Accept, Cancel stay above the keyboard; Discount, Select Price and Price history sit behind **More options**)
- Tablet: Add a customer (Company, Address, Contact no.) from + New customer; More on the PC window after an encoder or admin logs on
- Tablet Sell uses Customer Sales Entry's Qty window (Select Price, Override, Discount, Price history), whole-invoice Discount and supervisor approval; TERMS of any days or a due date; pencil and Price history beside Price; P. O. Number placeholder
- Tablet: encoders and the admin add and edit items; a note on what is only on the PC; invoices older than 60 days are fixed on the PC; line icons instead of emoji
- Tablet: Clear on Sell and Receive asks "Are you sure?" (No, keep it / Yes, clear)
- Tablet: Invoices (cashiers fix a saved invoice's Qty or take an item off), To do (to count / low on stock), a ? Guide (Lesson 11, also in the PC's Guide); the keyboard no longer covers the Qty pad
- Tablet Sell matches Customer Sales Entry: Qty window (Qty and Unit separate, number pad), Qty | Unit | Sdesc | Uprc | Tamount, INV TYPE … REF NO., and a Past customers list
- Every Download CSV and Export all data opens a window: Saving… with a moving bar, then the file's name with **Open** (in Excel) and **Show in folder**
- Setup menu: removed Update Description (it was never built)
- Profit and sales totals are for the admin only: cashiers and encoders no longer see Home's Sales today, Sales Summary and Charts, the Insights tabs, or the profit columns
- Tablet: a new look with three tabs: **Sell** (each item shows UM, Stock on Hand with a low-stock warning, Unit Price and Retail), **Stock** (count and edit Stock on Hand, see Stock Movement) and **Receive** (a delivery from a supplier). Cashiers may count stock and receive deliveries
- Home puts **Daily work** first, in big buttons (Customer Sales Entry stands out); today's totals and Utang follow, and Check Issue moves to the bottom
- Home has a **Tablets** toggle switch and a QR code to scan with the tablet's camera (no address to type), plus a Connected Devices link; tablets are on every time the app starts (the admin can turn them off until it closes)
- Qty and Unit are separate, like the delivery receipt: a **Unit** column in Customer Sales Entry, a Unit box beside Qty in the item window (Qty starts at 1), and Qty | Unit | Articles | Unit price | Amount on the printed slip
- The program is now called **Big A POS** on screen (window title, header, status bar, About, updates and the Guide)
- Product Entry shows **Warn at** (when to warn of low stock) for every item. An item whose level was never set shows **NaN**; Edit and type a number to start the warning (0 = never). Items from the old system start at NaN.
- Monitoring → Customer Sales keeps Daily / Monthly / Yearly (and typed dates) when you switch between All Sales, By Item, Insights and By Customer
- Guide: Lesson 10, Monitoring (tracing stock in Stock Movement, Customer/Supplier AR Ledger, Customer Sales & Shop Insights, Supplier Purchases & Purchase Insights, Paid & Unpaid with Bills Due & Checks Issued, and Returns & Transfers)
- Simplified the **Monitoring** menu from 16 screens down to 6 clean, unified screens with zero data lost: **Stock Movement**, **AR Ledger** (Customer | Supplier), **Customer Sales** (All Sales with inline Agent/Encoder filters | By Item | Insights | By Customer), **Supplier Purchases** (By Item | By Delivery | Insights), **Paid & Unpaid** (Customer/Supplier Unpaid & Paid, Bills Due, Checks Issued), and **Returns & Transfers** (Sales Return | Purchase Return | Stock Transfers)
- Modern look + Daily / Monthly / Yearly period picker across all Monitoring, Report, and Utility view screens (`ViewScreen`), plus visual **Insights** tabs in **View Sales Per Item** (most profitable, fastest moving, most restocked, top customers, pricing watch) and **View Supplier Purchase Entry** (top suppliers by spend, biggest spend items, most restocked, freight costs, and supplier price hike watch)
- Modern look for Monitoring → View Customer Sales Entry and View Customer Sales-Agent: one clean card with 4 summary totals up top, aligned period/date filters, dense clickable sales table with hover explanations on Unit Cost / S-Price / Net / Cm / Tcm, and Print/CSV/Exit in the footer
- Guide: Lesson 9, Expenses (cash and check vouchers, adding a new expense kind on the spot, Cash Return for change brought back, and printing daily expenses)
- Guide: Lesson 8, Returns and stock transfers (Return vs Stock Transfer, Sales Return, Purchase Return, Delivery Item In, Item Out, and editing/deleting saved ones on the same page)
- Sales Return, Purchase Return, and Stock Transfer (In & Out) now each include a Saved returns / Saved transfers tab with a clickable list to edit or delete past entries right on the same page (dropped the 3 separate Edit/Delete menu items and blank Find boxes)
- Guide: Lesson 7, Payments (Utang vs Payment, splitting cash oldest-first, checks & PDC, paying suppliers, fixing/deleting payments, and one-page Payment Adjustments)
- Payment Adjustment is now one page for Customer and one for Supplier (Add +, Subtract −, search, edit and delete all on the same screen instead of 6 nested menu items)

- Plain-English "i" info tooltips on every menu item and "What is this?" beside every screen breadcrumb — keeps the old system's names while explaining every tab in normal human words with peso examples

- Payment ▸ Customer / Supplier and Statement of Account compute automatically as you add invoices or type TOTAL PAYMENT — no Compute button needed

- Modern look and clearer labels across all remaining unexplored screens: Edit/Delete Payment & Adjustment, Sales/Purchase Return (now lists saved invoices/deliveries on the left — no memorizing Inv. Ref. No.), Edit/Delete Return & Stock Transfer, Stock Transfer In/Out, AR Ledger (loads on click + shows Balance), Statement of Account, Print Inventory / Master List, Post Balance, Post Beg. Inventory, and Update Pricelist (auto-display items on open); plain-English hints added in Transaction, Monitoring, Report, and Utility menus
- Payment ▸ Customer and Supplier have the modern look: list on the left, invoices and payment details top to bottom on the right, Cash selected by default, and menu hints showing how Payment differs from Utang (Charge)
- Delete many selected invoices or deliveries at once, after a red warning; while some are selected, the right side only lists them
- Changing the date of many invoices or deliveries asks "Are you sure?" first
- Activity Log: click a line to see what it was before and after, and the items of a saved or deleted invoice
- Sales Agent fills in by itself with who is logged on; its list shows only current staff
- Stock Movement shows the Sales Agent of each sale
- Wrong dates: select many saved invoices or deliveries (boxes, Shift+click, Shift+arrow) and change their date at once
- Guide: Lesson 6, Fixing a saved invoice (items, customer or CASH/CHARGE, Sales Agent, dates, deleting one or many)
- Activity Log: clicking "Invoice dates changed" or "Purchase dates changed" now lists each invoice's old and new date
- A delivery's new date now shows in Stock Movement too
- Activity Log is a new screen: find by staff, kind of work, words or days, with page numbers
- Activity Log now has everything staff add, change or delete (staff, passwords, levels, items, customers,
  suppliers, deliveries, expenses, transfers, returns, lists), with what it was and what it became
- Guide → Open in web: read the lessons in your web browser while you use the app
- Guide: step numbers match the red numbers on the pictures again
- Guide: Lesson 5, Selling: paid now, utang, discounts, and who still owes
- Customer Sales Entry shows the whole price on each line of the invoice
- Selling on terms: set the 30 or 60 day price right in the Qty box, or pick Other terms and type the days or
  the due date; the invoice turns to CHARGE with its TERMS filled in
- Customer Sales Entry: "Disc" now says Discount, and the invoice discount is a clear button under TOTAL DUE
- A price typed under Other terms is remembered for that item: pick it on the next sale, change it or remove it
- New: Transaction → Utang (Charge) lists who still owes, and one button marks an invoice paid; Home shows
  the utang that is late or due this week
- A customer's payment can be saved without an OR Number from Utang (Charge)
- Edit/Delete Sales and Edit/Delete Purchase: no need to remember the invoice number. Past ones are listed,
  newest first, and Find takes a number, a customer or supplier, or an item
- Edit/Delete Sales and Edit/Delete Purchase are simpler: click an item to fix it, and see whether it is
  paid and what is still owed
- Purchase Entry shows the last Inv Ref No saved, under the box
- Stock Movement shows who changed the stock ("Stock counted by Ana"), in the table and the graph; the
  graph also names the customer or supplier, and pointing at a step shows its details
- Stock on Hand NaN counts as 0 when stock comes in: receive 2 and it shows 2
- Stock Movement has a Price history button for the item you are looking at
- Purchase Entry starts with CASH; CASH (paid now) and CHARGE (pay later) now say what they mean
- Purchase Entry is simpler: find the item on the left, the delivery on the right, with Save and the
  totals always in view; click a line to change or remove it
- Long lists have page numbers: go straight to a page, or to the last one
- Purchase Entry: when adding an item, keep its selling price or type a new one, see what you earn on
  each and how much the supplier's price changed, and open its Price history
- An item can't be saved without its Category, Stock Code, Description, Um, Cash Price and Unit Price;
  the empty boxes turn red and say what to type
- Product Entry: a hidden item that was never used can be deleted forever (the admin only)
- Price by board foot now shows for every lumber category (GOOD LUMBER, COCO LUMBER), not only "Lumber"
- A new item always starts with "Price includes VAT (12%)" ticked
- Edit/Delete Sales, Purchase, Payment, Adjustment, Stock Transfer and Returns: click a row and type,
  no Edit button first; Payment Adjustment and Invoice Control no longer need Start
- What can be typed in looks like a box, what is only shown is plain text, and what is off is gray
- Expense Entry has the new look: type right away, and a new kind of expense is added right there
  with "+ Add new expense…"
- New supplier, customer or item? Add it from the screen you are on (Purchase Entry, Customer Sales
  Entry, Stock Transfer, Payment Adjustment, Post Balance), without going to Setup
- Setup Location: rename or delete a Category, and rename a Stante Location; the items in it move
  to the new name by themselves
- Setup Location, Bank Name and Expense Description are simpler: point at a row and click its pencil
  to change it, or press Add New at the top; both open a small window, so the list stays still
- Payment: a bank that isn't in the list can be added right there with "+ Add new bank…", for
  customers' checks and for our own; the Setup menu says which Bank Name list is which
- Product Entry is simpler: find an item on the left, click it, and its prices, stock and buttons are
  right beside it; filter the list by category
- Boxes that can't be used are now gray: paying by Cash grays out Bank, Check Number and Check Date
- Bank Name (Supplier and Customer), Setup Location and Expense Description have the new, modern look:
  type right away, click a row to change it, buttons always in view
- Supplier and Customer: Cust. no. is now called Code, and you can type or change it (left empty,
  a new one gets the next number; the sparkle button fills it in)
- Supplier and Customer have the new, modern look: type in the boxes right away, click a row to
  change it, and the list and buttons fit in the window
- Guide: Lesson 3, Setup before the first sale (items, prices, stock, customers, shelves, banks, invoice pads)
- New Item and Add stock: the hints name the right prices and the right screen
- Guide: Lesson 2, Staff and log on (add a staff, levels, a forgotten password, someone leaving)
- Employee has a new, modern look: the boxes on the left, the staff list on the right, the same
  buttons always in view
- Employee: type in the boxes right away, click a staff to change them, and every button says
  what to do when it can't be used yet
- Guide: step-by-step lessons with a "You should see" check and Mark as done; Lesson 1 is
  Getting around
- Connected Devices: steps for connecting a tablet or phone, and the list of every device that has
  logged on, with who used it and when
- Sales agents: pick the SALES AGENT in Edit/Delete Cust. Sales Entry; Monitoring → View
  Customer Sales-Agent shows sales by agent or by encoder
- Tablets: a tablet on the shop Wi-Fi can ring up sales on the store PC (stock goes down at
  once); Utility → Connected Devices turns it on and shows who is connected
- Customer Sales Entry: a cashier's override or discount needs an encoder or the admin to approve it
- Activity Log: sales, deletes, payments, returns, price and stock changes now show who did them
- Customer Sales Entry: Encode by is filled in with whoever is logged on
- Log on: each staff has a username, password and level (Admin, Encoder, Cashier) and sees
  their own menus; Setup → Employee manages staff; Utility → Activity Log for the admin
- Home: the Check Issue panel lists checks to suppliers due in the next 30 days (or all)
- Utility: Exit (F12) closes the program after asking
- Utility: View Deleted Items (deleted sale lines and hidden items) and View Deleted
  Item-individual (Stock Movement of a hidden item)
- Utility: Update Pricelist, to change the prices of many items at once (each change kept in
  Price history)
- Utility: Post Beg. Inventory, to post counted stock by location, all at once
- Utility: Post Customer Balance and Post Supplier Balance, to enter what each one owed before
  the app
- Report: Statement of Account - Customer: pick the unpaid invoices, see what to pay, print the
  statement for the customer to sign
- Report: Print Inventory by Location and Print Inv. Master List, on short or long bond
- Report: Print Daily Expense (Expense Header) with Cash Return, Edit, Delete and their printed
  Summary of Daily Expense; Collected Cheque by Date Issue, Check Date or Due Date, with Print
- Monitoring: View Supplier Purchase Entry, Sales Per Item, Stock Delivery / Transfer, Paid and
  Unpaid (customers and suppliers), History of Customer / Supplier Purchases, Sales Return,
  Purchase Return, Expense by Description and Supplier's DueDate, with totals and CSV
- Monitoring → AR Ledger - Customer and - Supplier: every charge, payment, adjustment and return
  of one customer or supplier, with the balance after each line
- Transaction → Expense Entry is now the Voucher, like the old program: Ref. no., Expense for,
  Received by, Amount, Cash or Check, and Particulars
- Transaction → Purchase Return and Edit Delete Purchase Return: items sent back to a supplier
  leave stock and come off what the store owes
- Transaction → Sales Return and Edit Delete Sales Return: items a customer brings back go into
  stock and come off the invoice's balance
- Transaction → Stock Transfer - Delivery Item In / Item Out and Edit /Delete Stock Transfer:
  move items into or out of stock with a reason, then fix or delete a transfer
- Transaction → Payment Adjustment ▸ Customer / Supplier: add to (interest) or take off what a
  customer or supplier owes, and edit or delete those adjustments
- Transaction → Edit/Delete Payment ▸ Customer / Supplier: search payments, fix an amount, date,
  check or OR Number, or delete one so the invoice is unpaid again
- Transaction → Payment ▸ Customer / Supplier: record payments on unpaid CHARGE invoices and
  deliveries (cash or check, PDC); Customer's Entry now shows each balance and PDC
- Menus: Payment, Edit/Delete Payment and Payment Adjustment are submenus (▸) like before

- Transaction → Edit/Delete Purchase: fix or delete a saved delivery; stock follows

- Transaction → Purchase Entry is now their Product Delivery Entry: pick items, type the
  cost, selling price and freight; saving adds the stock and updates the prices

- Transaction → Edit/Delete Cust. Sales Entry: change or delete a saved invoice's items,
  or the whole invoice; stock always follows

- Product Entry now looks like the old Stock Maintenance: the item's boxes on top, the
  black list below, and Add New, Edit, Delete, Exit

- Setup → Invoice Control: record paper invoice booklets; Customer Sales Entry names the
  booklet of the INV REF NO and warns when it is in none

- Setup menu: Bank Name - Supplier, Bank Name - Customer, Setup Location and Expense
  Description, like the old screens

- Setup → Supplier and Setup → Customer: Supplier's Entry and Customer's Entry, like the old
  screens, with Credit Limit for customers

- Settings → Stock on Hand check: for items whose old stock didn't match their history, keep
  the old number or use the history's

- Settings → Send data to developer: saves all data, opens the folder with the file and a ready
  email to the developer

- Import from old system also brings in their suppliers (dbo.s1.txt), and customers keep their
  Cust. no, Contact no and Credit Limit

- Stock on Hand nobody knows yet shows NaN (not counted yet) with a reminder to count it; Home
  says how many; typing a count in Product Entry → Edit makes it known

- Customer Sales Entry: Mode of Payment (Cash, GCash, MariBank, Bank transfer, Cheque) with its
  Ref No.; View Customer Sales Entry and its CSV show both

- Stock Movement shows the store's whole history from the old system: sales, deliveries, stock
  transfers, returns and stock counts
- Purchase Entry and the expense screens list the old system's deliveries and expenses
- Low stock counts only items with a warn level (0 = no warning) and shows the real number
- Price history opens faster for items sold for years

- View Customer Sales Entry: Monthly and Yearly open right away; the newest lines show first and
  more load as you scroll

- Newest first everywhere: View Customer Sales Entry, Stock Movement print and CSV, and the
  sales, items and expenses CSV downloads

- Stock Movement: newest line on top, and a Graph of the stock over time

- View Customer Sales Entry: picking a Trandate shows it right away (no Display button needed);
  Daily / Monthly / Yearly grey out until clicked again; Display by Description turns on and off

- Stock Movement: Show All, This year, This month, This week, Today or Custom dates, and the
  Stock on Hand of every item in the list and beside the item's name

- Customer Sales Entry: change an item's Unit, Retail or Credit Price from the list with the pencil
  (asks before saving)

- Customer Sales Entry: a new Unit Price (cost) can be set with a New Retail Price

- Price history graph: Retail and Unit Price together with the profit per piece between them

- Customer Sales Entry: a Disc box in the Qty box (pesos or percent)

- Price history graph: each price is its own step with the price written on it, so every change is
  easy to see, and the scale fits the prices

- Customer Sales Entry: with an earlier Date, the prices shown and charged are the item's prices on
  that day (from Price history), and the note under the Date says so

- Customer Sales Entry: a changed price can be the item's New Retail Price: saving the invoice also
  changes it in Product Entry and the price history; old sales keep their price

- Customer Sales Entry: Price history button in the Qty box shows the item's price changes and graph

- Customer Sales Entry: Encode by is greyed for now; it will fill itself with whoever is logged on
  once log on is added

- Customer Sales Entry: type the Qty, price (Uprc) or discount (Disc) right in Customer Query Details;
  a new price still asks why, and selling below cost still asks first

- Customer Sales Entry: Override in the Qty box: type another price and Override is picked for you

- Quantities show as 2 or 0.5 instead of 2.00, and amounts show with the peso sign (₱)

- Customer Sales Entry: click Disc under TOTAL DUE to give a discount on the whole invoice, in pesos
  or percent; the slip shows it and VAT is on the discounted total

- A discount on the whole invoice that would sell it below cost is refused unless you confirm it

- Reports: sales by category and best sellers now take off discounts on the whole sale, so the
  categories add up to Total sales

- View Customer Sales Entry: a discount on the whole sale now comes off each line's Cash or Credit and
  its profit, so Total Cash matches what was paid

- Reports: "Discounts given" now also counts discounts given on single lines in Customer Sales Entry

- Guide (top bar): step-by-step help with pictures for each task, right inside the app, works offline

- Customer Sales Entry: leaving through a menu, Home or Settings with items not saved now asks
  first, like CLOSE. Clicking Disc puts the cursor in Disc; a message goes away once you fix it

- Stock Movement: buttons no longer overlap the list, "-0.00" shows as 0.00, and an item opened
  from Customer Sales Entry is highlighted in the list. Product Entry: row buttons fit on two lines

- Settings: Export all data saves everything in one .zip in Downloads, to send to the developer when
  something looks wrong

- Customer Sales Entry: click a line's Uprc or the new Disc column to charge another price (with a
  reason) or give a discount in pesos or percent; selling below cost asks first

- Product Entry: Price history on each item shows every price change with a graph and the prices it
  was sold at; old sales always keep their price. Typing a description that looks like an existing
  item now asks "Same item?"

- Stock Movement (Monitoring menu): every sale, delivery and count of an item with its running
  balance, like the old screen; also opens from the blue link in Customer Sales Entry

- Settings button back in the top bar (store details, theme, import), next to About

- About shows the software developer: Lester Dann Lopez

- Import from old system: also brings in the old program's customers (dbo.c1.txt), ready in the CUSTOMER box

- Customer Sales Entry: TERMS lists the store's own terms (DATED_CHK, 7_DAYS … 150_DAYS)

- View Customer Sales Entry: Total Cost now matches the old screen to the centavo (Total Cash + Credit − Total Profit)

- Customer Sales Entry: type any customer name even on CASH (starts on "Cash / Walk-in"); new customers
  and their address are saved automatically for suggestions on future invoices
- View Customer Sales Entry: added Daily / Monthly / Yearly and previous / next date buttons beside Trandate
- View Customer Sales Entry now looks like the old screen: Trandate from / to, Display or Display by
  Description, one row per item with Unit Cost, S-Price, Cash, Credit, Net, Cm and Tcm, and Total Cash,
  Total Credit, Total Cost and Total Profit. Download sales CSV gives the same columns.
- Customer Sales Entry: encoding for an earlier day shows a warning, the SAVE question names the Date,
  and the Date stays for the next invoices

- Customer Sales Entry now looks and works like the old Customer Query & Billing Window: search, item
  grid, Qty box with Retail / Terms 30 Days / Terms 60 Days, Customer Query Details, TOTAL DUE, INV TYPE
  (CASH / CHARGE), INV REF NO (required, never used twice), TERMS, P. O. Number, CUSTOMER, ADDRESS,
  Encode by and the invoice date. The slip shows the invoice details.

- Products is now **Product Entry**, laid out like the old Stock Maintenance screen: Code, Description, Um, Stock on Hand, Unit Price, Cash Price, Credit, Price A, Price B and Stante
- Products: new **Stante Location** (the shelf) and the old system's other prices **Credit, Price A, Price B**; search finds items by Stante too
- New Item: pick the category first and the item code is filled in for you
- Import from old system: also brings in each item's Stante, Credit, Price A and Price B
- Fixed: the top bar no longer covers the top of a dialog
- The old program's menus are back: **Setup, Transaction, Monitoring, Report, Utility**, with every item in its usual place (items not ready yet say **Soon**). Alt + the underlined letter opens a menu
- New **Home** screen: today's sales, expenses and items to reorder, with buttons for the daily work
- A softer background with the Big A colors and a frosted top bar
- New **Import from old system** in Settings: bring in the products of the old back-office program (item codes, categories, units, Stock on Hand, cash price and cost), with a preview of everything that will be saved or changed first
- Products: new units from the old system: can, bottle, bag, pack, yd, load
- New **Transactions** tab: each sale with its slip, and expenses (bills, rent, wages, stock bought) with sales minus expenses for the day, month or year
- Expenses: a **Stock purchase** lets you search for the products bought, type the cost of one or the total cost of each line, and adds them to stock
- Reports: the list of sales moved to Transactions
- Fixed: the sales CSV's last column now has its title (**VAT applied**)
- Sell: category buttons with icons and colors, colored category icons on the item cards, and **Show more** for long lists
- Products: the list shows 50 products a page with Previous / Next
- Products: the **Stock** button is now **Add stock** (just adds what arrived); fix a wrong number in **Edit**
- Products: **Price includes VAT** checkbox: type the selling price with or without VAT; it is saved with VAT and shown back the way you typed it
- Products: Add product starts with empty boxes instead of a 0 to erase
- Settings: **Appearance** with Light, Dark or Same as computer
## 1.0.0

- First full version: Lumber POS 1.0. Same features as 0.1.17.

## 0.1.x

- Project created from rust-template
- Point of sale for lumber and hardware: sell, sales slip, products and stock, daily sales, store settings
- Big A logo, app icon and colors; cleaner, modern look with item cards on the Sell screen
- Removed the sample products button: every store starts empty and adds its own items
- Products: **Generate** button makes a free item code from the category (LUM-0001, PB-0001…)
- Products: pick the category from a list and add your own with **+ Add new category…**
- Clearer lumber and cost labels in the product form; board-foot pricing only shows for Lumber
- Reports tab (replaces Sales): daily, monthly and yearly totals with charts, best sellers, categories, every transaction with its slip, CSV downloads and Print / Save as PDF
- Sell: **VAT included** checkbox to ring up a sale without VAT; the next sale remembers the last choice
- Products: change the stock on hand in the Edit window
- Fixed: **Print** (sales slip and reports) now opens the print window instead of doing nothing
- Fixed: **Try again** inside a form no longer also submits the form
