# Lesson 11: The tablet

The tablet (or a phone) shows the store in a web browser, over the shop's Wi-Fi. A cashier can sell, fix a saved invoice, count stock, see what is low and log a delivery without going to the PC. Everything is saved on the PC at once, under the name of whoever is logged on.

The example in this lesson: **Ana** (cashier) sells **12 bags of SAMPLE CEMENT 40KG** on CHARGE to **SAMPLE BUILDERS**, then fixes it to **10 bags**.

**Everyone can use the tablet.** What each level sees:

| Level | On the tablet | Only on the PC |
|---|---|---|
| Cashier | Sell, Invoices (fix the Qty or take an item off), To do, Stock (count), Receive | |
| Encoder | Everything a cashier does, plus **New item** and **Edit item** (Stock) | Product Entry in full, Edit/Delete papers and returns, payments, invoices older than 60 days, reports |
| Admin | The same as an encoder | Profit and sales totals, staff and levels, Settings, and the rest of the program |

The tablet has the daily work. Right after an encoder or the admin logs on, a window (**More on the PC**) says what is only on the PC; tap **OK**. It shows again at the next log on.

## 1. Connect the tablet

**Where:** the PC's **Home**, top right: **Tablets**

1. On the PC, look at **Home**. The **Tablets** switch is on (green) every time the program starts.
2. On the tablet, open the **Camera** and point it at the small square code under the switch.
3. Tap the link that pops up. The tablet opens **User Validation**.
4. Type your **Username** and **Password**, the same ones as on the PC, and tap **OK**.

**You should see:** the store's name at the top with your name and level, and **Sell · Invoices · To do · Stock · Receive** at the bottom.

- **Next time:** in Chrome, tap **⋮ → Add to Home screen**. Then the **Big A POS** icon opens it.
- **"Can't reach the PC"?** The PC must be on, with the program open and **Tablets** on, and the tablet on the shop's Wi-Fi.
- **Guide:** the **Guide** button at the top of the tablet opens this lesson.

## 2. Sell (the cashier's main page)

**Where:** the tablet's **Sell** tab

It works like **Customer Sales Entry** on the PC, with the same words.

1. Type part of the item's name or code in **Search item code or description**. Every item shows its **UM**, **Unit Price**, **Retail Price** and **Stock on Hand** (red = low or out, NaN = not counted yet).
2. Tap **+ 1** on an item to put 1 on the invoice right away, then use **−** and **+** right on the card to adjust it (down to 0 takes it off). Or tap the item (or its Qty pill) to open the short **Qty** window: **Qty** (with **−** / **+**), **Unit** beside it, **Price** (with a **Change** pencil), **Total**, **Accept**, **Cancel**, and **More options**.
3. Type the Qty (12), then **Accept**.
4. The invoice shows **Qty · Unit · Sdesc · Uprc · Tamount · Discount** and the **TOTAL DUE**. Tap a line to change it; the **×** takes it off.
5. Fill in the boxes like on the PC: **INV TYPE** (CASH paid now, CHARGE pay later), **INV REF NO**, **TERMS**, **P. O. Number** (leave it blank if there is none), **CUSTOMER**, **ADDRESS**, **MODE OF PAYMENT** and **REF NO.**
6. Tap **SAVE**, then **Yes**.

**You should see:** *"Saved INV REF NO …"* and an empty invoice for the next customer. The stock goes down at once.

- **More options (Discount, Select Price, Price history):** tap **More options** in the Qty window to open **Discount**, **Select Price** (Retail Price, Terms 30 Days, Terms 60 Days, Other terms, Override) and **Price history**. Tap **More options** again to hide them (what you typed stays, and the button shows a short summary). It opens by itself when you edit a line that already has a discount, override or terms price.
- **Change the price:** tap the **pencil (Change)** beside **Price** (or type a new price). **More options · Override** opens right below with **Reason for the new price** (plus quick chips like **New price**, **Suki**, **Damaged**, **Bulk order**) and **Price history**.
- **Discount on one item:** tap **More options**, type in **Discount** and pick **₱** (default) or **%**. **Discount on the whole invoice:** the blue **Discount on the whole invoice** button right above TOTAL DUE.
- **No supervisor password needed:** cashiers save price changes and discounts directly; everything is recorded in the Activity Log under their name.
- **Terms prices:** tap **More options**, then pick **Terms 30 Days** or **Terms 60 Days** and the invoice turns CHARGE by itself. Encoders and the admin can change those prices with their pencil.
- **TERMS of any length:** in **TERMS** pick **Other days or due date…**, then type the **Days to pay** (40) or pick the **Due date**. The due date shows under it.

