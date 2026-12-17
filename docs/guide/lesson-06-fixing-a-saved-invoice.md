# Lesson 6: Fixing a saved invoice

An invoice is already saved, but something on it is wrong. After this lesson you can fix its date, even for many invoices at once, and delete invoices that should not be there.

**An encoder or the admin does this.** A cashier doesn't see this page.

## 1. Fix the date of one invoice

The paper says December 10, but the invoice was saved with another day.

1. Click **Transaction**, then **Edit/Delete Cust. Sales Entry**.
2. Click the invoice in the list. The newest is on top.
3. Change the **Date** at the top right.
4. Press **Update**, then **Yes**.

![The Date changed, and the Update button](img/l06-date.png)

**You should see:** *"INV REF NO T0602 updated."* The invoice moves to its new place in the list.

A long list? Type the invoice number, the customer or an item in **Find**.

## 2. Fix the date of many invoices at once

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

## 3. Delete many invoices at once

**Where:** **Transaction → Edit/Delete Cust. Sales Entry**

Only for invoices that should not be in the program, like ones saved twice. **You can't undo this.**

1. Select the invoices with their small boxes, like in card 2. The right side lists what you selected.
2. Press **Delete selected** under the list.
3. Read the red warning: how many, how much, and their numbers.
4. Sure? Press **Yes, delete 3 invoices**. Not sure? Press **No**.

![The red warning before deleting](img/l06-delete.png)

**You should see:** *"3 invoices deleted. Every item goes back to stock."*

An invoice with a payment or a return can't be deleted. The program names it, and **nothing** is deleted until you let go of it. The admin can read what was deleted in **Utility → Activity Log**.

Deliveries work the same way in **Transaction → Edit/Delete Purchase**. Their items come back **out** of stock.
