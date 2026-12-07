/**
 * The main menu, in the old back-office program's own words and order (Setup · Transaction ·
 * Monitoring · Report · Utility; see docs/OLD-SYSTEM.md). An item either opens one of our screens
 * or is not built yet (`soon`): it stays in its place, greyed, so staff find everything where they
 * always did and can see what is coming.
 */
import type { TxStart } from "../transactions/TransactionsScreen";


/** Where an item goes, and how the screen opens. */
export type Go =
  /** "sell" = our counter screen with item cards: parked (no menu opens it) until the owner wants it back. */
  | { screen: "home" | "sell" | "billing" | "salesView" | "reports" | "settings" | "stockMovement" | "guide" }
  | { screen: "products"; startNew?: boolean }
  | { screen: "party"; party: "customer" | "supplier" }
  | { screen: "invoiceControl" | "editSales" }
  | { screen: "setupList"; which: "bank_supplier" | "bank_customer" | "location" | "expense" }
  | { screen: "transactions"; start?: TxStart }
  | { screen: "about" };

export type MenuItem = {
  id: string;
  label: string;
  /** Not built yet: shown greyed with "Soon". */
  soon?: boolean;
  go?: Go;
  /** One line under the label: what our screen does, when it differs from the old one. */
  hint?: string;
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

export const MENUS: Menu[] = [
  {
    id: "setup",
    label: "Setup",
    key: "s",
    groups: [
      [soon("employee", "Employee")],
      [
        { id: "supplier", label: "Supplier", go: { screen: "party", party: "supplier" } },
        { id: "customer", label: "Customer", go: { screen: "party", party: "customer" } },
      ],
      [
        { id: "product-entry", label: "Product Entry", go: { screen: "products" }, hint: "Products, prices and stock" },
        { id: "bank-supplier", label: "Bank Name - Supplier", go: { screen: "setupList", which: "bank_supplier" } },
        { id: "bank-customer", label: "Bank Name - Customer", go: { screen: "setupList", which: "bank_customer" } },
        { id: "setup-location", label: "Setup Location", go: { screen: "setupList", which: "location" } },
        { id: "invoice-control", label: "Invoice Control", go: { screen: "invoiceControl" } },
        soon("update-description", "Update Description"),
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
          go: { screen: "transactions", start: { view: "expenses", add: "purchase" } },
          hint: "Stock bought from a supplier: adds it to stock",
        },
        soon("edit-purchase", "Edit/Delete Purchase"),
      ],
      [soon("payment", "Payment"), soon("edit-payment", "Edit/Delete Payment"), soon("payment-adjustment", "Payment Adjustment")],
      [
        { id: "delivery-in", label: "Stock Transfer - Delivery Item In", go: { screen: "products" }, hint: "Add stock to a product" },
        soon("item-out", "Stock Transfer - Item Out"),
        soon("edit-transfer", "Edit /Delete Stock Transfer"),
      ],
      [
        soon("sales-return", "Sales Return"),
        soon("edit-sales-return", "Edit Delete Sales Return"),
        soon("purchase-return", "Purchase Return"),
        soon("edit-purchase-return", "Edit Delete Purchase Return"),
      ],
      [{ id: "expense-entry", label: "Expense Entry", go: { screen: "transactions", start: { view: "expenses", add: "expense" } } }],
    ],
  },
  {
    id: "monitoring",
    label: "Monitoring",
    key: "m",
    groups: [
      [{ id: "stock-movement", label: "Stock Movement", go: { screen: "stockMovement" } }],
      [soon("ar-customer", "AR Ledger - Customer")],
      [soon("ar-supplier", "AR Ledger - Supplier")],
      [
        { id: "view-sales", label: "View Customer Sales Entry", go: { screen: "salesView" } },
        { id: "sales-per-item", label: "View Sales Per Item", go: { screen: "reports" }, hint: "Best sellers in Reports" },
        { id: "view-purchases", label: "View Supplier Purchase Entry", go: { screen: "transactions", start: { view: "expenses" } } },
      ],
      [soon("view-transfers", "View Stock Delivery / Stock Transfer")],
      [soon("paid-unpaid-customer", "View Paid and Unpaid"), soon("history-customer", "View History Customer Purchases")],
      [soon("paid-unpaid-supplier", "View Paid and Unpaid - Supplier"), soon("history-supplier", "View History Supplier Purchases")],
      [soon("view-sales-return", "View Sales Return"), soon("view-purchase-return", "View Purchase Return")],
      [
        soon("sales-agent", "View Customer Sales-Agent"),
        { id: "expense-by-description", label: "View Expense by Description", go: { screen: "transactions", start: { view: "expenses" } } },
      ],
      [soon("supplier-due", "View Supplier's DueDate")],
    ],
  },
  {
    id: "report",
    label: "Report",
    key: "r",
    groups: [
      [
        soon("collected-cheque", "Collected Cheque"),
        soon("statement", "Statement of Account"),
        soon("inventory-location", "Print Inventory by Location"),
        soon("master-list", "Print Inv. Master List"),
        { id: "daily-expense", label: "Print Daily Expense", go: { screen: "transactions", start: { view: "expenses" } } },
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
        soon("post-customer-balance", "Post Customer Balance"),
        soon("post-supplier-balance", "Post Supplier Balance"),
      ],
      [
        soon("forward-customer", "Forward Balance - Customer"),
        soon("forward-supplier", "Forward Balance - Supplier"),
        { id: "beg-inventory", label: "Post Beg. Inventory", go: { screen: "products" }, hint: "Edit a product to set its counted stock" },
        soon("update-pricelist", "Update Pricelist"),
        { id: "maintenance", label: "Maintenance", go: { screen: "settings" }, hint: "Store details, appearance, import" },
        soon("deleted-items", "View Deleted Items"),
        soon("deleted-item-individual", "View Deleted Item-individual"),
      ],
      [
        { id: "import", label: "Import from Old System", go: { screen: "settings" } },
        { id: "about", label: "About and Updates", go: { screen: "about" } },
      ],
    ],
  },
];

/** Every item that opens something, for the breadcrumb: screen → "Menu › Item". */
export function menuOf(itemId: string): { menu: Menu; item: MenuItem } | null {
  for (const menu of MENUS) {
    for (const group of menu.groups) {
      const item = group.find((i) => i.id === itemId);
      if (item) return { menu, item };
    }
  }
  return null;
}
