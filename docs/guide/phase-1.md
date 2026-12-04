# Part 1: stock movement, price changes, price history, export

**In short:**
- **Stock Movement** shows every sale, delivery and count of one item, with the stock left after each line.
- In **Customer Sales Entry** you can change a line's price (with a reason) or give a discount on a line.
- Every item keeps a **Price history**, and the app tells you when a new item looks like one you already have.

The red numbers on each picture match the numbered steps. Pictures use made-up sample items and customers.

**Contents**
1. [See where an item's stock went](#1-see-where-an-items-stock-went)
2. [Open Stock Movement from Customer Sales Entry](#2-open-stock-movement-from-customer-sales-entry)
3. [Change the price on a line](#3-change-the-price-on-a-line)
4. [Give a discount on a line](#4-give-a-discount-on-a-line)
5. [Selling below cost](#5-selling-below-cost)
6. [See an item's price history](#6-see-an-items-price-history)
7. ["Same item?" when adding a new item](#7-same-item-when-adding-a-new-item)
8. [Export all data for the developer](#8-export-all-data-for-the-developer)
9. [Leaving Customer Sales Entry before SAVE](#9-leaving-customer-sales-entry-before-save)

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

## 2. Open Stock Movement from Customer Sales Entry

**What it is for:** checking an item's stock while a customer is at the counter, without losing the invoice.

**Where:** **Transaction → Customer Sales Entry**, the blue **Stock Movement** button.

**Steps**
1. Click the item in the top list (search for it first).
2. Click **Stock Movement**.

![Customer Sales Entry with the Stock Movement button](img/p1-sales-lines.png)

**What you see:** Stock Movement opens on top, with the item already picked and highlighted (1).
Press **Exit** to go back to the invoice; what you typed is still there.

![Stock Movement opened on Common nail 2"](img/p1-sales-ledger.png)

---

## 3. Change the price on a line

**What it is for:** a suki, a bulk order or damaged stock gets a different price on this invoice only.
The item's price in Product Entry does not change.

**Where:** Customer Sales Entry, **Customer Query Details** (the lines at the bottom).

**Steps**
1. Click the **Uprc** price of the line. The **Change price** box opens.

   ![Click the Uprc price or the Disc of a line](img/p1-open-price.png)

2. Type the new price in **Uprc (price to charge)**.
3. Write why in **Reason for the new price** (for example "Suki, bulk order").
4. Click **Accept** (or press Enter).

![Change price box](img/p1-change-price.png)

**What you see:** the changed price is shown in **red** on the line (1), a discount in a red badge (2),
and **TOTAL DUE** is worked out again (3).

![Changed price and discount in red](img/p1-sales-changed.png)

**If something goes wrong**
- *"Say why the price was changed"*: the reason is needed whenever the price is not the list price.
- *"Type the Uprc (a price above 0)"*: the price is empty or 0.

**What is different from the old program:** the reason is kept with the sale, so the owner can see
later who got a special price and why. The prices are checked again when you press SAVE.

---

## 4. Give a discount on a line

**What it is for:** taking some pesos or a percent off one line.

**Steps**
1. Click the **Disc** of the line (or the Uprc; the same box opens). Type the discount.
2. Choose **₱ pesos** or **% percent**.
3. Check **Tamount** (it shows the line before and after the discount), then click **Accept**.

![Discount of 5 percent](img/p1-discount.png)

**If something goes wrong**
- *"The discount is more than the line."*: the discount is bigger than the line's amount.

---

## 5. Selling below cost

**What it is for:** making sure nobody sells under the **Unit Price (cost)** by mistake.

**Steps**
1. When the price (after any discount) is below the cost, a red line appears under Tamount.
2. Tick **Yes, sell below the Unit Price (cost)** only if you really mean it, then click **Accept**.

![Price below cost needs a tick](img/p1-below-cost.png)

**If something goes wrong**
- *"This sells below the Unit Price (cost). Tick the box to confirm."*: tick the box, or type a higher price.

---

## 6. See an item's price history

**What it is for:** seeing every price an item has had, and what it was really sold at.

**Where:** **Setup → Product Entry**, the **Price history** button on the item's row.

**Steps**
1. Click **Price history** on the item's row.

![Price history button in Product Entry](img/p1-products.png)

**What you see:**
1. A graph: the blue line is the Cash Price, the dashed line the Unit Price (cost), green dots each sale.
2. **Price changes**, newest first: which price, old and new, and where it was changed.
3. **Sold at**: every sale of the item with the price it was sold at.

![Price history of Common nail 2"](img/p1-price-history.png)

Changing a price never changes old sales: each sale keeps the price it was sold at.

---

## 7. "Same item?" when adding a new item

**What it is for:** stopping the same item from being added twice just to give it a new price.

**Where:** Setup → Product Entry → **New Item**.

**Steps**
1. Type the Description.
2. If an item with almost the same name exists, a **Same item?** box shows it with its code and price.
   To change its price, cancel and click **Edit** on that item instead.

![Same item? hint in New Item](img/p1-same-item.png)

You can still save the new item if it really is different.

---

## 8. Export all data for the developer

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

---

## 9. Leaving Customer Sales Entry before SAVE

If Customer Query Details has lines that are not saved and you click another menu, **Home** or
**Settings**, the app asks **Leave without saving?** Click **Keep working** to go back, or **Leave** to
throw the lines away. **CLOSE** asks the same.

---

## For the owner: how to explain it

- "Stock Movement is the item's notebook: every sale and delivery, and what is left after each one."
- "You can give a suki price or a discount on one line. Write why; the app remembers it."
- "If the price is under our cost, the app asks you to tick a box first."
- "Price history shows every price an item has had. Old sales keep their old price."
- "If something looks wrong, press Settings → Export all data and send the file to the developer."
