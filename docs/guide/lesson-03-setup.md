# Lesson 3: Setup, before the first sale

The program can only sell what it knows. After this lesson you can put an item in, with its prices and its stock, and you know what each page in the Setup menu is for.

**An encoder or the admin does this lesson.** A cashier can look at the items, and can add customers and suppliers.

## 1. Know what you need first

Before the first sale, only one thing must be in the program: **the item you sell**. Without it there is no price to charge and no stock to count down.

1. Click **Setup**.
2. Click **Product Entry**. This is the page you will use most.

![The Setup menu, with Product Entry](img/l03-menu.png)

**You should see:** the list of items.

What about the other pages?
- **Customer**: needed only when someone takes the goods now and pays later.
- **Supplier**: needed when you enter a delivery.
- **The rest**: short lists that fill the boxes on other screens. You rarely open them, because most of these can be added while you work: look for **+ Add**.

## 2. Add an item

**Where:** **Setup → Product Entry**

Example: the store starts selling TEST CEMENT. A bag costs the store ₱240, customers pay ₱265, and there are 50 bags.

1. In **Product Entry**, click **Add New**.
2. Pick the **Category**.
3. The **Stock Code** fills in by itself. Press **Generate** if you want another one.
4. Type the **Description**: the name of the item.
5. Pick the **Um**: how it is sold, like bag, pc or kg.
6. Type the **Cash Price**: what the customer pays.
7. Type the **Unit Price**: what one costs the store.
8. Type the **Stock on Hand**: how many you have now.
9. Press **Save**.

![A new item filled in](img/l03-add.png)

**You should see:** the item in the list, with its price and its stock.

Good to know:
- A box turns red? It can't be empty. Read the line under it.
- **Price includes VAT (12%)** is already ticked. Leave it on when the price you type is the price the customer pays. Is your price still without VAT? Untick it, and the program adds the 12%: you type ₱100, the customer pays ₱112.
- **Stante Location** is the shelf. Type it, so anyone can find the item.
- **Warn when stock is at or below**: type 10, and the item shows on Home when only 10 are left.
- *"Same item?"* means an item with almost the same name is already there. Example: you type TEST CEMNT, and TEST CEMENT is in the list. Did only the price change? Press **Cancel**, then change the price of the old one.
- The quick way: **Utility → New Item** opens this same window right away.

## 3. Know which price is which

**Where:** **Setup → Product Entry**

One item can have more than one price. You see them again when you sell it, in **Select Price**.

1. **Retail Price** is the **Cash Price**: the customer pays now.
2. **Terms 30 Days** is **Credit**: the customer pays within 30 days.
3. **Terms 60 Days** is **Price A**: the customer pays within 60 days.

![Select Price, when selling an item](img/l03-prices.png)

**You should see:** the prices you typed in Product Entry. Credit and Price A are under **Other prices** there. In the picture: ₱265 now, ₱275 in 30 days, ₱285 in 60 days.

**Unit Price** is not a selling price. It is what the store paid. Cash Price ₱265 minus Unit Price ₱240 leaves ₱25 for each bag. **Price B** is for wholesale. It is only kept in Product Entry for now.

## 4. Find an item and change it

**Where:** **Setup → Product Entry**

1. Type part of the name, the code or the shelf in **Find**. The box beside it shows only one category.
2. Click the item. Its prices, its stock and its buttons open on the right.
3. Click **Edit**, change what is wrong, then press **Save**.

![An item found and picked](img/l03-find.png)

**You should see:** the new details on the right.

A new price is only for new sales. Old invoices keep their old price, and **Price history** shows every price the item had.

## 5. Stock on Hand says NaN

**Where:** **Setup → Product Entry**

**NaN** means nobody has counted this item yet, so the program doesn't guess. You can still sell it.

1. Find an item with a red **NaN**, click it, and count it in the store.
2. Click **Edit**.
3. Type the number you counted in **Stock on Hand**, then press **Save**.

