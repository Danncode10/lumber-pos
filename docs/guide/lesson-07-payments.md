# Lesson 7: Payments

Customers pay their utang (money coming **in**), the store pays suppliers for CHARGE deliveries (money going **out**), and sometimes a balance needs an extra charge or a rebate without making an invoice. After this lesson you can pick the right payment page, split one payment across many invoices, take cash or a check (including a post-dated check), pay a supplier, fix or delete a wrong payment, and add or subtract from a balance.

The example in this lesson: **SAMPLE BUILDERS** owes two unpaid invoices — **T0602** (₱795.00, older) and **T0603** (₱340.00), **₱1,135.00** in total — and pays **₱1,000.00** today.

Cashiers can save payments and new adjustments. Fixing or deleting a saved payment or adjustment is for **an encoder or the admin**.

## 1. Know which page to open

There are three payment pages under **Transaction**. Each does a different job:

1. **Utang (Charge)** — see *everyone* who still owes the store, and mark **one** invoice paid in a click (see Lesson 5).
2. **Payment ▸ Customer** — **money coming IN.** A customer pays **one or many** invoices at once, in cash or by check, **oldest invoice first**.
3. **Payment ▸ Supplier** — **money going OUT.** The store pays its own utang for CHARGE deliveries from a supplier.

![The three payment choices in the Transaction menu](img/l07-menu.png)

- **Not sure what a menu name means?** Hover the small **i** icon on any menu item — or **What is this?** beside the path at the top of any screen — to read what it does in plain words.

## 2. Customer pays part in cash (many invoices, oldest first)

**Where:** **Transaction → Payment ▸ Customer**

SAMPLE BUILDERS owes **₱795.00** (T0602) and **₱340.00** (T0603), and hands you **₱1,000.00** cash.

1. Open **Transaction → Payment ▸ Customer**.
2. Click **SAMPLE BUILDERS** on the left (or type their name or code in **Find**). Their unpaid invoices show on the right, oldest on top.
3. Tick the invoices they are paying — or press **Select all** — then press **Add**. They move to **Invoices to pay**, and **TOTAL PAYMENT** fills in with the full **₱1,135.00**.
4. Type **1000** in **TOTAL PAYMENT**. You don't have to press anything to compute it — the **Payment** column updates live, **oldest invoice first**:
   - **T0602** (older) gets **₱795.00** → **paid in full**.
   - **T0603** gets the leftover **₱205.00** → **₱135.00** still unpaid.
   - Under the box you see *"Still owed: ₱135.00"*.
5. Leave **Mode of Payment** on **Cash** (Bank, Check Number and Check Date stay gray: *"Check only"*). Type the **OR Number** (`OR-0101`) from the receipt you hand the customer.
6. Press **Save**, then **Yes**.

![Splitting ₱1,000 across two invoices, oldest first](img/l07-cash.png)

**You should see:** *"Payment ID 12 saved: ₱1,000.00 from SAMPLE BUILDERS."* T0602 leaves the unpaid list, T0603 stays with a **₱135.00** balance, and **SAMPLE BUILDERS**'s balance on the left drops by ₱1,000.00.

- **OR Number is required** for customer payments here: *"Type the OR Number (the receipt given to the customer)."*
- **Typed more than the invoices picked?** The program stops you: *"The TOTAL PAYMENT ₱1,200.00 is more than the TOTAL AMOUNT of the invoices picked (₱1,135.00)."*
- **Wrong invoices added?** Press **Cancel** beside **Invoices to pay** to put them back and pick again.

## 3. Customer pays with a check or post-dated check (PDC)

**Where:** **Transaction → Payment ▸ Customer**

A **PDC (post-dated check)** is a check a customer hands you today whose **Check Date** is in the future — for example, handed on **Dec 17** with a date of **Jan 17**. You can't encash it yet, so the program tags it **PDC** while taking it off the invoice's unpaid list.

1. Pick **SAMPLE BUILDERS**, tick **T0603**, press **Add**, and type the **OR Number** (`OR-0102`).
2. Click **Check** under **Mode of Payment**. The gray check boxes open.
3. Choose the customer's **Bank**. Not in the list yet? Pick **+ Add new bank…** at the bottom of the list and add it right here — no trip to Setup.
4. Type the **Check Number** (`555001`) and set the **Check Date** (`01/17/2027`). Because it is later than **Date of Payment**, *"PDC (post-dated)"* appears under the box.
5. Press **Save**, then **Yes**.

![A customer check dated in the future, tagged PDC](img/l07-pdc.png)

**You should see:** *"Payment ID 12 saved: ₱340.00 from SAMPLE BUILDERS (PDC)."*

