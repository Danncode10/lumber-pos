# Finding your way around Lumber POS

How to get to every screen. Part 1 is for the people using the app at the store, part 2 for developers.
The menus use the old back-office program's words and order, so staff find things where they always were.

---

## Part 1: For the store

### The top bar

| What | What it does |
|---|---|
| **Big A logo** (top left) | Back to **Home** |
| **Setup · Transaction · Monitoring · Report · Utility** | The same five menus as the old program |
| **Guide** (top right) | Step-by-step help with pictures: what to click for each task. **Open in web** shows it in your web browser, beside the app. Works without internet |
| **Settings** (top right) | Store details on the slip (name, address, TIN), light or dark look, import from the old system. Same screen as **Utility → Maintenance** |
| **About** (top right) | App version, the software developer, and **Check for updates** |

The line under the top bar shows where you are, for example **Home › Transaction › Purchase Entry**.
Click **Home** in that line (or the logo) to go back.

### Opening a menu

- Click the menu name, or press **Alt** and the underlined letter: **Alt+S** Setup, **Alt+T** Transaction,
  **Alt+M** Monitoring, **Alt+R** Report, **Alt+U** Utility.
- With a menu open: **↑ ↓** move, **Enter** opens, **← →** go to the next menu, **Esc** closes.
- Moving the mouse over another menu name while one is open switches to it.
- Items that are greyed out with **Soon** are in the old program but not built here yet. They stay in their usual place.

### Home

The app opens on **Home**: today's sales, expenses, sales minus expenses, how many items are low on stock,
their **Check Issue** panel (checks given to suppliers with a Check Date in the next 30 days; **Display all Check
Issue** for all of them; blue total under the grid), **Daily work** buttons (Customer Sales Entry, Purchase Entry, Expense Entry, Product Entry,
View Customer Sales Entry, Sales Summary and Charts) and the list of items to reorder.

### Common tasks

| I want to… | Go to |
|---|---|
| Encode an invoice and print the sales slip | **Transaction → Customer Sales Entry**: type the INV REF NO, Enter, type part of the description, click the item (or ↑↓ and Enter), Qty, choose the price, Accept; pick the **MODE OF PAYMENT** (GCash, MariBank, Bank transfer, Cheque: type its **REF NO.**); SAVE |
| Add a new item | **Utility → New Item** (or Product Entry → **New Item**) |
| Change a price, the Stante or the description | **Setup → Product Entry** → find the item → **Edit** |
| See an item's old prices and what it was sold at | **Setup → Product Entry** → find the item → **Price history** |
| Rename a shelf (Stante) or a Category | **Setup → Setup Location** → point at it → the pencil → type the new name → **Save** (its items follow) |
| Find what is on a shelf | **Setup → Product Entry** → type the Stante (e.g. FRONT003) in the search box |
| Record a delivery from a supplier, with what we paid | **Transaction → Purchase Entry** (adds the stock too) |
| Just add stock that arrived | **Transaction → Stock Transfer - Delivery Item In** → **Add stock** on the item |
| Correct the stock after counting | **Utility → Post Beg. Inventory** → Stante Location → **Display** → click the item → type what you **Counted** → **Add** → **Post** (or **Product Entry** → **Edit** the item → Stock on Hand) |
| Count an item whose Stock on Hand is NaN (not counted yet) | Home → **Open Product Entry** (or **Setup → Product Entry**) → **Edit** the item → type the count in Stock on Hand → **Save** |
| Decide the items whose old Stock on Hand didn't match their history (after loading the old data) | **Utility → Maintenance** (Settings) → **Stock on Hand check** → **Keep theirs** or **Use history** on each |
| Record a bill, rent, wages… | **Transaction → Expense Entry** |
| See the day's sales, cost and profit (or any dates) | **Monitoring → View Customer Sales Entry** → Trandate from / to → **Display** (click a row to see its slip; **Download sales CSV** for Excel) |
| Give a customer another price or a discount on an item | **Transaction → Customer Sales Entry** → in the Qty box type the price in **Price** (Override is picked) and the reason; or after adding it, type in the line's **Uprc** or **Discount** in Customer Query Details (pesos, or a percent like 5%) → Enter; a new price asks for the reason |
| Change an item's Retail Price while encoding | **Transaction → Customer Sales Entry** → Qty box → type the new price in **Price** → choose **New Retail Price of this item** → Accept → SAVE (Product Entry and Price history change with the invoice) |
| Change an item's price from the list | **Transaction → Customer Sales Entry** → hover the Unit, Retail or Credit Price → click the pencil → type the new price → **Save price** (Cancel changes nothing) |
| See an item's old prices while encoding | **Transaction → Customer Sales Entry** → click the item → **Price history** (top right of the Qty box) → Close goes back to the Qty box |
| Change the Qty of a line already added | **Transaction → Customer Sales Entry** → click the line's **Qty** in Customer Query Details → type → Enter |
| Give a discount on the whole invoice | **Transaction → Customer Sales Entry** → add the items → click **Discount** under TOTAL DUE → type pesos or a percent (tick the box if it sells below cost) → **Accept**; TOTAL DUE shows the new amount |
| Encode yesterday's invoices | **Transaction → Customer Sales Entry** → change the **Date** first; it stays on that date for every invoice until you change it back, and the prices shown and charged are the ones on that day |
| See where an item's stock went (sales, deliveries, counts) | **Monitoring → Stock Movement** → type part of the description → click the item (or ↑↓ and Enter). From Customer Sales Entry: pick the item or a line, then the blue **Stock Movement** link (the invoice stays as it is) |
| See expenses | **Monitoring → View Expense by Description** |
| Sales totals, charts, best sellers | **Report → Sales Summary and Charts** |
| Store name, address and TIN on the slip, light or dark look | **Settings** (top right), or **Utility → Maintenance** |
| Bring in the products and customers from the old program | **Utility → Import from Old System** (choose `stock_mstr.txt`, `category.txt` and `dbo.c1.txt` together) |
| Send the store's data to the developer (something looks wrong) | **Settings** → **Send data to developer** → drag the .zip from the folder that opens into the email that opens → **Send** (the developer's email is typed once in **Store details**) |
| Update the app | **Utility → About and Updates** (or **About**, top right) |
| Learn how to do something, with pictures | **Guide** (top right) → pick a lesson on the left → do the steps → **Mark as done** (click a picture to see it bigger) |

