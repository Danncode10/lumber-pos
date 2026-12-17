# Lesson 5: Selling

A customer buys something. After this lesson you can sell it, whether they pay now or say *"utang muna"*, and you know who still owes the store.

The example in this lesson: one customer buys **2 bags of cement** and pays by **GCash**. Another takes **4 bags** and will **pay later**.

## 1. Put the cement on the invoice

Every sale starts the same way: pick the item, then say how many.

1. Click **Transaction**.
2. Click **Customer Sales Entry**.

![The Transaction menu, with Customer Sales Entry](img/l05-menu.png)

Type part of the name in **Search Stock Description**, then click the item. A box opens.

3. Type the **Qty**: how many they buy.
4. Leave **Select Price** on **Retail Price**. That is the normal price.
5. Press **Accept**.

![2 bags at the Retail Price](img/l05-qty.png)

**You should see:** the cement under **Customer Query Details**, and **TOTAL DUE** ₱530.00.

More items? Do the same for each one. You can fix a **Qty** by typing on the line. To take a line off, click it, then press **REMOVE DETAIL**.

## 2. They pay now: cash or GCash

**Where:** **Transaction → Customer Sales Entry**, with the cement already on the invoice

The customer pays the ₱530 before leaving. That is a **CASH** invoice, even if they use GCash. CASH only means *paid now*.

1. Leave **INV TYPE** on **CASH (paid now)**.
2. Type the **INV REF NO**: the number printed on your paper invoice.
3. Pick the **MODE OF PAYMENT**: Cash, GCash, MariBank, Bank transfer or Cheque.
4. Not plain cash? Type the **REF NO.**: the number in the GCash message, or the cheque number.
5. Press **SAVE**, check the **Date**, then press **Yes**.

![A CASH invoice paid by GCash](img/l05-gcash.png)

**You should see:** the sales slip. The 2 bags are taken out of the stock by themselves.

**The two numbers are different.** **INV REF NO** is the store's own invoice number. Every sale has one. **REF NO.** proves that the money was sent. Plain cash has none.

## 3. Give them the slip

**Where:** the slip opens by itself after **SAVE**

1. Press **Print** to print it, or to save it as a PDF.
2. Press **Next invoice** for the next customer.

![The sales slip](img/l05-slip.png)

**You should see:** an empty invoice, ready for the next sale.

The slip says **THIS IS NOT AN OFFICIAL RECEIPT**. It is only a list of what they bought. It doesn't replace the store's official receipt.

## 4. They pay later (utang)

**Where:** **Transaction → Customer Sales Entry**, the same page as every sale

The second customer takes 4 bags now and pays in 30 days. The store calls this **CHARGE**. It is the same as *utang*.

1. Click **Transaction**.
2. Click **Customer Sales Entry**.

![Utang starts in Customer Sales Entry too](img/l05-menu.png)

3. Search for the cement and click it. A box opens.
4. Type the **Qty**.
5. Pick **Terms 30 Days**. **Terms** means how long they have to pay. This price can be higher, because the store waits for its money.
6. Press **Accept**.

![4 bags at the 30 days price](img/l05-terms.png)

The invoice is now **CHARGE**, and **TERMS** is already filled in. You only finish the rest:

7. Type the **CUSTOMER**. The program must know who owes.
8. Type the **INV REF NO**.
9. Press **SAVE**, then **Yes**.

![The invoice is CHARGE by itself](img/l05-charge.png)

**You should see:** the slip. The stock goes down now, even if the money comes later. This invoice is now in **Transaction → Utang (Charge)**, until they pay (card 6).

- **Don't start in Utang (Charge).** You can't sell there. It only shows who still owes.
- **30 days at the normal price?** Pick **Retail Price**, then change **INV TYPE** to **CHARGE** and pick the **TERMS** yourself.
- **New customer?** Just type the name. They are added to your customers when you save.
- *"A CHARGE invoice needs the CUSTOMER."* means you left the name empty.

## 5. Other days, with their own price

**Where:** **Transaction → Customer Sales Entry**

They ask for 12 days, not 30 or 60.

1. In the Qty box, pick **Other terms**.
2. Type the **Days to pay**, or pick the **Due date**. Fill one, and the other follows.
3. Type the **Price for these terms**.
4. Press **Accept**.

![12 days, at ₱270 a bag](img/l05-other.png)

**You should see:** a CHARGE invoice with 12 days.

When an encoder or the admin does this, the program remembers the price. Next time, **Terms 12 Days** is already in the list:

![Terms 12 Days is now one of the choices](img/l05-saved.png)

- **The pencil** changes a terms price. **Remove** takes a saved one off the list. If it says **Set price**, the item has no price for those days yet.
- **Cashier:** you can use Other terms, but the price is only for this invoice. You don't see the pencil.

## 6. See who owes, and mark it paid

