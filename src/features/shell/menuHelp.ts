/**
 * Plain-English explanations for every menu and screen (the user, 2026-12-17).
 * The old FoxPro menu names stay so long-time staff feel at home; hovering the "i" icon shows what each
 * one actually means in normal human words, with a small peso example where it helps.
 */

export type MenuHelp = {
  /** Short plain-English name for what this really is. */
  title: string;
  /** Normal-human explanation (1–2 sentences). */
  text: string;
  /** Optional quick peso or real-life example. */
  example?: string;
};

export const MENU_HELP: Record<string, MenuHelp> = {
  // ── Top menus ──────────────────────────────────────────────────────────────
  setup: {
    title: "Your lists & store setup",
    text: "The master lists the rest of the app uses: items, prices, customers, suppliers, staff accounts, shelves, banks, and invoice pads.",
  },
  transaction: {
    title: "Daily work (money & stock moving)",
    text: "Everything that happens day to day: selling to customers, receiving deliveries, recording payments (utang), returns, stock moves, and expenses.",
  },
  monitoring: {
    title: "Look up history & balances",
    text: "Read-only lists to check what happened: where stock went, who owes what, past sales, past deliveries, returns, and expenses.",
  },
  report: {
    title: "Printable reports & summaries",
    text: "Print statements of account, shelf count sheets, master inventory lists, collected checks, daily expenses, and sales charts.",
  },
  utility: {
    title: "Admin tools & bulk updates",
    text: "Bulk stock counts, bulk price updates, starting balances, deleted items, Activity Log, and connecting tablets on the shop Wi-Fi.",
  },

  // ── Setup menu ─────────────────────────────────────────────────────────────
  employee: {
    title: "Staff logins & permissions",
    text: "Add or edit who can log in to this program, change passwords, and set their level (Cashier, Encoder, or Admin).",
  },
  supplier: {
    title: "People the shop buys stock from",
    text: "Your list of hardware/lumber suppliers, their contact info, and how much the shop still owes each one.",
  },
  customer: {
    title: "People who buy from the shop",
    text: "Your list of customers, their credit limit (max utang allowed), how much they owe now (Avail. Balance), and post-dated checks.",
  },
  "product-entry": {
    title: "Master list of items, prices & stock",
    text: "Add, edit, or hide products, set their Cash / Credit / Cost prices, shelf location (Stante), and fix uncounted (NaN) stock.",
  },
  "bank-supplier": {
    title: "The shop's own banks (checks YOU write)",
    text: "Your store's own bank accounts / checkbooks used when paying suppliers by check. Tracks the next check number automatically.",
    example: "Example: you write a check from your BDO checkbook (#000120) to pay a cement supplier.",
  },
  "bank-customer": {
    title: "Customers' banks (checks THEY give you)",
    text: "List of bank names that appear on checks customers hand you when paying their utang.",
    example: "Example: a contractor pays with a Metrobank check — Metrobank goes in this list.",
  },
  "setup-location": {
    title: "Shelves & storage areas (Stante)",
    text: "Names of shelves, racks, or yard areas where items are stored, so staff can find items and print shelf count sheets.",
    example: "Example: FRONT001, RACK2, YARD.",
  },
  "invoice-control": {
    title: "Paper invoice pad numbers",
    text: "Register the printed number ranges on your physical paper invoice pads so the app warns you if someone mistypes an INV REF NO.",
    example: "Example: Booklet #12 covers invoice numbers 551 to 600.",
  },
  "update-description": {
    title: "Bulk rename items (coming soon)",
    text: "Not built yet. Rename items one at a time in Setup → Product Entry.",
  },
  "expense-description": {
    title: "Categories of store expenses",
    text: "The list of reasons the shop spends cash (e.g. GASOLINE, ELECTRICITY, MEALS) shown in Expense Entry.",
  },

  // ── Transaction menu ───────────────────────────────────────────────────────
  "sales-entry": {
    title: "Sell to a customer (ring up an invoice)",
    text: "Record a sale — either paid right now (CASH: cash, GCash, bank, check) or pay later (CHARGE / utang). Stock goes DOWN automatically.",
    example: "Example: 4 bags of cement at ₱265 = ₱1,060. Pick CASH if paid now, or CHARGE (30 Days) if utang.",
  },
  "edit-sales": {
    title: "Fix or delete a saved customer invoice",
    text: "Change a wrong quantity, price, date, customer, CASH/CHARGE, or Sales Agent — or fix dates / delete many invoices at once. Stock & balance adjust automatically.",
  },
  "purchase-entry": {
    title: "Stock coming in from a supplier",
    text: "Record a delivery the shop bought from a supplier. Stock goes UP automatically, and you can update your selling price at the same time.",
    example: "Example: supplier delivers 20 bags of cement at ₱250 (₱5,000). CASH = paid now; CHARGE = shop pays later.",
  },
  "edit-purchase": {
    title: "Fix or delete a saved supplier delivery",
    text: "Correct a wrong quantity, cost, date, supplier, or CASH/CHARGE on a past delivery — or change dates / delete many at once. Stock follows.",
  },
  charges: {
    title: "Utang list (who still owes the shop)",
    text: "See every unpaid or late customer CHARGE invoice in one simple list, and click 'Mark as paid' to record a full or partial payment on ONE invoice.",
    example: "Need to apply one ₱1,000 payment across 2 or 3 invoices at once? Use Payment ▸ Customer instead.",
  },
  payment: {
    title: "Record utang payments (one or many invoices)",
    text: "Pay off one or several CHARGE (utang) invoices at once, oldest first — either Customer paying you (money IN) or Shop paying a Supplier (money OUT).",
  },
  "payment-customer": {
    title: "Customer pays their utang (money IN)",
    text: "Use this when a customer pays toward one OR several unpaid CHARGE invoices at once (cash or check / PDC). Applies to the oldest invoice first.",
    example: "Example: customer owes ₱795 + ₱340 and pays ₱1,000 → pays off the ₱795 invoice and puts ₱205 toward the second (₱135 left).",
  },
  "payment-supplier": {
    title: "Shop pays a supplier (your utang — money OUT)",
    text: "Use this when the shop pays a supplier for unpaid CHARGE deliveries from Purchase Entry (cash or check from your checkbook).",
    example: "Example: you received ₱4,500 of cement on 30-day terms; record your cash or check payment to that supplier here.",
  },
  "edit-payment": {
    title: "Fix or delete a saved payment",
    text: "Made a mistake on a payment amount, date, OR number, or check? Fix it or delete it here so the invoice balance updates.",
  },
  "edit-payment-customer": {
    title: "Fix or delete a customer payment",
    text: "Edit the amount, date, OR number, or check details of a payment a customer made — or delete it to put the balance back as unpaid.",
  },
  "edit-payment-supplier": {
    title: "Fix or delete a supplier payment",
    text: "Edit or delete a payment the shop made to a supplier. Deleting it makes that supplier delivery unpaid again.",
  },
  "payment-adjustment": {
    title: "Manually add or subtract from a balance",
    text: "Adjust what a customer owes you (or what you owe a supplier) WITHOUT making a new invoice — like late interest (+) or a goodwill discount (−).",
  },
  "adjust-customer": {
    title: "Adjust a customer's utang balance",
    text: "Add extra charges (+) or take money off (−) a customer's running balance without touching individual invoices.",
  },
  "adjust-customer-plus": {
    title: "Customer owes MORE (+)",
    text: "Adds an amount to what a customer owes (like late interest, delivery fee, or bounced-check penalty).",
    example: "Example: add ₱150 late interest → customer's balance goes UP by ₱150.",
  },
  "adjust-customer-minus": {
    title: "Customer owes LESS (−)",
    text: "Subtracts an amount from what a customer owes (like a special discount, rounding off, or write-off).",
    example: "Example: forgive ₱50 on a balance → customer's balance goes DOWN by ₱50.",
  },
  "adjust-customer-edit": {
    title: "Fix or delete a customer adjustment",
    text: "Edit the date, amount, description, or Less/Plus type of a saved customer balance adjustment, or delete it.",
  },
  "adjust-supplier": {
    title: "Adjust what the shop owes a supplier",
    text: "Add (+) or subtract (−) from the balance the shop owes a supplier without creating a delivery.",
  },
  "adjust-supplier-plus": {
    title: "Shop owes supplier MORE (+)",
    text: "Adds an amount to what the shop owes a supplier (e.g. extra delivery fee or late charge).",
  },
  "adjust-supplier-minus": {
    title: "Shop owes supplier LESS (−)",
    text: "Subtracts an amount from what the shop owes a supplier (e.g. supplier rebate or price credit).",
  },
  "adjust-supplier-edit": {
    title: "Fix or delete a supplier adjustment",
    text: "Edit or delete a saved supplier balance adjustment.",
  },
  "delivery-in": {
    title: "Move items INTO stock (no bill / no payment)",
    text: "Adds items to Stock on Hand WITHOUT creating a supplier purchase bill (Stock goes UP, ₱0 owed).",
    example: "Example: moving cement from a separate warehouse into the store, or adding repacked items.",
  },
  "item-out": {
    title: "Take items OUT of stock (not a sale)",
    text: "Removes items from Stock on Hand when nobody bought them (Stock goes DOWN).",
    example: "Example: broken/damaged bags, items used for shop repairs, or moved to display.",
  },
  "edit-transfer": {
    title: "Fix or delete a stock transfer (In or Out)",
    text: "Find a saved DLR… (In) or STK… (Out) stock transfer to fix its quantity, date, or reason, or delete it. Stock follows.",
  },
  "sales-return": {
    title: "Customer returns items they bought",
    text: "Pick the customer's invoice and what they brought back. Stock goes UP and what they owe goes DOWN (or shows the refund for cash sales).",
    example: "Example: customer returns 1 of 4 bags of cement (₱265) → +1 bag in stock, ₱265 off their bill.",
  },
  "edit-sales-return": {
    title: "Fix or delete a saved customer return",
    text: "Look up an SRT… return (or the invoice number) to fix returned quantity/price or delete it.",
  },
  "purchase-return": {
    title: "Shop sends items back to a supplier",
    text: "Pick the supplier's delivery and what you're returning. Stock goes DOWN and what the shop owes that supplier goes DOWN.",
    example: "Example: 2 damaged bags sent back to supplier → −2 bags in stock, ₱500 off what you owe them.",
  },
  "edit-purchase-return": {
    title: "Fix or delete a saved supplier return",
    text: "Look up a PRT… return (or delivery number) to fix or delete it.",
  },
  "expense-entry": {
    title: "Record store spending (cash/check voucher)",
    text: "Log money paid out for running the shop — fuel, snacks, electric bill, driver allowance — with who received it and why.",
    example: "Example: ₱500 cash given to the driver for GASOLINE. If they bring back ₱80 change, record Cash Return in Report → Print Daily Expense.",
  },

  // ── Monitoring menu ────────────────────────────────────────────────────────
  "stock-movement": {
    title: "Complete history of one item's stock",
    text: "See every single time an item went IN or OUT (sales, deliveries, counts, returns, transfers), who did it, running stock balance, and a graph.",
  },
  "ar-customer": {
    title: "One customer's full utang history (ledger)",
    text: "Running tally for one customer: every CHARGE sale (Debit = owes more), payment & return (Credit = owes less), and current Avail. Balance.",
  },
  "ar-supplier": {
    title: "One supplier's full history (what shop owes)",
    text: "Running tally for one supplier: every CHARGE delivery (Debit = shop owes more), payments & returns (Credit = shop owes less), and balance left.",
  },
  "view-sales": {
    title: "Every item sold by day, month, or year",
    text: "List of every individual line sold with Cash, Credit, Cost, Profit, Mode of Payment, and Ref No. Click any row to view its sales slip.",
  },
  "sales-per-item": {
    title: "Sales filtered by product",
    text: "See how much of each item was sold in a date range, or pick one specific product to see all its sales.",
  },
  "view-purchases": {
    title: "List of supplier deliveries received",
    text: "Look up all items received from suppliers in a date range, filter by one supplier, and export to CSV.",
  },
  "view-transfers": {
    title: "List of stock transfers (In & Out)",
    text: "Look up all non-sale stock moves (Delivery Item In and Item Out) with dates and reasons.",
  },
  "paid-unpaid-customer": {
    title: "Customer invoices: Paid vs Unpaid",
    text: "Check which customer CHARGE invoices in a date range are already fully PAID and which are still UNPAID.",
  },
  "history-customer": {
    title: "Summary of a customer's purchases",
    text: "Total invoices and payments per customer over any date range.",
  },
  "paid-unpaid-supplier": {
    title: "Supplier bills: Paid vs Unpaid",
    text: "Check which supplier CHARGE deliveries are already PAID and which the shop still needs to pay.",
  },
  "history-supplier": {
    title: "Summary of deliveries from suppliers",
    text: "Total deliveries and payments per supplier over any date range.",
  },
  "view-sales-return": {
    title: "List of customer returns",
    text: "See all items customers returned in a date range, with reasons and amounts.",
  },
  "view-purchase-return": {
    title: "List of supplier returns",
    text: "See all items the shop returned to suppliers in a date range.",
  },
  "sales-agent": {
    title: "Sales by staff / Sales Agent",
    text: "Filter sales lines by which staff member brought the sale (SALES AGENT) or typed it in (ENCODER).",
  },
  "expense-by-description": {
    title: "Store expenses grouped by category",
    text: "See how much the shop spent on GASOLINE, MEALS, ELECTRICITY, etc. in any date range.",
  },
  "supplier-due": {
    title: "Upcoming supplier bills due soon",
    text: "See which unpaid supplier CHARGE deliveries are coming due (or overdue) so you know who to pay next.",
  },

  // ── Report menu ────────────────────────────────────────────────────────────
  "collected-cheque": {
    title: "Checks received from customers (incl. PDC)",
    text: "List of customer checks collected, filterable by date received, check date (when it can be deposited), or due date. Printable.",
  },
  statement: {
    title: "Printable billing statement for a customer",
    text: "Build and print an official Statement of Account listing a customer's unpaid invoices and total 'PLEASE PAY THE AMOUNT OF' for them to sign.",
  },
  "inventory-location": {
    title: "Printable shelf count sheet (no prices)",
    text: "Print a list of items on a shelf (Stante) with quantities — no prices — to hand to staff counting stock in the store.",
  },
  "master-list": {
    title: "Printable full stock list WITH prices & value",
    text: "Print your inventory per shelf (or whole store) including each item's price and the total peso value of stock on hand.",
  },
  "daily-expense": {
    title: "Daily expenses + record Cash Return (change)",
    text: "View and print daily expenses. Also click an expense → Edit to record 'Cash Return' (unspent change an employee brought back).",
    example: "Example: gave driver ₱500 for gas, they spent ₱420 and returned ₱80 → enter Cash Return ₱80 here.",
  },
  "sales-reports": {
    title: "Sales dashboard & charts",
    text: "High-level totals, discounts given, best sellers, sales by category, and cash flow charts by day, month, or year.",
  },

  // ── Utility menu ───────────────────────────────────────────────────────────
  "new-item": {
    title: "Quick shortcut to add a new product",
    text: "Opens Product Entry straight into the 'Add new item' form.",
  },
  "post-customer-balance": {
    title: "Set customers' starting utang (before this app)",
    text: "One-time setup (admin): enter how much customers already owed from before switching to this program. Use minus (e.g. -300) if they paid ahead.",
  },
  "post-supplier-balance": {
    title: "Set suppliers' starting balance (before this app)",
    text: "One-time setup (admin): enter how much the shop already owed suppliers before switching to this program.",
  },
  "forward-customer": {
    title: "Carry balance to next year (coming soon)",
    text: "Not built yet. Balances already carry forward automatically.",
  },
  "forward-supplier": {
    title: "Carry supplier balance forward (coming soon)",
    text: "Not built yet. Balances already carry forward automatically.",
  },
  "beg-inventory": {
    title: "Update stock counts for many items at once",
    text: "Admin tool after a physical inventory count: pick a shelf, enter the real counts for many items, and Post them all in one go.",
  },
  "update-pricelist": {
    title: "Change prices for many items at once",
    text: "Admin tool when supplier prices go up: update Base, Retail, 30 Days, 60 Days, and Wholesale prices for many items at once (old sales stay untouched).",
  },
  maintenance: {
    title: "App settings & tools",
    text: "Opens Settings: store name/address, light/dark theme, backup export, send data to developer, and Stock on Hand check.",
  },
  "deleted-items": {
    title: "See deleted sale lines & hidden products",
    text: "Audit screen to see sale items that were deleted from invoices, or products hidden from active lists.",
  },
  "deleted-item-individual": {
    title: "Stock history of a hidden/deleted item",
    text: "Like Stock Movement, but specifically for items that were hidden in Product Entry.",
  },
  "activity-log": {
    title: "Audit trail: who did what and when (admin)",
    text: "Every login, add, edit, price change, and delete by every staff member. Click any line to see exact Before → After details.",
  },
  "connected-devices": {
    title: "Let tablets/phones sell on the shop Wi-Fi",
    text: "Turn on tablet selling over local Wi-Fi (no internet needed), see the address to open in Safari/Chrome, and disconnect devices.",
  },
  import: {
    title: "Import data from the old FoxPro system",
    text: "One-time import into an empty database from the exported old-system text files.",
  },
  about: {
    title: "Version & software updates",
    text: "Check which version of Lumber POS you are running and download updates.",
  },
  exit: {
    title: "Close Lumber POS (F12)",
    text: "Safely close the program (asks first so you don't lose unsaved work).",
  },
};