### Every menu item

**Opens** names our screen. **Soon** = not built yet.

#### Setup

| Item | Opens |
|---|---|
| Employee | Admin only. **Username Entry**: Staff Information (Username, Password, Confirm Password, Staff Name, **Level**: Admin, Encoder or Cashier), **Staff nick name to retrieve** + **Retrieve**, New, Save, Edit, Update, Remove, Cancel, Close. New staff: type in the boxes, **Save**. To change someone: click them in the staff list, type over it, **Update** (Password left empty keeps it). Each level gets its own menus: Cashier their short menu, Encoder also edits, deletes and returns, Admin everything |
| Supplier | **Supplier's Entry**, like the old one: Code (their Cust. no.), Company, Address, Contact no. on top; the grid (Supplier, Code, Address, Contact No.) below with a **Find** box; Add New, Cancel, Save, Edit, Update, Delete, Exit. The boxes are always open: type a new one and Save, or click a row, change it and Update. Delete hides the supplier (old purchases keep it) |
| Customer | **Customer's Entry**, like the old one, plus **Credit Limit**; grid Customer, Code, Address, Avail. Balance, PDC (both shown as — until Payment is built), Credit Limit; same buttons. Delete hides the customer |
| Product Entry | **Product Entry** (their Stock Maintenance): **Find**, a Category filter and **Show hidden** over the list (Stock Code, Description, UM, Unit Price, Cash Price, Stante, Stock on Hand); click an item and it opens on the right: Cash Price, Stock on Hand, **Edit**, **Add stock**, **Price history**, **Delete**, then Unit Price, Credit, Price A, Price B, Um, Stante Location. A hidden item has **Bring back** and, for the admin, **Delete forever**. **Add New** and Exit are at the top right. Double-click a row to edit it |
| Bank Name - Supplier | **Bank Name Entry**: the store's own banks, the ones it writes checks from, with the **Starting Bank Account No.** = the number on the next check (Payment ▸ Supplier fills it in and moves it up). **Add New** at the top; point at a row and click its pencil to change it; both open a small window (Save, Cancel, Delete); Find; Exit |
| Bank Name - Customer | **Customer Bank Name Entry**: customers' banks with the **Starting Check Account No.**; works the same |
| Setup Location | **Setup Location** in three parts: **Stante Location** (the shelf list), **Category**, and **Unit Measurement** (the fixed Um list, view only). **Add New** at the top of each; point at a row and click its pencil to rename or delete it. Items move to the new name by themselves |
| Invoice Control | **Invoice Control**, like the old one: Control No., Start, End → **Go** lists the booklets of 50 (No of Booklet) → click one and **Remove** it if you don't want it → **Save**; Cancel, Exit. Ours also lists the saved booklets. Customer Sales Entry's save dialog then names the booklet of the INV REF NO |
| Update Description | Soon |
| Expense Description | **Expense Header**: the list of expense descriptions; **Add New**, the pencil on a row (a small window: Save, Cancel, **Remove**), Find, Exit |

