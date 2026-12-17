# Lesson 4: Stock coming in

The shop buys from a supplier, so there is more stock. After this lesson you can enter a delivery, and you know what the program changes for you.

The example in this lesson: a truck arrives with **20 bags of cement**. The supplier now asks ₱250 a bag. There are 66 bags in the store.

## 1. Know what you type, and what changes by itself

You copy the supplier's paper into **Purchase Entry**, once. That paper is the delivery receipt (**DR**) or the invoice.

1. Click **Transaction**.
2. Click **Purchase Entry**.

![The Transaction menu, with Purchase Entry](img/l04-menu.png)

**You should see:** the items on the left, and the delivery you are typing on the right.

You type the item, how many came, the price, and who it came from. When you press **Save**, the program does the rest:
- **Stock on Hand** goes from 66 to 86.
- **What one bag costs the store** goes from ₱240 to ₱250.
- **The selling price** changes, but only if you typed a new one.
- **What the store owes** the supplier goes up, but only if you pay later.

Nothing changes before Save, so you can fix or cancel anything until then.

## 2. Put the cement in the delivery

**Where:** **Transaction → Purchase Entry**

1. Type part of the name in **Find**.
2. Click the item. A box opens.
3. Type the **Qty**: how many came.
4. Type the **Price**: what the **supplier charges the store** for one.
5. Type the **Freight**: the delivery cost for one. Leave it 0 if there is none.
6. Press **Accept**.

![20 bags at ₱250](img/l04-qty.png)

**You should see:** the cement on the right side: 20 bags, ₱5,000.00.

The line *Was ₱240.00, up ₱10.00* says the supplier raised the price since the last time. Freight is only written down, under **Total FR**. It isn't added to **Total Due**.

More items on the paper? Do the same for each one.

## 3. Decide if your selling price should go up

**Where:** **Transaction → Purchase Entry**

The supplier raised the price, so you earn less. The box shows it before you accept: *You earn ₱15.00 per bag*. It was ₱25 before.

1. Look at **Select Selling Price**. **Same Retail Price** keeps the price customers pay now.
2. Want to change it? Type the new price in **Selling Price**. **New price** is picked by itself.

![A new selling price of ₱280](img/l04-price.png)

**You should see:** what you earn with the new price. At ₱280, you earn ₱30 a bag.

- **Price** is what the store pays. **Selling Price** is what the customer pays. Don't mix them up.
- Not sure what it was before? Press **Price history**.
- The new price is for new sales only. Old invoices keep their old price.
- *You lose…* in red means you would sell it for less than you paid.

## 4. Paid now, or pay later

**Where:** **Transaction → Purchase Entry**

This is **Inv Type**. It asks one thing: did the store pay the supplier already?

- **CASH**: yes, the store paid the ₱5,000 today. Nothing is owed.
- **CHARGE**: not yet. This is *utang*: the store gets the cement now and pays later.

1. Pick **CASH** or **CHARGE**. It starts with CASH.
2. Type the **Inv Ref No**: the number printed on the supplier's paper. Under the box you see the last one saved.
3. For CHARGE, type the **Terms**: how many days you have to pay.
4. Pick the **Supplier**.
5. Press **Save**, then **Yes**.

![A CHARGE delivery, ready to save](img/l04-paper.png)

**You should see:** a green message that the delivery was saved.

In the picture, the store has 30 days, so the **Due date** is January 15. Until you pay, the program remembers that you owe ₱5,000. When you pay, enter it in **Transaction → Payment → Supplier**.

*"INV REF NO DR-1001 Already Exist."* means this paper was already entered. Don't enter it again, or the stock is counted twice.

## 5. Check that the stock went up

**Stock Movement** is the item's notebook: everything that came in and went out.

1. Click **Monitoring**, then **Stock Movement**.
2. Click the item.
3. Click **Graph**, or stay on **Table** to read it line by line.

![The stock of cement over time](img/l04-moves.png)

**You should see:** the line going up from 66 to 86, with the date and the name of the supplier.

Read the graph from left to right. Under each step is who it was:
- **A supplier:** a delivery came in.
- **A customer:** it was sold to them.
- **Stock counted by…:** a staff member counted the shelf and typed the number.

Point at a step to see the rest. An item with many steps doesn't have room for every name, but pointing at one always shows it.

Was the item **NaN** (not counted yet)? Then it starts from 0: 20 bags came, so it now shows 20. If there were already some on the shelf, count them all and type that number in **Setup → Product Entry → Edit**.

## 6. The supplier or the item isn't in the list

**Where:** **Transaction → Purchase Entry**

You don't have to leave the delivery. What you typed stays.

1. Type the name in **Supplier**.
2. Press **+ Add supplier**.
3. Type their address and phone number, then press **Add supplier**.

![A supplier who isn't in the list yet](img/l04-supplier.png)

**You should see:** the new supplier already picked.

A new item works the same way: press **+ Add new item** beside **Find**. Only an encoder or the admin sees that button. A cashier asks one of them to add it.

## 7. Fix a line before you save

**Where:** **Transaction → Purchase Entry**

You typed 20, but the paper says 18. You haven't pressed Save yet.

1. Click the line on the right.
2. Change what is wrong, then press **Accept**.
3. Is it the wrong item? Press **Remove Detail**.

![A line opened again](img/l04-line.png)

**You should see:** the new number on the line, and a new **Total Due**.

**Refresh** clears everything so you can start over. **Close** leaves the screen. Both ask you first when there is something you haven't saved.

## 8. Fix a delivery you already saved

Later you count the bags, and only 18 came. Don't enter the delivery again. Fix the saved one.

**An encoder or the admin does this.** A cashier doesn't see this page.

1. Click **Transaction**, then **Edit/Delete Purchase**.
2. Click the delivery in the list. The newest is on top.
3. On the right, click the item that is wrong. A box opens.

![The saved delivery, opened](img/l04-fix.png)

4. Type the right **Qty**.
5. Press **Update**, then **Yes**.

![18 bags instead of 20](img/l04-fix-qty.png)

**You should see:** the new **Total Amount**, ₱4,500.00. The 2 bags are taken out of the stock by themselves: 86 becomes 84.

A long list? You don't have to remember the number. Type any of these in **Find**: the number on the supplier's paper, the supplier, or an item, like *cement*.

- **Wrong date, supplier, CASH / CHARGE or Terms?** Change it at the top right, then press the **Update** that appears under it.
- **Many deliveries with a wrong date?** Click their small boxes on the left, then **Change date** (Lesson 6, card 2).
- **Delete Item**, in the item's box, takes that item off the delivery. **Delete All** deletes the whole delivery. The stock goes back down by itself.
- **Balance** is what the store still owes on this delivery. **Remarks** says if it is **Paid** or **Unpaid**.
- *"Only 5 bag of SAMPLE CEMENT 40KG is left: the rest of this delivery was already sold."* means you can't take out bags that are already gone.
