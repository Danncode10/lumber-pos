# Lesson 10: Monitoring

Everything under **Monitoring** is read-only — you can click, filter, and check any number without changing a sale, stock count, or balance. All 6 screens sit under one short menu:

- **"Where did my cement go?"** → **Monitoring → Stock Movement** (every delivery, sale, count, return, and transfer of one item, with who did it and a graph).
- **"Who still owes me?"** → **Monitoring → Paid & Unpaid** (every unpaid customer invoice, plus supplier bills coming due) or **Monitoring → AR Ledger** (one customer's or supplier's full running balance).

Everyone can check **Stock Movement**, **AR Ledger**, **Customer Sales**, and **Supplier Purchases**. **Paid & Unpaid** and **Returns & Transfers** are for **an encoder or the admin**.

## 1. Where did an item's stock go? (Stock Movement)

**Where:** **Monitoring → Stock Movement**

Suppose you want to trace **SAMPLE CEMENT 40KG** — every bag that arrived, sold, returned, or got counted.

1. Click **Monitoring**, then **Stock Movement**.
2. Type part of the name or code (`CEMENT`) in the search box on the left, then click **SAMPLE CEMENT 40KG**. Its full history loads right away on the right, newest line on top (with **Beg. Bal** at the bottom).
3. Read **Qty-in**, **Qty-out**, and **Avail Bal.** (running stock after each move), plus **Type** (`Dlvry`, `SALES`, `Count`, `STK-+`, `STK--`, `SRTRN`, `PRTRN`), **Agent**, and **Encoder**.
4. Use **Show** to narrow to *Today*, *This week*, *This month*, *This year*, or *Custom* dates. Switch **Table | Graph** to see stock go up and down over time, or press **Price history** to check old prices.
5. Press **PRINT STOCK MOVEMENT** to print or **Download CSV** for Excel.

![Tracing SAMPLE CEMENT 40KG in Stock Movement](img/l10-stock-movement.png)

**You should see:** **SAMPLE CEMENT 40KG** with its current **Stock on Hand** next to the title, **Stock counted by …** showing who counted it, and every delivery and sale leading to the current **Avail Bal.**

- **Need to check stock mid-sale?** Click the blue **Stock Movement** link inside **Customer Sales Entry** — your open invoice stays untouched.

## 2. One customer's or supplier's full balance (AR Ledger)

**Where:** **Monitoring → AR Ledger**

Use this when one customer asks *"How did my balance reach ₱12,345.00?"* — or when you want to check every bill and payment with one supplier.

1. Open **Monitoring → AR Ledger**.
2. Choose **Customer** or **Supplier** at the top of the left list. Each name shows its current **Balance** right beside it.
3. Click **SAMPLE BUILDERS** (or type part of their name in **Find**). Their running ledger loads immediately on the right, newest first.
4. Read each line: **Debit** = owes more (CHARGE invoice or `+` adjustment), **Credit** = owes less (payment, return, or `−` adjustment), and **Avail Bal.** = balance left after that line.
5. Check **CREDIT LIMIT** and **Total PDC** (post-dated checks not yet due) at the bottom right.

