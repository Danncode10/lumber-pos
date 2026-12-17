# Lesson 8: Returns and stock transfers

Stock moves in and out of the store even when nobody is ringing up a new sale or entering a new supplier bill. Sometimes a customer brings items back, sometimes the store sends damaged items back to a supplier, and sometimes stock moves on its own — repacking a bulk box into retail packs, moving items from the bodega, or writing off a wet bag of cement.

After this lesson you can tell a **return** apart from a **stock transfer**, save either one, and fix or delete a saved one right on the same page.

**Who uses these pages:** **Sales Return** and **Purchase Return** are for **an encoder or the admin**. Cashiers can save a new **Stock Transfer**; fixing or deleting a saved transfer is for **an encoder or the admin**.

## 1. Return vs stock transfer — what's the difference?

Both change **Stock on Hand**, but only a **return** touches money and utang:

- **Return** = tied to a saved invoice or supplier delivery. Changes **both stock and balance**:
  1. **Sales Return** — a customer brings back something they bought (e.g. **SAMPLE BUILDERS** bought 4 bags of cement and returns **1 extra bag** → **+1 bag** in stock, and **₱265.00** comes off what they owe).
  2. **Purchase Return** — the store sends something back to a supplier (e.g. **2 damaged bags** from delivery `DR-1001` → **−2 bags** in stock, and **₱500.00** comes off what the store owes).
- **Stock Transfer** = **no sale and no supplier bill.** Changes **only stock** (₱0 owed):
  3. **Stock Transfer - Delivery Item In** — items enter stock with **no bill** (e.g. moving stock from the bodega, or putting **50 retail packs** of nails on the shelf after opening a bulk box).
  4. **Stock Transfer - Item Out** — items leave stock with **no sale** (e.g. **1 wet/broken bag** of cement, lumber used for shop repairs, or taking out 1 bulk box to repack).

![Returns and stock transfers in the Transaction menu](img/l08-menu.png)

## 2. Customer brings items back (Sales Return)

**Where:** **Transaction → Sales Return**

**SAMPLE BUILDERS** bought **4 bags of cement** on invoice **T0602** (₱1,060.00) and brings **1 extra bag** back.

1. Open **Transaction → Sales Return** (starts on **New return**).
2. Click **T0602** in the saved invoices list on the left — or search by invoice number, customer, or item in **Inv. Ref. No.** (no need to memorize the number).
3. On the right under **Invoice items**, click **SAMPLE CEMENT 40KG**. A small box opens with the remaining quantity and the price it was sold for. Type **1** in **Qty** and press **Accept**.
4. Type the **Reason** (e.g. *Extra bag returned*). Check **Items being returned** and **TOTAL DUE** (**₱265.00**).
5. Press **Save**, then **Yes**.

![Returning 1 bag of cement on invoice T0602](img/l08-sales-return.png)

**You should see:** *"Successfully Save: REF. NO SRT2, ₱265.00 back on INV REF NO T0602 (SAMPLE BUILDERS)."*

- **What happens:** **+1 bag** goes back into Stock on Hand (logged as `SRTRN` in **Monitoring → Stock Movement**), and **₱265.00** comes off T0602's balance — so SAMPLE BUILDERS now owes **₱795.00** instead of ₱1,060.00.
- **Typed more than they bought?** The program stops you: *"Only 4 bag of SAMPLE CEMENT 40KG can come back."*
- **Wrong line added?** Click it in **Items being returned** and press **Remove Detail**.

## 3. Fix or delete a saved return

**Where:** **Transaction → Sales Return** (or **Purchase Return**)

Staff typed 3 bags returned when it was only 1, or recorded the return by mistake. You don't have to leave the page — saved returns sit right on the second tab.

1. Click **Saved returns** at the top left.
2. Click the return row in the list on the left (newest first; use **Find** to search by REF. NO like `SRT1`, invoice number, customer, item or reason).
3. On the right, click any item in **Returned items** to open its box — type the right **Qty** or **U-Price** → **Update** → **Yes**, or press **Delete Item** to take just that item off. To fix **Date** or **Reason**, type over them and press **Update Header**.
4. To undo the whole return, press **Delete All**, then **Yes, delete all**.