#### Transaction

| Item | Opens |
|---|---|
| Customer Sales Entry | **Customer Query & Billing Window**, like the old one: Search Stock Description, the item grid, the Qty box with Select Price (Retail, Terms 30 Days, Terms 60 Days, Override: type the Price), Customer Query Details (Qty, Uprc and Discount typed in the grid), TOTAL DUE with **Discount** for the whole invoice under it, INV TYPE, INV REF NO, TERMS, P. O. Number, CUSTOMER, ADDRESS, Encode by (greyed: Soon, fills itself with log on in Phase 8); REFRESH, REMOVE DETAIL, SAVE, CLOSE |
| Edit/Delete Cust. Sales Entry | **Edit Delete Sales Entry**: click an invoice in the list (newest first); **Find** takes its Ref. Invoice Number (INV REF NO), the customer or an item. Click an item → type the Qty / S-Price → **Update**, or **Delete Item**. Date, Customer, Inv. Type and Terms have their own **Update**; **Delete All** deletes the invoice. Stock always follows (theirs doesn't). **SALES AGENT**: pick a name and it is saved for the whole invoice (8.4). **Remarks** (Paid / Unpaid) and **Balance** show what is still owed. Add Item isn't built yet Several with a wrong date: tick their boxes (Shift+click or Shift+↓ for a run) → **Change date**, or **Delete selected** |
| Purchase Entry | Their **Product Delivery Entry**, side by side. Left: **Find** (Enter opens the first match), **+ Add new item**, the stock list (Description, Code, Um, Cost Price, Retail Price, Stock on Hand, Location) and its page numbers. Click an item → Qty box (Qty, Price, Selling Price: **Same Retail Price** or **New price**, Freight, Total, **Price history** → **Accept**). Right: Date, Inv Type, Inv Ref No, Terms Day(s), P. O. Number, Due date, Supplier (a new one: **+ Add supplier**), Address; the lines (click one to change it or **Remove Detail**); **Total Due**, **Total FR**; **Save**, **Refresh**, **Close**. Save adds the stock and sets each item's Cost and Retail Price |
| Edit/Delete Purchase | **Edit Delete Purchase Entry**: click a delivery in the list (newest first); **Find** takes its Ref. Invoice Number, the supplier or an item. Click an item → type the Qty / U-Price / Freight → **Update**, or **Delete Item**; Date, Supplier, Inv. Type and Terms have their own **Update**; **Delete All** deletes the delivery; **Balance** is what is still owed. Stock follows; taking back what was already sold is refused. (Old Stock purchase expenses are still deleted from the Expenses list.) Several with a wrong date: tick their boxes (Shift+click or Shift+↓ for a run) → **Change date**, or **Delete selected** |
| Utang (Charge) | **Utang (Charge)**: every CHARGE invoice of every customer, newest first: Customer, Invoice, Date sold, Due ("5 days late"), Total, Paid, Still owes. **Find** takes the customer or invoice number; **Not paid** / **Late** / **Paid**. **Mark as paid** → the whole balance is typed already (type less for a part payment), Date, Cash or Check, OR Number if any. Home lists the ones late or due in the next 7 days under **Utang to collect** |
| Payment | A submenu (▸): click it (or → ) to show Customer and Supplier under it |
| Payment ▸ Customer | **Payment Entry - Customer**, like theirs: customers on the left (Customer, Code, Balance) with a Find box; click one → their unpaid CHARGE invoices on the right (Inv no., Date, Due in red when past, Inv. Total, Balance); tick them or **Select all** → **Add**; in the red **Customer - Payment Entry** band type Date of Payment, Mode of Payment (Cash / Check), Bank (not in the list: **+ Add new bank…**), Check Number, Check Date (later than the payment = PDC), **OR Number** (required), see the next Payment ID and **TOTAL AMOUNT**; type **TOTAL PAYMENT** → **Compute** (oldest invoice first) → **Save**. Cancel, Remove (a line), Exit |
| Payment ▸ Supplier | **Payment Entry - Supplier**: the same for suppliers' unpaid CHARGE deliveries; picking a Bank fills its next Check Number (Setup → Bank Name - Supplier), which moves on after Save; **+ Add new bank…** adds one of our banks (encoders and the admin); OR Number is optional |
| Edit/Delete Payment | A submenu (▸) with Customer and Supplier |
| Edit/Delete Payment ▸ Customer | **Edit / Delete Customer Payment**, like theirs: every invoice paid, newest first (Trandate, Inv. no, Customer, Amount, M O P, Bank Name, Check No., Check Date, Orno, Remarks: PDC); **Search** by customer, Inv. no, OR or check number; click one → its boxes below; change Trandate, Amount, Mode of Payment, Bank Name, Check number, Check Date, O.R. No. → **Update** (asks); **Delete** (asks) puts the amount back to unpaid; Cancel, Exit |
| Edit/Delete Payment ▸ Supplier | **Edit / Delete Supplier Payment**: the same for payments to suppliers |
| Payment Adjustment | A submenu (▸) with Customer and Supplier |
| Payment Adjustment ▸ Customer | A submenu (▸): Adjustment +, Adjustment -, Edit/Delete |
| Payment Adjustment ▸ Customer ▸ Adjustment + | **Adjust Payment + for Customers**: type the Company / Customer's Name and pick it from the list (its code shows; not there? **+ Add** beside it) → Date, Inv No. (once per customer), Description, **Interest Amount** → **Save** (asks). What the customer owes goes up by that amount |
| Payment Adjustment ▸ Customer ▸ Adjustment - | **Adjust Payment Less for Customers**: the same, with **Adjust Payment less Amount**: what the customer owes goes down |
| Payment Adjustment ▸ Customer ▸ Edit/Delete | **Edit / Delete Adjust Payment Less / Plus for Customer**: grid Trandate, Inv. no, Customer, Amount, Description, Adjust Type, with Search; click one → Date, Ref Inv No., Description, Adjust, Adjust Type (Less / Plus), Customer's Name: type over them → **Update** (asks), **Delete** (asks), Cancel, Exit |
| Payment Adjustment ▸ Supplier | A submenu (▸): Adjustment +, Adjustment -, Edit/Delete |
| Payment Adjustment ▸ Supplier ▸ Adjustment + | **Adjust Payment + for Suppliers**: type the Company / Supplier's Name and pick it from the list (its code shows; not there? **+ Add** beside it) → Date, Inv No. (once per supplier), Description, **Interest Amount** → **Save** (asks). What the supplier is owed goes up by that amount |
| Payment Adjustment ▸ Supplier ▸ Adjustment - | **Adjust Payment Less for Suppliers**: the same, with **Adjust Payment less Amount**: what the supplier is owed goes down |
| Payment Adjustment ▸ Supplier ▸ Edit/Delete | **Edit / Delete Adjust Payment Less / Plus for Supplier**: grid Trandate, Inv. no, Supplier, Amount, Description, Adjust Type, with Search; click one → Date, Ref Inv No., Description, Adjust, Adjust Type (Less / Plus), Supplier's Name: type over them → **Update** (asks), **Delete** (asks), Cancel, Exit |
| Stock Transfer - Delivery Item In | **Display / Deliveries Entry - For Retail**, like theirs: the item list on top (Description, Code, Um, Stock) with **Search Stock Description**; click an item (or Enter) → **Qty** → **Accept** puts it in the details; Date, INV TYPE DELIVER, Inv. Ref. No. (optional), REF. NO (given: DLR…), Supplier, Reason → **SAVE** (asks) adds the items to stock (Stock Movement shows STK-+). REFRESH, REMOVE DETAIL, CLOSE, and **Edit/Delete Stock Transfer** |
| Stock Transfer - Item Out | **Stock Transfer Qty-out**: the same with INV TYPE STK TRA and REF. NO STK…; SAVE takes the items out of stock (STK--), never more than a counted item has |
| Edit /Delete Stock Transfer | **Edit Delete Stock Transfer**: type the Ref no (STK… / DLR…) or Inv No → **Find**; click an item → type Qty In / Qty Out → **Update** (asks), **Delete Item**, **Delete All**; type over Date, Inv No, Reason, Supplier → **Update Header**. Stock follows (STK edited / STK deleted) |
| Sales Return | **Sales Return**, like theirs: type the **Inv. Ref. No.** of the sale (Enter) → its Customer and items show (Qty sold, Returned, Price); click an item → **Qty**, **Price** → **Accept**; Date, Reason; REF. NO given (SRT…); **TOTAL DUE**; **SAVE** (asks) puts the items back in stock (SRTRN) and takes the amount off the invoice's balance. REFRESH, REMOVE DETAIL, CLOSE, and a link to Edit Delete Sales Return |
| Edit Delete Sales Return | **Edit Delete Sales Return**: type the REF. NO (SRT…) or the sale's Inv. Ref. No. in **Ref. Invoice Number** → **Find**; click an item → type Qty, U-Price → **Update**; **Delete Item**; **Delete All**; type over Date, Reason → **Update Header**. Stock and the balance follow |
| Purchase Return | **Purchase Return**, like theirs: type the delivery's **Inv. Ref. No.** (Enter) → its Supplier and items (Qty delivered, Returned, Price = its cost); click an item → **Qty**, **Price** → **Accept**; Date, Reason; REF. NO given (PRT…); **TOTAL DUE**; **SAVE** (asks) takes the items out of stock (PRTRN) and lowers what the store owes on that delivery. REFRESH, REMOVE DETAIL, CLOSE, and a link to Edit Delete Purchase Return |
| Edit Delete Purchase Return | **Edit Delete Purchase Return**: type the REF. NO (PRT…) or the delivery's Inv. Ref. No. in **Ref. Invoice Number** → **Find**; click an item → type Qty, U-Price → **Update**; **Delete Item**; **Delete All**; type over Date, Reason → **Update Header**. Stock and what is owed follow |
| Expense Entry | **Voucher**, like theirs: Transaction Date, **Ref. no.** (never used twice), **Expense for** (not in the list? **+ Add new expense…** is its last choice), **Received by**, **Amount**, **M O P** (Cash / Check: Check no., Check Date, Bank), **Particulars** (up to 254 characters) → **Save** ("Save this Voucher?") → "Successfully Save". **Cancel** clears, **Exit** closes. It shows in the Expense lists and Print Daily Expense |

#### Monitoring

| Item | Opens |
|---|---|
| Stock Movement | **Stock Movement**, like the old one: search box and the item list (Description, Code, plus Stock on Hand) on the left, **Display Ledger** and the item's name on top, its movement on the right, newest on top (Date, Inv. No., Customer / Supplier, Price, Qty-in, Qty-out, Avail Bal., Agent, Sec no., Encoder), first line **Beg. Bal**; PRINT STOCK MOVEMENT, Exit; plus **Price history** of the item, who counted the stock, **Show** (All, This year, This month, This week, Today, Custom with From / To), Stock on Hand beside the item's name, a Type column, **Table / Graph** (Avail Bal. over time) and Download CSV. Also opens from the blue **Stock Movement** link in Customer Sales Entry |
| AR Ledger - Customer | **Customer AR Ledger**, like theirs: find box and the customer list (Customer, Code) on the left; click one → **Display Ledger** (or double-click / Enter) → its ledger on the right: Date, Inv. No., Description (Beg. Bal, CHARGE, Payment, Adjustment +/-, Sales Return), Debit, Credit, **Avail Bal.** after each line, and a payment's M O P, Bank, Check No., Check Date, OR No.; newest first, more while scrolling. **CREDIT LIMIT** and **Total PDC** at the bottom; **Exit** |
| AR Ledger - Supplier | **Supplier AR Ledger**: the same for a supplier: CHARGE deliveries, payments to them, adjustments and Purchase Returns, with Total PDC |
| View Customer Sales Entry | **View Customer Sales Entry**, like the old one: Trandate from / to (shows as soon as a date is picked; Daily / Monthly / Yearly then grey out), Display by Description (on / off sort), plus Daily / Monthly / Yearly with ‹ › and Today; one row per item, newest first (Trandate, Inv. no, Customer, Description, Qty, Unit Cost, S-Price, Cash, Credit, Net, Freight, Cm, Tcm); Total Cash, Total Credit, Total Cost, Total Profit; PRINT-Summary, Exit; plus Download sales CSV |
| View Sales Per Item | **View Sales Per Item**: **Select Description** (an item, or All) → every sale line of it: Trandate, Inv. no, Customer, Description, Qty, Unit Cost, S-Price, Cash, Credit, Profit; Total Cash / Credit / Profit / Qty. Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit**. Click a line for its slip |
| View Supplier Purchase Entry | **View Supplier Delivery Entry**: every delivery line (Purchase Entry): Trandate, Inv. no, Description, Um, Qty, Unit Cost, Amount, INV TYPE, Terms, Supplier, Due Date; Total Cash / Total Credit. **Display**, **Display by Description**. Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit** |
| View Stock Delivery / Stock Transfer | **View Stock Delivery / Transfer Entry**: every Stock Transfer line: Trandate, Ref No (DLR… / STK…), Description, Um, Qty Out, Qty In, INV TYPE, Inv. Ref, Supplier / Reason; Total Qty Out / In. **Display**, **Display by Description**, **Display by Refno**. Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit** |
| View Paid and Unpaid | **View Paid unpaid Invoice**: tabs **UNPAID** / **PAID** of CHARGE invoices: Trandate, Invref, Company, Cramnt, Paid, Balance, Datedue, Terms; Total Cramnt / Balance. **by Date**, **by Invref**. Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit**. Click a line for its slip |
| View History Customer Purchases | **History of Customer Sales Summary**: **SELECT CUSTOMER** (or All), tabs **Display Purchase Entry** (one line per invoice) / **Display Purchase item Entry** (one line per item). Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit**. Click a line for its slip |
| View Paid and Unpaid - Supplier | **View Paid unpaid Invoice Supplier**: tabs **UNPAID** / **PAID** of CHARGE deliveries, same columns as the customer one. Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit** |
| View History Supplier Purchases | **History of Suppliers Purchases Summary**: **SELECT SUPPLIER** (or All), tabs **Display Purchase Entry** / **Display Purchase item Entry**. Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit** |
| View Sales Return | **View Sales Return**: every returned item: Trandate, REF. NO, Inv. Ref. No., Description, Um, Qty, Price, Amount, Customer, Reason; Total. Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit**. Click a line for the sale's slip |
| View Purchase Return | **View Purchase Return**: the same for items sent back to suppliers. Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit** |
| View Customer Sales-Agent | View Customer Sales Entry by **SALES AGENT** or **ENCODER** (each with its own **Display**), with the same grid and totals (8.4). The agent is who was logged on when the sale was saved; correct it in Edit/Delete Cust. Sales Entry → **SALES AGENT** |
| View Expense by Description | **View Expense Description**: **Select Description** (from Setup ▸ Expense Description, or All) → every voucher: Date, Ref. no., Expense for, Particulars, Received by, M O P, Check no., Amount; Total. Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit** |
| View Supplier's DueDate | **View Supplier Due Date**: tab **Due Date** (CHARGE deliveries not paid yet, due between the dates, soonest first: Due Date, Trandate, Inv. no, Supplier, Amount, Paid, Balance) and tab **Date Issue** (checks written to suppliers by Check Date: Check Date, Date Issue, Supplier, Inv. no, Amount, Check No., Bank, OR No.). Trandate From / To, the Display buttons, the grid newest first (more while scrolling), the blue totals of the whole range, **PRINT-Summary**, **Download CSV**, **Exit** |

#### Report

| Item | Opens |
|---|---|
| Collected Cheque | **Collected Cheque**: tabs **Date Issue** / **Check Date** / **Due Date** (which date the From / To dates look at) → every check customers paid with: Date, Customer, Inv no, Check Amount, Check No, Check Date, Bank Name, O.R. no, Due Date; Total Check Amount. **Display**, **Display by Customer**, **Display by Check No**, **Name of Customer** (one customer, or All). **Print** (the whole list), **Download CSV**, **Exit**. Click a line for the sale's slip |
| Statement of Account | **Statement of Account - Customer**: the customer list (Customer \| Code, find box) on the left; click a name → **Company**, **From** (their oldest unpaid invoice) / **to** (today), tab **Customers Unpaid Inv** (Date, Inv no, Amount, Balance, Due Date) and tab **Customer - Invoice Payment History** (the picked invoice's payments: Date, Inv no, Payment Amount, Balance, Mode of Payment, Payment ID, Bank, Check NO., Check Date, Orno). **Select all** puts the unpaid invoices dated From–to on the statement; click one and **Add** (double-click / Enter) adds it. The statement: Date, Inv. No., Amount, Payment, Balance, Due Date, Avail Bal.; **PLEASE PAY THE AMOUNT OF**. **Cancel** empties it, **Remove** takes the picked line off, **Compute** works it out again, **Print** asks first, then prints their Statement of Account (Tran Date, Ref. Inv. No., Ref. Amount, Balance, PLEASE PAY…, the notes and "Received Unpaid Original Copies by"). **Exit** |
| Print Inventory by Location | **Print Inventory by location**: **Stante Location** (or All locations), **Display**, **Reset**, the date → the items: Code, Description, Um, Qty (by description, more while scrolling). **Select all** (every item shown) or click one and **Add** (double-click / Enter also adds) → the list to print below; **Remove** takes the picked line out, **Cancel** empties it. **Print Short** / **Print Long** (short or long bond) ask "Print this Stante?", then print Stante, Date, Code, Description, Um, Qty. **Exit** |
| Print Inv. Master List | **Print Inventory Master list**: the same screen with **Price** and **Total** (Qty × Price) columns and the grand **Total**; the print has them too |
| Print Daily Expense | **Expense Header**: Date From / to (today), **Display**, **Display by Description**, **Display by Ref. no.**, **Select Description** → every expense: Date, Ref. no., Description Expense, Cash Out, Cash Return, Actual Exp, Name of Employee, Particulars; **Total Expense** (Actual Exp). Click a line, then **Edit** (Expense Details: type the **Cash Return**, **Update**) or **Delete** (asks first). **Print** = their Summary of Daily Expense (Ref. No., Actual Exp., Expense Heading, Particular, Received by, Totals, Prepared by). **Download CSV**, **Exit** |
| Sales Summary and Charts | **Reports**: daily, monthly, yearly totals, charts, Print / Save as PDF |

#### Utility

| Item | Opens |
|---|---|
| New Item | **Product Entry**, with the **New Item** form open |
| Post Customer Balance | **Post Customer Beginning Balance**: **Date** (today), the customers (Customer \| Code \| Cust. Balance, find box, 100 a page). Click a name, type its **Balance** (below zero = paid ahead), **Add** (Enter) → the list to post; **Remove** / **Cancel** take lines off; **Post Beg. Balance** asks, then posts every line at once (a balance posted before is replaced). **Exit** asks first when lines aren't posted |
| Post Supplier Balance | **Post Supplier Beginning Balance**: the same for suppliers (Supplier \| Code \| Supplier Balance) |
| Forward Balance - Customer | Soon |
| Forward Balance - Supplier | Soon |
| Post Beg. Inventory | **Post inventory by location**: **Stante Location** (or All locations), **Display**, **Reset**, the date → the items (Code, Description, Um, Qty = Stock on Hand now, more while scrolling). Click one, type what was **Counted**, **Add** (Enter) → the list to post; **Remove** / **Cancel** take lines off; **Post** asks "Post Beg. Inventory?", then sets every item's Stock on Hand at once (logged as counts). **Exit** asks first when lines aren't posted |
| Update Pricelist | **Setup Price List**: **Description** (code or description) and **Stante** (or All locations), **Display**, **Reset**, the date → the items: Code, Description, Um, Stante, Base Price, Retail Price, 30 Days, 60 Days, W S Price (more while scrolling). Click one, type its new prices (VAT included), **Add** (Enter) → the list to post (changed prices in bold); **Remove** / **Cancel** take lines off; **POST** asks, then changes every item at once and writes each change to its Price history. **Exit** asks first when lines aren't posted |
| Maintenance | **Settings**: store details, appearance, import |
| View Deleted Items | **View Delete item**: tab **View Deleted Sales Entry** (sale lines deleted in Edit Delete Sales Entry, by the date deleted: Date Deleted, Inv. no, Customer, Description, Qty, Price, Amount; Total Qty, Total Amount; Trandate From / To) and tab **View Deleted Items** (items hidden from the lists: Code, Description, Um, Stante, Unit Price, Price, Qty; no dates; to bring one back: Product Entry → **Show hidden**). **Display**, **Display by Description**, **Display by Inv. no / Code**, **PRINT** (the tab's list), **Download CSV**, **Exit** |
| View Deleted Item-individual | **Stock Movement-Deleted Items**: the Stock Movement screen, but its list has only the hidden (deleted) items; click one for its whole ledger |
| Activity Log | Admin only (added, 8.1): who did what and when, the latest first. Find words, or pick the Staff, the Kind of work or the days; page numbers; **Print**, **Download CSV**. Every add, change and delete is in it, with old → new. Click a line for everything before and after |
| Connected Devices | Admin only (added, 8.2): **Let tablets connect** / **Turn tablets off**, **Port**, the address to open on a tablet, and the devices: Device, Address, Staff, Connected, Last seen, Status (Online / Away), **Disconnect**. Steps for connecting a tablet or phone are on top; **Devices that have logged on** below lists every device used before (Device, Address, Staff, Log ons, First, Last). The top bar shows **Tablets: N** while tablets are on |
| Import from Old System | **Settings**, scrolled to **Import from old system** |
| About and Updates | The **About** window |
| Exit | **Exit (F12)**: asks "Exit the program?" (with a warning when Customer Sales Entry has items not saved), then closes the program. **F12** anywhere does the same |

---

## Part 2: For developers

### Where navigation lives

| File | What it holds |
|---|---|
| `src/features/shell/menus.ts` | **The only list of menus and items** (old program's order and words). Each item has `go` (what it opens) or `soon: true` |
| `src/features/shell/MenuBar.tsx` | The menu bar: click, hover, Alt+letter, arrow keys, Esc |
| `src/App.tsx` | Turns an item's `go` into a screen (`View`), the breadcrumb, and Home |
| `src/features/home/HomeScreen.tsx` | Home; its **Daily work** buttons (`QUICK`) point at menu item ids |
| `src/features/<screen>/` | The screens: `billing` (Customer Sales Entry), `salesview` (View Customer Sales Entry), `stock` (Stock Movement), `products` (Product Entry), `transactions`, `reports`, `settings`, `guide` (Guide: renders `docs/guide/*.md` and its pictures, built into the app); `sell` (the card screen) is parked, no menu opens it |

A menu item can open a screen in a set state through `go`:
`{ screen: "products", startNew: true }` opens the New Item form;
`{ screen: "transactions", start: { view: "expenses", add: "purchase" } }` opens a stock purchase.
Choosing the same item again reopens its screen fresh.

### Adding or changing a screen

1. Build the feature as usual (`domain` → `db` → `commands` → `api.ts` → `src/features/<x>/`, see `CLAUDE.md`).
2. In `menus.ts`, replace the item's `soon("id", "Label")` with `{ id, label, go: … }`. Keep the old program's
   label and position; add a short `hint` only when our screen differs from the old one.
3. A new kind of screen: add it to `Go` in `menus.ts` and render it in `App.tsx`.
4. Update this file in the same commit: the item's row in **Every menu item**, and **Common tasks** if it is
   something staff do often. `MenuBar.test.tsx` fails when a menu item is missing here.
5. Use the old system's words (`docs/OLD-SYSTEM.md`), not new ones.