![Viewing SAMPLE BUILDERS's running balance in AR Ledger](img/l10-ar-ledger.png)

**You should see:** every CHARGE invoice, payment (with M O P, Bank, Check No., OR No.), and return for **SAMPLE BUILDERS**, ending on their exact current balance.

## 3. Checking sales and Shop Insights (Customer Sales)

**Where:** **Monitoring → Customer Sales**

One screen holds every way to look at customer sales:

1. Open **Monitoring → Customer Sales**. It starts on **All Sales** with four summary totals up top (**Total Cash**, **Total Credit**, **Total Cost**, **Total Profit**).
2. Switch **Daily / Monthly / Yearly** (or pick custom **Trandate** dates). To filter by staff, pick a name in **Agent** or **Encoder** — the table and totals update immediately.
3. Hover **Unit Cost**, **S-Price**, **Net**, **Cm**, or **Tcm** in the table header if you need a quick reminder of what each column means. Click any row to open its sales slip.

![Viewing daily sales with Agent and Encoder filters in Customer Sales](img/l10-customer-sales.png)

4. Switch to **By Item** to filter one product with **Select Description**, or switch to **By Customer** (**By Invoice | By Item**) to see everything one customer bought.
5. Switch to **Insights** (and pick **Monthly** or **Yearly**) to see the shop at a glance: **Most Profitable Items**, **Fastest-Moving Items** (with *Low*, *Out*, or *NaN* stock badges), **Most Frequently Restocked**, **Top Customers**, and **Low-Margin Pricing Watch**. Click any item bar to zoom into just that item, then press **← Back to all items** or **View sales in Table**.

![Shop Insights in Customer Sales showing profit, fast movers, and top customers](img/l10-sales-insights.png)

**You should see:** visual bar cards ranked highest to lowest, matching the exact period you picked. Press **PRINT-Summary** or **Download CSV** from the table tabs whenever you need a printout or spreadsheet.

## 4. Checking supplier deliveries and Purchase Insights (Supplier Purchases)

**Where:** **Monitoring → Supplier Purchases**

Use this to review stock deliveries bought from suppliers and spot price increases before they eat into your margin.

1. Open **Monitoring → Supplier Purchases**. Switch **By Item** (every item line) or **By Delivery** (one line per delivery receipt), and filter by **Daily / Monthly / Yearly**, dates, or **SELECT SUPPLIER**.
2. Switch to **Insights** to see **Total Purchased** (Cash vs Charge split), **Total Freight** (and % of spend), **Top Suppliers by Spend**, **Biggest Spend by Item**, **Most Frequently Restocked**, **Highest Freight Costs**, and **Supplier Price Hike Watch** (items whose supplier unit cost jumped 5% or more).
3. Click any supplier bar to focus on just that supplier, or press **← Back to all suppliers**.

![Purchase Insights in Supplier Purchases showing top suppliers and price hikes](img/l10-purchase-insights.png)

**You should see:** where your purchasing budget is going, which deliveries carry the highest freight, and any item whose cost went up so you can update its selling price.

## 5. Who still owes — and supplier bills due (Paid & Unpaid)

**Where:** **Monitoring → Paid & Unpaid**

**An encoder or the admin uses this.**

Every unpaid and paid CHARGE bill — both customers and suppliers — lives in one place:

1. Open **Monitoring → Paid & Unpaid**. It starts on **Customer Unpaid**, showing every customer CHARGE invoice that still has a balance, with **Total Cramnt** and **Total Balance** at the top.
2. Click any customer row to view its sales slip, or switch to **Customer Paid** to see invoices already settled.
3. Switch to **Supplier Unpaid** or **Supplier Paid** to check deliveries the shop still owes (or already paid) to suppliers.
4. Switch to **Bills Due** to see upcoming and overdue unpaid supplier deliveries sorted soonest due first (the **To** date automatically jumps 30 days ahead so you see what's coming up). Switch to **Checks Issued** to see checks written to suppliers by Check Date.

![Checking Customer Unpaid, Supplier Unpaid, and Bills Due in Paid & Unpaid](img/l10-paid-unpaid.png)

**You should see:** each invoice's **Cramnt**, **Paid**, **Balance**, and **Datedue** — answering both *"Who still owes me?"* and *"Which supplier bills need money in the bank next?"*

- **Want to record a payment right away?** Open **Transaction → Utang (Charge)** for one invoice, or **Transaction → Payment ▸ Customer / Supplier** for several at once (Lesson 7).

## 6. Reviewing returns and stock transfers (Returns & Transfers)

**Where:** **Monitoring → Returns & Transfers**

**An encoder or the admin uses this.**

Check every item that came back from customers, went back to suppliers, or moved in/out of stock without a sale:

1. Open **Monitoring → Returns & Transfers**.
2. Switch between the three tabs at the top:
   - **Sales Return** — items customers brought back, with **Reason** and amount (click any row to view the original sale's slip).
   - **Purchase Return** — items the shop sent back to suppliers.
   - **Stock Transfers** — non-sale stock moves (**Delivery Item In** `DLR…` and **Item Out** `STK…`).
3. Use **Daily / Monthly / Yearly** or **Trandate** dates and the sort buttons to narrow the list, then press **PRINT-Summary** or **Download CSV** if needed.

![Reviewing Sales Return, Purchase Return, and Stock Transfers in Returns & Transfers](img/l10-returns-transfers.png)

**You should see:** the filtered list with its total at the top — and if you need to check store expenses by category (*GASOLINE*, *ELECTRICITY*, etc.), open **Report → Print Daily Expense** and press **Select Description** (Lesson 9).