**Utang (Charge)** is the store's *listahan*: every invoice that isn't fully paid.

1. Click **Transaction**.
2. Click **Utang (Charge)**.

![The Transaction menu, with Utang (Charge)](img/l05-utang-menu.png)

3. Choose what to see: **Not paid**, **Late** or **Paid**. Or type the customer's name in **Find**.
4. The customer came to pay? Press **Mark as paid** on their line.

![Everyone who still owes](img/l05-utang.png)

5. Check the **Amount paid**. It starts with everything they owe.
6. Pick **Cash** or **Check**.
7. Press **Mark as paid**.

![SAMPLE BUILDERS pays ₱1,100](img/l05-paid.png)

**You should see:** the line leaves the list. You can find it again under **Paid**.

- **They pay only a part?** Type what they gave, for example ₱500. The button becomes **Save part payment**, and ₱600 stays in the list.
- *"They only owe ₱1,100.00."* means you typed too much.
- **Marked one by mistake?** An encoder or the admin presses **Marked one by mistake? Fix it** at the bottom.

## 7. Home reminds you

**Where:** **Home**, at the top left

You don't have to open the list every day to check.

1. Look at **Utang to collect** on **Home**. Press **Mark as paid** there when they pay.
2. Press **See all utang** to open the full list.

![Utang to collect, on Home](img/l05-home.png)

**You should see:** who is late, and who must pay in the next 7 days. If there is nobody, it says *Nobody's utang is due this week.*

## 8. Give a discount

**Where:** **Transaction → Customer Sales Entry**

**On the whole invoice:**

1. Press **+ Add discount**, under **TOTAL DUE**.

![The + Add discount button](img/l05-discount-button.png)

2. Type how much. Choose **₱ pesos** or **% percent**.
3. Press **Accept**.

![₱10 off the invoice](img/l05-discount.png)

**You should see:** **TOTAL DUE** goes from ₱530.00 to ₱520.00, and the discount in red under it. Click it to change it, or to press **No discount**.

**On one item only:** type it in **Discount** in the Qty box, or on the item's line. `50` takes off ₱50. `5%` takes off 5 percent.

**Cashier:** when you give a discount or type your own price, SAVE asks for a **Supervisor**. An encoder or the admin types their Username and Password.

## 9. Sell at a different price

**Where:** **Transaction → Customer Sales Entry**

A *suki* asks for a lower price.

1. In the Qty box, type the new **Price**.
2. Choose **Only this invoice**.
3. Write the reason, for example *suki*.
4. Is it lower than what the store paid? A red line asks you to tick it first.

![₱230 is lower than the ₱240 cost](img/l05-below.png)

**You should see:** the new price in red on the line, after you press **Accept**.

- **New Retail Price of this item** is different: it changes the price for **every** sale from now on. It happens when you press SAVE.
- **Already on the invoice?** Type the new price on its line, under **Uprc**.
- **Change a price without selling:** point at a price in the list on top and click the **pencil**. Only an encoder or the admin sees it.
- *"This sells below the Unit Price (cost). Tick the box to confirm."* means the store loses money on this sale. At ₱230, it loses ₱10 a bag.

## 10. Check an item while the customer waits

**Where:** **Transaction → Customer Sales Entry**

You can look without losing the invoice.

1. **What was the price before?** Press **Price history** in the Qty box.
2. **Where did the stock go?** Click the item, then press the blue **Stock Movement**.

![Price history of the cement](img/l05-history.png)

**You should see:** in Price history, the blue line is the selling price and the dashed line is the cost. The green part between them is what the store earns. Each green dot is a sale.

Press **Close** or **Exit** to go back. The invoice is still there.

## 11. Type in an invoice from another day

**Where:** **Transaction → Customer Sales Entry**

The paper says December 9, but you are typing it today.

1. Change the **Date** at the top right, before you pick the items.

![The Date is December 9](img/l05-late.png)

**You should see:** a yellow note with that day. The prices become the prices **on that day**, so the total matches the paper.

Change the **Date** back when you finish. It stays on that day until you do.

## 12. When it won't save

**Where:** **Transaction → Customer Sales Entry**

Nothing is lost. Read the red message, fix it, and press SAVE again.

- *"Type the INV REF NO (the number on the paper invoice)."* The number is empty.
- *"INV REF NO T0602 already exists."* That invoice was already saved. Check the number on the paper.
- *"Type the Ref No. of the GCash payment."* Copy it from the GCash message.
- *"Only 3 kg of SAMPLE COMMON NAILS 2" left. Receive the delivery in Products first."* You are selling more than there is. If more came in, enter the delivery first (Lesson 4).
- *"INV REF NO 99999 is not in any invoice booklet (Setup → Invoice Control). Check the number."* This is only a warning. If the number is right, you can still press **Yes**.

Leaving before SAVE? The program asks first. **Keep working** goes back to the invoice. **Leave** throws it away.