- **Dated today or earlier?** No PDC tag — it saves as a regular check.
- **Where to see PDCs later:** **Setup → Customer** shows a customer's **PDC** total, and **Report → Collected Cheque** lists every check by date.

## 4. Pay a supplier (the store's utang)

**Where:** **Transaction → Payment ▸ Supplier**

This works the same way as Customer Payment, except **money goes OUT**: the store is paying a supplier for CHARGE deliveries entered in **Purchase Entry**.

The example: the store pays **SAMPLE STEEL AND CEMENT SUPPLY** **₱4,500.00** by check for delivery **DR-1001**.

1. Open **Transaction → Payment ▸ Supplier**.
2. Click **SAMPLE STEEL AND CEMENT SUPPLY** on the left. Their unpaid deliveries show on the right.
3. Tick **DR-1001** (or press **Select all**), press **Add**, and click **Check** (or leave **Cash**).
4. Pick the store's **Bank**. Encoders and the admin can pick **+ Add new bank…** right in this list if it's a new store bank account.
5. Check the **Check Number** — it fills in by itself with the next number from that bank's checkbook (`000120`), and you can type over it if needed. Set **Check Date**, and type **OR Number** if the supplier gave a receipt (optional for suppliers). Press **Save**, then **Yes**.

![Paying a supplier delivery by check](img/l07-supplier.png)

**You should see:** *"Payment ID 12 saved: ₱4,500.00 from SAMPLE STEEL AND CEMENT SUPPLY."*

- **Checks you wrote to suppliers** due in the next 30 days show up on **Home → Check Issue** so you don't forget to fund the bank account.

## 5. Fix or delete a saved payment

**Where:** **Transaction → Edit/Delete Payment ▸ Customer** (or **Supplier**)

**An encoder or the admin does this.** A cashier doesn't see this page.

You typed the wrong amount, wrong OR number, wrong check number, or saved a payment by mistake.

1. Open **Transaction → Edit/Delete Payment ▸ Customer** (or **Supplier**).
2. Click the payment row you want to fix. Use **Search** at the top to find it by name, invoice number, OR number, or check number.
3. Type over the wrong box right away — no Edit button needed. Here **Amount** changes from `795.00` to `750`.
4. Press **Update**, then **Yes**. **Cancel** puts it back.

![Fixing the amount of a saved payment](img/l07-edit.png)

**You should see:** *"Successfully Updated"*.

- **One Payment ID paid two invoices?** Changing **Amount** changes only the invoice you clicked. Changing **Trandate**, **Mode of Payment**, **Bank**, **Check number**, **Check Date** or **O.R. No.** updates every invoice paid by that same Payment ID (the note above the boxes reminds you).
- **Delete a payment instead:** click the row (don't edit any box), then press **Delete** → **Yes**. You see *"Successfully Deleted: INV REF NO T0602 has its ₱795.00 to pay again."* — that invoice goes right back to unpaid.

## 6. Add or take off from a balance (Payment Adjustment)

**Where:** **Transaction → Payment Adjustment ▸ Customer** (or **Supplier**)

Sometimes what a customer owes — or what the store owes a supplier — needs to go **up** or **down** without making a fake invoice:
- **Add (+) · owes more** — late payment interest, a delivery fee, or an extra charge.
- **Subtract (−) · owes less** — a goodwill rebate, discount, or small write-off.

Everything is on **one page**: add, subtract, search past adjustments, and (for encoders and the admin) edit or delete them.

The example: adding **₱150.00** late interest to **SAMPLE BUILDERS**.

1. Open **Transaction → Payment Adjustment ▸ Customer** (or **Supplier** for the store's utang).
2. Pick **Add (+) · owes more** or **Subtract (−) · owes less**.
3. Type the customer's name and click it in the list. Right under the box you see **Balance now → after this** live (here **₱12,345.00 → ₱12,495.00**) so you can check the math before saving.
4. Fill in **Date**, **Inv No.** (any label for your own tracking, like `INT-1` or `LESS-1`), **Reason (Description)** (why the balance is changing, e.g. *Late interest*), and **Amount**.
5. Press **Save**, then **Yes**.

![Adding ₱150 late interest with live balance preview and saved adjustments on the right](img/l07-adjust.png)

**You should see:** *"Saved: +₱150.00 for SAMPLE BUILDERS (Inv No. INT-1)."* The new row appears in the list on the right right away.

- **Fix or delete a saved adjustment (encoder / admin):** find it in the **Search** box on the right and click the row. Its details fill the left side — type your fix and press **Update**, or press **Delete** → **Yes** to remove it. Press **+ New adjustment** to go back to adding a new one.
- **Customer or supplier not in the list?** Press **+ Add customer** (or **+ Add supplier**) right beside the name box.
