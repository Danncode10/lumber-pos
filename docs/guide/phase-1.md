# Part 1: stock movement, same item, export

**In short:**
- **Stock Movement** shows every sale, delivery and count of one item, with the stock left after each line.
- The app tells you when a new item looks like one you already have.
- **Export all data** makes a file for the developer.

The red numbers on each picture match the numbered steps. Pictures use made-up sample items and customers.
Selling, discounts, prices and Price history are now in [Lesson 5](lesson-05-selling.md).

**Contents**
1. [See where an item's stock went](#1-see-where-an-items-stock-went)
2. ["Same item?" when adding a new item](#2-same-item-when-adding-a-new-item)
3. [Export all data for the developer](#3-export-all-data-for-the-developer)

---

## 1. See where an item's stock went

**What it is for:** checking why the Stock on Hand of an item is what it is: every sale, delivery and count, in date order.

**Where:** **Monitoring → Stock Movement**.

![Monitoring menu with Stock Movement](img/p1-stock-menu.png)

**Steps**
1. Type part of the item's name (or its code) in the search box.
2. Click the item in the list on the left.
3. Click **Display Ledger** (or press Enter).
4. *(Optional)* Pick **From** and **To** dates to see only part of the time.
5. Read down the **Avail Bal.** column: the stock left after each line.

![Stock Movement for Portland cement](img/p1-stock-ledger.png)

**What you see:** **Beg. Bal** (the stock before the first line shown), then one line per movement:
the date, the **Inv. No.** of the sale or delivery, the customer or supplier, **Qty-in** / **Qty-out**,
and **Avail Bal.** The last line's balance is the item's Stock on Hand.

A **From** date in grey means "not set": the list starts at the item's first movement.

**If something goes wrong**
- *No item matches*: type fewer letters. The search also looks at the category, so "cement" also lists gravel and sand.
- *"Check the dates: "To" must be on or after "From""*: fix one of the dates, or clear From.

**What is different from the old program:** looking at the ledger never changes the stock. If the
movements and the Stock on Hand don't agree, the screen shows the difference instead of overwriting it.
**Download CSV** saves the list for Excel.

---

## 2. "Same item?" when adding a new item

**What it is for:** stopping the same item from being added twice just to give it a new price.

**Where:** Setup → Product Entry → **New Item**.

**Steps**
1. Type the Description.
2. If an item with almost the same name exists, a **Same item?** box shows it with its code and price.
   To change its price, cancel and click **Edit** on that item instead.

![Same item? hint in New Item](img/p1-same-item.png)

You can still save the new item if it really is different.

---

## 3. Export all data for the developer

**What it is for:** when something looks wrong, the developer can see exactly what the app has.

**Where:** **Settings → Export all data**.

**Steps**
1. Click **Settings** (top right).
2. Click **Export all data**.

![Settings with Export all data](img/p1-export-settings.png)

**What you see:** a green message with the name of the file in your **Downloads** folder
(a .zip, for example `lumber-pos-data-2026-12-04-2319.zip`). Send that file to the developer.

![File saved in Downloads](img/p1-export-done.png)

The file holds the store's data (products, sales, customers). Nothing is sent by itself; give it only to the developer.
