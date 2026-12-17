# Lesson 9: Expenses

Money that goes out of the cash drawer or bank for running the shop — fuel for the delivery truck, electricity, meals, supplies. Every peso taken out gets a **Voucher**, and if an employee brings back unspent change, you record it as **Cash Return** so the store's real expense is exact.

The example in this lesson: the driver gets **₱1,500.00** cash for **GASOLINE** and brings back **₱200.00** change — so the real expense is **₱1,300.00**.

Everyone can save a new **Expense Entry**. Recording **Cash Return**, deleting an expense, and printing the daily summary are for **an encoder or the admin**.

## 1. Record an expense (the Voucher)

**Where:** **Transaction → Expense Entry**

The driver needs **₱1,500.00** for fuel before leaving on a delivery.

1. Click **Transaction**, then **Expense Entry**. The boxes are open right away.
2. Type the voucher's **Ref. no.** (`V-0101`). Check **Transaction Date** (starts on today).
3. Choose **Expense for** (`GASOLINE`). Need a new kind of expense that isn't in the list yet? Pick **+ Add new expense…** at the bottom of the dropdown and add it right here — no trip to Setup.
4. Type who got the money in **Received by** (`SAMPLE DRIVER`). Names you used before appear as suggestions.
5. Type the **Amount** (`1500`). Leave **M O P** on **Cash**, and write a short note in **Particulars** (*Delivery truck fuel*, up to 254 characters).
6. Press **Save**, then **Yes**.

![Recording a ₱1,500 cash voucher for GASOLINE](img/l09-voucher.png)

**You should see:** *"Successfully Save: Ref. no. V-0101, GASOLINE, ₱1,500.00 received by SAMPLE DRIVER."* The boxes clear, ready for the next voucher.

- **Same Ref. no. twice?** Refused — each voucher has its own Ref. no.
- **Change your mind before saving?** Press **Cancel** → **Clear it**.
- **Where it shows up:** **Home** updates today's **Expenses**, and **Monitoring → View Expense by Description** lists expenses over any date range.

## 2. Paying an expense by check

**Where:** **Transaction → Expense Entry**

Use this when the store pays a bill (like electricity or rent) with a check instead of cash from the drawer.

1. Fill in **Ref. no.** (`V-0102`), **Expense for** (`ELECTRICITY`), **Received by**, and **Amount** (`3200`).
2. Click **Check** under **M O P**. The check boxes open right away (under **Cash**, they stay hidden).
3. Type the **Check no.** (`000125`) and set the **Check Date**.
4. Pick or type the store's **Bank** (`SAMPLE BANK`), type **Particulars**, then press **Save** → **Yes**.

![Paying an electricity bill by check](img/l09-check.png)

**You should see:** *"Successfully Save: Ref. no. V-0102, ELECTRICITY, ₱3,200.00 received by Sample Ana."*

- **Forgot the check number?** The box tells you: *"Type the Check no."*

## 3. Record change brought back (Cash Return) and print

**Where:** **Report → Print Daily Expense**

**An encoder or the admin does this.**

The driver comes back with **₱200.00** left over from the ₱1,500.00 gas money. Don't delete the voucher — record the **Cash Return** so both the ₱1,500.00 given out and the ₱200.00 returned stay on record.

1. Open **Report → Print Daily Expense**. Today's expenses are listed (for earlier days, change **Trandate** and press **Display**).
2. Click the **GASOLINE** row (`V-0101`).
3. Press **Edit**.

![Picking the GASOLINE expense in Print Daily Expense](img/l09-daily.png)

4. Type **200** in **Cash Return**. **Actual Expense** updates live to **₱1,300.00** (₱1,500.00 minus ₱200.00).
5. Press **Update**.

![Typing ₱200 in Cash Return so Actual Expense becomes ₱1,300](img/l09-return.png)

**You should see:** the row updates to **Cash Out 1,500.00**, **Cash Return 200.00**, **Actual Exp 1,300.00**, and **Total Expense** at the bottom drops by ₱200.00.

6. Press **Print** to print the **Summary of Daily Expense** for the day's cash count (or **Download CSV** for Excel).

- **Typed more than what was given out?** The box stops you: *"The Cash Return must be from ₱0.00 to ₱1,500.00."*
- **Saved a voucher by mistake?** Click the row and press **Delete** → confirm to remove it.
- **Check one kind of expense over a whole month?** Press **Select Description** here, or open **Monitoring → View Expense by Description**.
