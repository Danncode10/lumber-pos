/**
 * The main menu, in the old back-office program's own words and order (Setup · Transaction ·
 * Monitoring · Report · Utility; see docs/OLD-SYSTEM.md). An item either opens one of our screens
 * or is not built yet (`soon`): it stays in its place, greyed, so staff find everything where they
 * always did and can see what is coming.
 */
import { RANK, type Level } from "../../lib/api";
import type { ViewId } from "../views/configs";
import type { TxStart } from "../transactions/TransactionsScreen";


/** Where an item goes, and how the screen opens. */
export type Go =
  /** "sell" = our counter screen with item cards: parked (no menu opens it) until the owner wants it back. */
  | { screen: "home" | "sell" | "billing" | "salesView" | "reports" | "settings" | "stockMovement" | "guide" }
  /** Monitoring → View Customer Sales-Agent (8.4): View Customer Sales Entry by SALES AGENT or ENCODER. */
  | { screen: "salesAgent" }
  /** Utility → View Deleted Item-individual: Stock Movement of hidden items. */
  | { screen: "stockMovement"; deleted: true }
  | { screen: "products"; startNew?: boolean }
  | { screen: "party"; party: "customer" | "supplier" }
  | { screen: "invoiceControl" | "editSales" | "purchase" | "editPurchase" | "editTransfer" | "salesReturn" | "editSalesReturn" | "purchaseReturn" | "editPurchaseReturn" | "voucher" }
  | { screen: "transfer"; direction: "in" | "out" }
  | { screen: "payment" | "editPayment" | "editAdjust" | "arLedger"; party: "customer" | "supplier" }
  | { screen: "adjust"; party: "customer" | "supplier"; kind?: "plus" | "minus" }
  | { screen: "setupList"; which: "bank_supplier" | "bank_customer" | "location" | "expense" }
  | { screen: "transactions"; start?: TxStart }
  | { screen: "view"; view: ViewId }
  /** Report → Print Inventory by Location (masterList false) / Print Inv. Master List (true). */
  | { screen: "invPrint"; masterList: boolean }
  /** Report → Statement of Account - Customer. */
  | { screen: "statement" }
  /** Transaction → Utang (Charge): who owes, and Mark as paid. */
  | { screen: "charges" }
  | { screen: "activity" }
  /** Utility → Post Customer / Supplier Balance. */
  | { screen: "postBalance"; party: "customer" | "supplier" }
  /** Utility → Post Beg. Inventory. */
  | { screen: "begInventory" }
  /** Utility → Update Pricelist (their Setup Price List). */
  | { screen: "priceList" }
  | { screen: "about" }
  /** Setup → Employee (their Username Entry), admin only. */
  | { screen: "users" }
  /** Utility → Connected Devices (8.2), admin only. */
  | { screen: "devices" }
  /** Utility → Exit (F12): asks, then closes the program. */
  | { screen: "exit" };

export type MenuItem = {
  id: string;
  label: string;
  /** Not built yet: shown greyed with "Soon". */
  soon?: boolean;
  go?: Go;
  /** One line under the label: what our screen does, when it differs from the old one. */
  hint?: string;
  /** The key shown at the right (their "Exit (F12)"). */
  shortcut?: string;
  /** A submenu (▸ in the old program), e.g. Payment ▸ Customer / Supplier. */
  items?: MenuItem[];
};

export type Menu = {
  id: string;
  label: string;
  /** Alt + this letter opens the menu (as in the old program). */
  key: string;
  /** Items in groups; a line separates groups. */
  groups: MenuItem[][];
};

const soon = (id: string, label: string): MenuItem => ({ id, label, soon: true });

/**
 * The level an item needs (8.1), like their three menus: missing here = every staff who logs on (their shortest
 * menu). Items above the staff's level are not in their menu. The backend checks every action again
 * (`domain/access.rs`).
 */
export const LEVEL_OF: Record<string, Level> = {
  employee: "admin",
  maintenance: "admin",
  import: "admin",
  "activity-log": "admin",
  "connected-devices": "admin",
  // Daily, monthly and yearly sales totals: the admin only (owner, 2026-12-18).
  "sales-reports": "admin",
  "post-customer-balance": "admin",
  "post-supplier-balance": "admin",
  "forward-customer": "admin",
  "forward-supplier": "admin",
  "beg-inventory": "admin",
  "update-pricelist": "admin",
  "bank-supplier": "encoder",
  "bank-customer": "encoder",
  "expense-description": "encoder",
  "edit-sales": "encoder",
  "edit-purchase": "encoder",
  "edit-payment-customer": "encoder",
  "edit-payment-supplier": "encoder",
  "sales-return": "encoder",
  "purchase-return": "encoder",
  "edit-transfer": "encoder",
  "edit-sales-return": "encoder",
  "edit-purchase-return": "encoder",
  "paid-unpaid": "encoder",
  "returns-transfers": "encoder",
  "collected-cheque": "encoder",
  "daily-expense": "encoder",
  "new-item": "encoder",
  "deleted-items": "encoder",
  "deleted-item-individual": "encoder",
};

