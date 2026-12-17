# Lesson 6: Fixing a saved invoice

An invoice is already saved, but something on it is wrong. After this lesson you can find any past invoice, fix an item or its price, change the date, customer or payment type, change the Sales Agent, or delete invoices that should not be there.

The example in this lesson: an utang invoice for **SAMPLE BUILDERS** was saved with **4 bags of cement** (₱1,060.00), but they only took **3 bags** (₱795.00).

**An encoder or the admin does this.** A cashier doesn't see this page.

## 1. Find the invoice and fix a wrong item

You typed 4 bags of cement, but it was only 3. Don't make a new invoice. Fix the saved one, and both the stock and what the customer owes follow by themselves.

1. Click **Transaction**, then **Edit/Delete Cust. Sales Entry**.
2. Click the invoice in the list. The newest is on top.
3. On the right, click the item that is wrong. A box opens.

![The saved invoice, opened, and its item](img/l06-open.png)

4. Type the right **Qty** (3 instead of 4) or **S-Price** (what the customer pays for one).
5. Press **Update**, then **Yes**.

![3 bags instead of 4, and the Update button](img/l06-item.png)

**You should see:** *"SAMPLE CEMENT 40KG updated."* The **Total Amount** drops from ₱1,060.00 to **₱795.00**, the customer's **Balance** drops by ₱265.00, and the extra **1 bag goes back into Stock on Hand** by itself.

- **A long list?** You don't have to remember the invoice number. Type the number, the customer, or an item (like *cement*) in **Find**.
- **Balance** at the bottom right is what the customer still owes on this invoice. **Remarks** says **Paid** or **Unpaid**.
- **Typed a bigger Qty?** The extra items come *out* of Stock on Hand by themselves.
- **Already has a payment or a return?** You can't lower the total below what was already paid or returned: *"This invoice has ₱800.00 in payments and returns, so its total can't go below that. Delete the payment or return first (Edit/Delete Payment ▸ Customer, Edit Delete Sales Return)."*

## 2. Take one item off an invoice

**Where:** **Transaction → Edit/Delete Cust. Sales Entry**, with the invoice open

The customer didn't take one of the items at all, and the invoice has other items on it.

1. Click that item in the list on the right. Its box opens.
2. Press **Delete Item**, then **Yes**.