![An item that hasn't been counted](img/l03-count.png)

**You should see:** your number instead of NaN. From now on, sales and deliveries change it by themselves.

When a delivery comes in first, NaN counts as 0: receive 2 and it shows 2. If some were already on the shelf, count them all and type that number.

More of it arrived? Don't type over the number. Enter the delivery in **Transaction → Purchase Entry**. Use **Add stock** only when there is no delivery paper to enter.

## 6. Delete an item, or bring it back

**Where:** **Setup → Product Entry**

1. Click the item, then **Delete**, then **Yes**. It is now hidden: nobody can sell it, but old invoices still show it.
2. Changed your mind? Go back to the list.
3. Tick **Show hidden**. The hidden items show in gray.
4. Click the item, then **Bring back**.

![A hidden item, with Bring back and Delete forever](img/l03-delete.png)

**You should see:** the item in the normal list again.

**Delete forever** is for an item added by mistake, for example twice. Only the admin sees it, and it can't be undone. An item that was already sold, bought, returned or moved can't be deleted forever.

## 7. Lumber: price by board foot

**Where:** **Setup → Product Entry**

Wood can be priced by how much wood is in it, the way meat is priced per kilo. One **board foot** is a piece 1 foot long, 1 foot wide and 1 inch thick.

1. In **Add New**, pick a lumber **Category**. **Price by board foot** appears, already ticked.
2. Type the **Thickness** and **Width** in inches, and the **Length** in feet.
3. Type the **Cash Price per board foot**.
4. Fill in the rest like any item, then press **Save**.

![A piece of lumber priced by board foot](img/l03-lumber.png)

**You should see:** the price of one piece, worked out for you. A 2 x 4 x 10 piece has 6.67 board feet. At ₱55 each, it sells for ₱366.85.

Do you sell that wood at one price per piece? Untick **Price by board foot** and type the Cash Price.

## 8. Add a customer

A **customer** must be in the list when they take the goods now and pay later (a **CHARGE** sale). The program must know who owes the money. Someone who pays cash doesn't need to be in the list.

1. Click **Setup**, then **Customer**.
2. Type the name in **Company**, and the address.
3. Type a **Credit Limit**: the most they should owe you. You can leave it empty.
4. Press **Save**, then **Yes**.

![A new customer typed in](img/l03-customer.png)

**You should see:** a green message with their name and Code.

- **Code** is the customer's own number. Leave it empty, or press the sparkle in the box, and you get the next free one.
- **Avail. Balance** is what they owe now. **PDC** is a post-dated check: a check they gave you that you can cash only on a later date.
- The Credit Limit is a reminder for you. The program doesn't stop a sale that goes over it.
- *"There is already a customer named…"* means they are in the list already. Look them up in **Find**.

## 9. Add a supplier, or fix their details

**Where:** **Setup → Supplier**

A **supplier** is someone the store buys from. The program needs the name when a delivery comes in, so it knows who you have to pay.

To add one, do the same as for a customer, in **Setup → Supplier**. To fix an address or a phone number:

1. Type part of the name in **Find**.
2. Click the supplier. Their details fill the boxes.
3. Type over what is wrong.
4. Press **Update**, then **Yes**.

![A supplier picked, with the address changed](img/l03-supplier.png)

**You should see:** a green message, and the new address in the list. A customer's details are changed the same way.

A delivery from someone new? You don't have to come here first. In **Purchase Entry**, type the name and press **+ Add supplier**.

## 10. Shelves and categories

These lists fill the boxes on other screens. A **Stante Location** is a shelf. A **Category** is a group of items, like Cement.

1. Click **Setup**, then **Setup Location**.
2. Click **Add New** above the list you want.
3. Type the name, then press **Save**.
4. To change one, point at it and click its **pencil**.

![Shelves, categories and units, side by side](img/l03-lists.png)

**You should see:** a green message at the top. When you rename a shelf or a category, its items move with it.

To delete one, click its pencil, then **Delete**. A category that still has items can't be deleted: the message says how many are in it. **Unit Measurement** is only for looking.

## 11. What the store spends on: Expense Description

Start from the screen that uses it. The driver needs ₱1,500 for gas, so you write it down in **Transaction → Expense Entry**. The box **Expense for** asks what the money is for. **Expense Description** is the list inside that box: gasoline, light bill, meals.

You rarely open this page, because you can add a new one right there:

1. In **Expense Entry**, open **Expense for**.
2. Pick the last choice, **+ Add new expense…**.
3. Type the name, then press **Add expense**.

![Expense for, in Expense Entry](img/l03-expense.png)

**You should see:** the new name already picked in **Expense for**.

To fix a name that was typed wrong, go to **Setup → Expense Description** and click its pencil. Only an encoder or the admin can open that page.

## 12. The two bank lists

A bank check is a paper that tells a bank to pay someone. To know which list you need, ask: **who writes the check?**
- **We write it**, to pay a supplier. Money goes out. Our banks are in **Bank Name - Supplier**.
- **The customer writes it**, to pay us. Money comes in. Their banks are in **Bank Name - Customer**.

To add one of our banks:

1. Click **Setup**, then **Bank Name - Supplier**, then **Add New**.
2. Type the **Bank Name**.
3. Type the **Starting Bank Account No.** This is not the account number. It is the number printed on the **next check** in the checkbook.
4. Press **Save**.

![One of our banks, with its next check number](img/l03-bank.png)

**You should see:** a green message. When you pay a supplier by check from this bank, the **Check Number** fills in as 000120.

You can also add a bank while you enter a payment: open **Bank** and pick **+ Add new bank…**. A customer's bank needs no number.

## 13. New invoice pads: Invoice Control

The store writes each sale on a paper invoice pad, and every sheet already has a number printed on it. Staff copy that number into **INV REF NO** when they enter the sale. **Invoice Control** is the list of your pads, so the program can catch a number typed wrong.

Open it only when new pads arrive from the printer:

1. In **Setup → Invoice Control**, type the **Control No.**: the pad's own number, like pad 13.
2. Type the **Start** and the **End**: the numbers on its first and last sheet.
3. Press **Go**. Each pad has 50 sheets, so 601 to 750 makes three pads.
4. Press **Save**, then **Yes**.

![Pad 13, with sheets 601 to 650](img/l03-pads.png)

**You should see:** the pad under **Saved booklets**. A booklet is a pad.

What happens when you sell:
- You type 605. It is on pad 13, so the program says *Booklet 13*.
- You type 6005 by mistake. No pad has it, so a warning says to check the number.

Adding a pad makes its numbers **right**. It doesn't cause warnings. The program only warns, so you can still save, and with no pads in the list it never warns.