/** The menus as staff at `level` see them: items above their level left out, empty groups too (their menus). */
export function menusFor(level: Level): Menu[] {
  const keep = (items: MenuItem[]): MenuItem[] =>
    items.filter((i) => allowed(i, level)).map((i) => (i.items ? { ...i, items: keep(i.items) } : i));
  return MENUS.map((m) => ({ ...m, groups: m.groups.map(keep).filter((g) => g.length > 0) }));
}

/** May staff at `level` see this item? A submenu shows when any of its items may. */
export function allowed(item: MenuItem, level: Level): boolean {
  if (item.items) return item.items.some((i) => allowed(i, level));
  const need = LEVEL_OF[item.id] ?? "cashier";
  return RANK[level] >= RANK[need];
}

export const MENUS: Menu[] = [
  {
    id: "setup",
    label: "Setup",
    key: "s",
    groups: [
      [{ id: "employee", label: "Employee", go: { screen: "users" } }],
      [
        { id: "supplier", label: "Supplier", go: { screen: "party", party: "supplier" } },
        { id: "customer", label: "Customer", go: { screen: "party", party: "customer" } },
      ],
      [
        { id: "product-entry", label: "Product Entry", go: { screen: "products" }, hint: "Products, prices and stock" },
        { id: "bank-supplier", label: "Bank Name - Supplier", go: { screen: "setupList", which: "bank_supplier" }, hint: "Our banks, for checks we write" },
        { id: "bank-customer", label: "Bank Name - Customer", go: { screen: "setupList", which: "bank_customer" }, hint: "Customers' banks, for checks we receive" },
        { id: "setup-location", label: "Setup Location", go: { screen: "setupList", which: "location" } },
        { id: "invoice-control", label: "Invoice Control", go: { screen: "invoiceControl" } },
        { id: "expense-description", label: "Expense Description", go: { screen: "setupList", which: "expense" } },
      ],
    ],
  },
  {
    id: "transaction",
    label: "Transaction",
    key: "t",
    groups: [
      [
        { id: "sales-entry", label: "Customer Sales Entry", go: { screen: "billing" } },
        { id: "edit-sales", label: "Edit/Delete Cust. Sales Entry", go: { screen: "editSales" } },
      ],
      [
        {
          id: "purchase-entry",
          label: "Purchase Entry",
          go: { screen: "purchase" },
        },
        { id: "edit-purchase", label: "Edit/Delete Purchase", go: { screen: "editPurchase" } },
      ],
      [
        { id: "charges", label: "Utang (Charge)", hint: "Who still owes, and mark it paid", go: { screen: "charges" } },
        {
          id: "payment",
          label: "Payment",
          items: [
            { id: "payment-customer", label: "Customer", hint: "Pay one or many invoices at once, oldest first", go: { screen: "payment", party: "customer" } },
            { id: "payment-supplier", label: "Supplier", hint: "Pay supplier deliveries, oldest first", go: { screen: "payment", party: "supplier" } },
          ],
        },
        {
          id: "edit-payment",
          label: "Edit/Delete Payment",
          items: [
            { id: "edit-payment-customer", label: "Customer", go: { screen: "editPayment", party: "customer" } },
            { id: "edit-payment-supplier", label: "Supplier", go: { screen: "editPayment", party: "supplier" } },
          ],
        },
        {
          id: "payment-adjustment",
          label: "Payment Adjustment",
          items: [
            { id: "adjust-customer", label: "Customer", hint: "Add (+), subtract (−), edit or delete", go: { screen: "adjust", party: "customer" } },
            { id: "adjust-supplier", label: "Supplier", hint: "Add (+), subtract (−), edit or delete", go: { screen: "adjust", party: "supplier" } },
          ],
        },
      ],
      [
        { id: "delivery-in", label: "Stock Transfer - Delivery Item In", hint: "Add items into stock (no bill)", go: { screen: "transfer", direction: "in" } },
        { id: "item-out", label: "Stock Transfer - Item Out", hint: "Take items out (display, loss, shop use)", go: { screen: "transfer", direction: "out" } },
        { id: "edit-transfer", label: "Edit/Delete Stock Transfer", hint: "Fix or delete a saved Item In or Item Out", go: { screen: "editTransfer" } },
      ],
      [
        { id: "sales-return", label: "Sales Return", hint: "Customer returns items", go: { screen: "salesReturn" } },
        { id: "edit-sales-return", label: "Edit/Delete Sales Return", go: { screen: "editSalesReturn" } },
        { id: "purchase-return", label: "Purchase Return", hint: "Send items back to supplier", go: { screen: "purchaseReturn" } },
        { id: "edit-purchase-return", label: "Edit/Delete Purchase Return", go: { screen: "editPurchaseReturn" } },
      ],
      [{ id: "expense-entry", label: "Expense Entry", hint: "Cash or check paid out (voucher)", go: { screen: "voucher" } }],
    ],
  },
  {
    id: "monitoring",
    label: "Monitoring",
    key: "m",
    groups: [
      [
        { id: "stock-movement", label: "Stock Movement", hint: "Full stock history and graph for one item", go: { screen: "stockMovement" } },
        { id: "ar-ledger", label: "AR Ledger", hint: "Running balance per customer or supplier", go: { screen: "arLedger", party: "customer" } },
      ],
      [
        { id: "view-sales", label: "Customer Sales", hint: "All sales, by item, Insights, by customer & agent", go: { screen: "salesView" } },
        { id: "view-purchases", label: "Supplier Purchases", hint: "Deliveries by item, by delivery & Insights", go: { screen: "view", view: "supplierPurchases" } },
      ],
      [
        { id: "paid-unpaid", label: "Paid & Unpaid", hint: "Customer & supplier utang, bills due & checks", go: { screen: "view", view: "paidUnpaid" } },
        { id: "returns-transfers", label: "Returns & Transfers", hint: "Sales returns, purchase returns & stock transfers", go: { screen: "view", view: "returnsTransfers" } },
      ],
    ],
  },
  {
    id: "report",
    label: "Report",
    key: "r",
    groups: [
      [
        { id: "collected-cheque", label: "Collected Cheque", hint: "Checks received from customers (incl. PDC)", go: { screen: "view", view: "collectedCheque" } },
        { id: "statement", label: "Statement of Account", hint: "Printable billing statement for a customer", go: { screen: "statement" } },
        { id: "inventory-location", label: "Print Inventory by Location", hint: "Count sheet per shelf (no prices)", go: { screen: "invPrint", masterList: false } },
        { id: "master-list", label: "Print Inv. Master List", hint: "Stock list with prices and total value", go: { screen: "invPrint", masterList: true } },
        { id: "daily-expense", label: "Print Daily Expense", hint: "Daily expenses, plus cash returned", go: { screen: "view", view: "dailyExpense" } },
      ],
      [{ id: "sales-reports", label: "Sales Summary and Charts", go: { screen: "reports" }, hint: "Daily, monthly and yearly sales" }],
    ],
  },
  {
    id: "utility",
    label: "Utility",
    key: "u",
    groups: [
      [
        { id: "new-item", label: "New Item", go: { screen: "products", startNew: true } },
        { id: "post-customer-balance", label: "Post Customer Balance", hint: "Set starting balance owed before this app", go: { screen: "postBalance", party: "customer" } },
        { id: "post-supplier-balance", label: "Post Supplier Balance", hint: "Set starting balance owed to a supplier", go: { screen: "postBalance", party: "supplier" } },
      ],
      [
        soon("forward-customer", "Forward Balance - Customer"),
        soon("forward-supplier", "Forward Balance - Supplier"),
        { id: "beg-inventory", label: "Post Beg. Inventory", hint: "Set stock counts for many items at once", go: { screen: "begInventory" } },
        { id: "update-pricelist", label: "Update Pricelist", hint: "Change prices of many items at once", go: { screen: "priceList" } },
        { id: "maintenance", label: "Maintenance", go: { screen: "settings" }, hint: "Store details, appearance, import" },
        { id: "deleted-items", label: "View Deleted Items", go: { screen: "view", view: "deletedItems" } },
        { id: "deleted-item-individual", label: "View Deleted Item-individual", go: { screen: "stockMovement", deleted: true } },
        { id: "activity-log", label: "Activity Log", go: { screen: "activity" }, hint: "Who did what and when (admin)" },
        { id: "connected-devices", label: "Connected Devices", go: { screen: "devices" }, hint: "Tablets on the shop Wi-Fi (admin)" },
      ],
      [
        { id: "import", label: "Import from Old System", go: { screen: "settings" } },
        { id: "about", label: "About and Updates", go: { screen: "about" } },
      ],
      [{ id: "exit", label: "Exit", shortcut: "F12", go: { screen: "exit" } }],
    ],
  },
];

/** Every item that opens something, for the breadcrumb: screen → "Menu › Item". */
/** Every item of a menu, submenu items too, each with its path ("Payment ▸ Customer"). */
export function itemsOf(menu: Menu): { item: MenuItem; path: string }[] {
  const out: { item: MenuItem; path: string }[] = [];
  const walk = (items: MenuItem[], prefix: string) => {
    for (const item of items) {
      const path = prefix ? `${prefix} ▸ ${item.label}` : item.label;
      out.push({ item, path });
      if (item.items) walk(item.items, path);
    }
  };
  walk(menu.groups.flat(), "");
  return out;
}

export function menuOf(itemId: string): { menu: Menu; item: MenuItem; path: string } | null {
  for (const menu of MENUS) {
    const found = itemsOf(menu).find((x) => x.item.id === itemId);
    if (found) return { menu, item: found.item, path: found.path };
  }
  return null;
}