![Opening a saved return on the Saved returns tab](img/l08-saved-return.png)

**You should see:** *"Successfully Updated"* or *"Successfully Deleted: SRT1."* Stock on Hand and the customer's (or supplier's) balance adjust back by themselves.

## 4. Store sends items back to a supplier (Purchase Return)

**Where:** **Transaction → Purchase Return**

Two bags of cement from **SAMPLE STEEL AND CEMENT SUPPLY** delivery **DR-1001** (20 bags at ₱250.00) arrived damaged, and the store sends them back.

1. Open **Transaction → Purchase Return** (starts on **New return**).
2. Click **DR-1001** in the saved deliveries list on the left (or search by delivery number, supplier, or item).
3. Under **Delivery items**, click **SAMPLE CEMENT 40KG**. Type **2** in **Qty** (the cost **250.00** is already filled in) and press **Accept**.
4. Type the **Reason** (e.g. *Damaged bags*). **TOTAL DUE** shows **₱500.00**.
5. Press **Save**, then **Yes**.

![Returning 2 damaged bags to the supplier on delivery DR-1001](img/l08-purchase-return.png)

**You should see:** *"Successfully Save: REF. NO PRT2, ₱500.00 back on INV REF NO DR-1001 (SAMPLE STEEL AND CEMENT SUPPLY)."*

- **What happens:** **2 bags** come *out* of Stock on Hand (`PRTRN` in **Stock Movement**), and what the store owes on DR-1001 drops by **₱500.00** (from ₱5,000.00 to ₱4,500.00).
- Need to fix or delete it later? Click **Saved returns** at the top left on this same page.

## 5. Add items into stock without a bill (Delivery Item In)

**Where:** **Transaction → Stock Transfer - Delivery Item In**

Use this when stock **enters** the store **without buying it** — no supplier bill and ₱0 owed. Common examples: moving items from your bodega into the shop, receiving free bonus items, or putting retail packs on the shelf after opening a bulk box.

1. Open **Transaction → Stock Transfer - Delivery Item In**.
2. Search an item in **Find** on the left and click it (here **SAMPLE COMMON NAILS 2"**). Type **Qty to move in** (`50`) and press **Accept**. Repeat for any other items.
3. Type a **Reason** on the right (e.g. *Repacked from bulk box*). **Inv. Ref. No.** and **Supplier** are optional.
4. Press **Save**, then **Yes**.

![Moving 50 kg of nails into stock with Delivery Item In](img/l08-transfer-in.png)

**You should see:** *"Successfully Save: REF. NO DLR2, 1 item added to stock."*

- **What happens:** Stock on Hand goes **up** by 50, no supplier balance changes, and **Stock Movement** logs `STK-+`.
- **Item not in the list yet?** Press **+ Add new item** beside **Find** — no trip to Setup.

## 6. Take items out without a sale (Item Out) and fix saved transfers

**Where:** **Transaction → Stock Transfer - Item Out**

Use this when stock **leaves** the shelf **without a customer buying it** — e.g. a damaged or wet bag of cement, lumber used for shop repairs, display items, or opening a bulk box to repack into retail pieces.

1. Open **Transaction → Stock Transfer - Item Out**.
2. Search the item in **Find** on the left and click it (here **SAMPLE CEMENT 40KG**). Type **Qty to move out** (`1`) and press **Accept**.
3. Type the **Reason** (e.g. *Damaged / wet bag*).
4. Press **Save**, then **Yes**.
5. **Need to fix or undo a saved transfer (encoder / admin)?** Click **Saved transfers** at the top left, click the transfer row on the left, then click any item to fix its Qty or press **Delete All**.

![Taking 1 damaged bag of cement out of stock, and the Saved transfers tab](img/l08-transfer-out.png)

**You should see:** *"Successfully Save: REF. NO STK2, 1 item taken out of stock."*

- **What happens:** Stock on Hand goes **down** by 1, no sale is recorded, and **Stock Movement** logs `STK--`.
- **More than what's on the shelf?** For counted items, Item Out stops you: *"Only 66 bag of SAMPLE CEMENT 40KG is in stock."*