- **CUSTOMER:** tap it to see **Past customers**, the one who bought most recently on top. Type a name to find one. Picking one fills the **ADDRESS**. Someone new: type the name and tap **+ New customer**. The **Add a customer** window asks for their **Address** and **Contact no.** (both optional): tap **Add customer** to put them in the list now, or **Just the name** to add them when you SAVE.
- **Paid by GCash, MariBank, bank transfer or cheque?** Pick it in **MODE OF PAYMENT** and type its **REF NO.**
- **Tablet held upright?** The invoice is behind the blue bar at the bottom (**Invoice ›**). Tap the blue **Back to items** at the top to go back.

## 3. Fix a saved invoice

**Where:** the tablet's **Invoices** tab

SAMPLE BUILDERS only took **10 bags**, not 12.

1. Tap the invoice in the list (the newest is on top), or type its **INV REF NO** and tap **Open**.
2. Tap the item that is wrong.
3. Type the right **Qty** (10) and tap **Update**.

**You should see:** *"SAMPLE CEMENT 40KG: Qty 12 → 10 bag. Stock updated."* The 2 extra bags go back into Stock on Hand, and the Activity Log keeps who changed it.

- **The customer didn't take it at all?** Tap the item, then **Remove**, then **Yes, take it off**. Its Qty goes back to stock.
- **Only the last 60 days.** The tablet lists and fixes invoices of the last 60 days. An older one is fixed on the PC: **Transaction → Edit/Delete Cust. Sales Entry** (encoder or admin). The tablet says so if you type its INV REF NO.
- **Deleting a whole invoice** stays on the PC (Edit/Delete Cust. Sales Entry, encoder or admin).

## 4. To do: what to count, what is low

**Where:** the tablet's **To do** tab

Two boxes at the top say how many items wait for you.

1. **to count**: items whose Stock on Hand is **NaN** (nobody counted them yet). Tap one, count it on the shelf, type the count and tap **Save count**.
2. **low on stock**: items at or below their warn level. Tell the owner what to order, or count them again if the number looks wrong.

**You should see:** the number in the box goes down after every count.

## 5. Stock and Receive

**Where:** the tablet's **Stock** and **Receive** tabs

- **Stock:** every item with its Stock on Hand. **All items**, **Low on stock** or **To count**. Tap an item to type a new count and to see its **Stock Movement** of the last 90 days.
- **Receive:** a delivery from a supplier like Purchase Entry. Tap an item to add 1, then use **−** and **+** (or type the number) right on the item list—no need to open Delivery just to adjust the Qty. Open **Delivery ›** to pick the **SUPPLIER** (or **+ Add supplier**), type the **INV REF NO**, check each **Unit Price** and **Retail**, then **SAVE**. The stock goes up at once.

## 6. Add or change an item (encoder, admin)

**Where:** the tablet's **Stock** tab, **New item**

A new item arrived that isn't in the list yet: **SAMPLE ELBOW 1/2**.

1. Tap **New item**.
2. Type the **Description**, pick the **Category** (the next free **Item Code** fills in by itself), the **Um** and the **Stante**.
3. Type the **Unit Price** (cost) and the **Retail Price** with VAT, as on the shelf. **Credit Price** and **Warn at** can wait (Warn at stays NaN).
4. Type the **Stock on Hand now** if you know it, then tap **Add item**.

**You should see:** the item in the list with its Stock on Hand, ready to sell on the tablet and the PC.

- **Change an item:** tap it in **Stock**, then **Edit item**. To change its Stock on Hand use **Save count** instead.
- **Lumber** (priced by board foot) is added and changed on the PC.

## 7. Log off

Tap **Log off** at the top right before you hand the tablet to someone else. The next person logs on with their own name, so the PC knows who did what.