![The item's box, with Delete Item](img/l06-del-item.png)

**You should see:** *"SAMPLE COMMON NAILS 2" deleted from the invoice; its Qty is back in stock."* The **Total Amount** and **Balance** go down by that item's amount.

Is it the invoice's only item? *"This is the invoice's only item: use Delete All to delete the invoice."* Use **Delete All** (card 6) instead.

## 3. Change the date, customer or CASH / CHARGE

**Where:** **Transaction → Edit/Delete Cust. Sales Entry**

The invoice has the wrong date, the wrong customer, or was saved as **CASH** (paid now) when it was really **CHARGE** (pay later / utang) — or the other way around.

1. Click the invoice in the list on the left.
2. Change what is wrong at the top right: **Date**, **Customer**, **Inv. Type** (CASH or CHARGE) or **Terms**.
3. Press **Update**, then **Yes**. **Cancel** puts it back.

![The Date changed, and the Update button](img/l06-date.png)

**You should see:** *"INV REF NO T0602 updated."* If you changed the date, the invoice moves to its new place in the list.

- **Changing CASH to CHARGE** puts the invoice in **Transaction → Utang (Charge)** so the store can collect it. Changing CHARGE to CASH marks it paid now.
- **New customer on a CHARGE invoice?** Type their name, then press **+ Add customer** beside Terms. A CASH invoice takes any walk-in name.
- **Already has a payment?** *"This invoice has payments: its customer and CHARGE stay. Delete the payment first (Edit/Delete Payment ▸ Customer)."*
- Forget to press **Update** before clicking another invoice? The program reminds you so your change isn't lost.

## 4. Fix the Sales Agent

**Where:** **Transaction → Edit/Delete Cust. Sales Entry**, with the invoice open

Every sale fills in **Sales Agent** by itself with whoever was logged on. If another staff brought the sale, change it here.

1. Click the **Sales Agent** box and pick the staff who brought the sale (or **(none)** to clear it). It saves right away.

![The Sales Agent box](img/l06-agent.png)

**You should see:** *"SALES AGENT ben set for INV REF NO T0602."*

Only current staff are in the list. Under the box, *"Encode by …"* keeps showing who typed the invoice in.

## 5. Fix the date of many invoices at once

**Where:** **Transaction → Edit/Delete Cust. Sales Entry**

The old computer's clock was often wrong, so many invoices were saved with a wrong date. Don't fix them one by one. Select them, then change the date once.

The example: the clock was **3 days behind**. The invoices of December 7, 9 and 11 are really from December **10, 12 and 14**.

1. Find the first invoice with a wrong date.
2. Click its small box on the left.
3. Hold **Shift** and click the box of the last one. Everything between them is selected too.
4. Press **Change date**.

![Three invoices selected, and the Change date button](img/l06-select.png)

5. Type the right date of the **first day**. December 7 is really December 10.
6. Read the line under it. Is it right? Press **Change 3 invoices**.
7. *"Are you sure?"* Check the dates one last time, then press **Yes**. **No** goes back.

![The new date, and what the dates become](img/l06-dates.png)

**You should see:** *"Date of 3 invoices changed to Dec 10, 2026 to Dec 14, 2026."*

**Two ways to change them.** You see this choice only when the invoices are from different days.
- **Keep the days apart** moves all of them by the same number of days. Use it when the clock was wrong.
- **All on the same day** gives every invoice the same date. Use it when they were all sold on one day.

**Other ways to select:**
- The box at the very top selects the whole page.
- With the keyboard: click an invoice, then hold **Shift** and press **↓**.
- Go to the next page and keep selecting. The ones you already selected stay selected, up to 500 at a time.
- **Clear** lets all of them go.

While some are selected, the right side only lists them. To fix one invoice, press **Clear** first.

Only the date changes. The items, prices and stock stay the same. For utang, the **due date** moves too. Made a mistake? The admin can read the old dates in **Utility → Activity Log**.

**Deliveries too.** **Transaction → Edit/Delete Purchase** has the same boxes and the same **Change date**.

## 6. Delete one invoice

**Where:** **Transaction → Edit/Delete Cust. Sales Entry**

The whole invoice was saved by mistake, like one typed twice. **You can't undo this.**

1. Click the invoice in the list on the left.
2. Press **Delete All** at the bottom left of the invoice.
3. Read what will be deleted, then press **Yes**. Not sure? Press **No**.

![The invoice open, and the Delete All button](img/l06-delete-one.png)

**You should see:** *"INV REF NO T0602 deleted; every item is back in stock."* The invoice number is free to use again.

- **Has a payment or a return?** You can't delete it yet: *"INV REF NO T0602 has payments: delete them first (Edit/Delete Payment ▸ Customer)."* or *"INV REF NO T0602 has a Sales Return: delete it first (Edit Delete Sales Return)."*
- The admin can still see what was deleted — including every item on it — in **Utility → Activity Log**.

## 7. Delete many invoices at once

**Where:** **Transaction → Edit/Delete Cust. Sales Entry**

Only for invoices that should not be in the program, like ones saved twice. **You can't undo this.**

1. Select the invoices with their small boxes, like in card 5. The right side lists what you selected.
2. Press **Delete selected** under the list.
3. Read the red warning: how many, how much, and their numbers.
4. Sure? Press **Yes, delete 3 invoices**. Not sure? Press **No**.

![The red warning before deleting](img/l06-delete.png)

**You should see:** *"3 invoices deleted. Every item goes back to stock."*

An invoice with a payment or a return can't be deleted. The program names it, and **nothing** is deleted until you let go of it. The admin can read what was deleted in **Utility → Activity Log**.

Deliveries work the same way in **Transaction → Edit/Delete Purchase**. Their items come back **out** of stock.
