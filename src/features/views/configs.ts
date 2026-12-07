import { partiesApi, productsApi, setupListsApi, type Party } from "../../lib/api";
import type { Choice, ViewConfig } from "./ViewScreen";

const products = async (query: string): Promise<Choice[]> =>
  (await productsApi.list({ query, limit: 50, includeInactive: true })).items.map((p) => ({ value: String(p.id), label: `${p.name} (${p.sku})` }));
const parties = (party: Party) => async (query: string): Promise<Choice[]> =>
  (await partiesApi.list(party, query, 0, 50)).items.map((p) => ({ value: String(p.id), label: p.name }));
const expenses = async (query: string): Promise<Choice[]> => (await setupListsApi.list("expense", query, 0, 200)).items.map((e) => ({ value: e.name, label: e.name }));

const byDate = { sort: "date", label: "Display" } as const;
const byDesc = { sort: "description", label: "Display by Description" } as const;

/** Monitoring's View screens, by menu item. */
export const VIEWS = {
  supplierPurchases: {
    title: "View Supplier Delivery Entry",
    kinds: [{ kind: "supplierPurchases", label: "Deliveries" }],
    sorts: [byDate, byDesc],
    empty: "No supplier deliveries",
    start: "month",
  },
  salesPerItem: {
    title: "View Sales Per Item",
    kinds: [{ kind: "salesPerItem", label: "Sales" }],
    sorts: [byDate],
    filter: { button: "Select Description", title: "Select Description", search: products },
    empty: "No sales",
    start: "month",
  },
  transfers: {
    title: "View Stock Delivery / Transfer Entry",
    kinds: [{ kind: "transfers", label: "Transfers" }],
    sorts: [byDate, byDesc, { sort: "ref", label: "Display by Refno" }],
    empty: "No stock deliveries or transfers",
    start: "month",
  },
  salesReturns: {
    title: "View Sales Return",
    kinds: [{ kind: "salesReturns", label: "Returns" }],
    sorts: [byDate, byDesc],
    empty: "No sales returns",
    start: "month",
  },
  purchaseReturns: {
    title: "View Purchase Return",
    kinds: [{ kind: "purchaseReturns", label: "Returns" }],
    sorts: [byDate, byDesc],
    empty: "No purchase returns",
    start: "month",
  },
  expenseByDescription: {
    title: "View Expense Description",
    kinds: [{ kind: "expenseByDescription", label: "Expenses" }],
    sorts: [byDate, byDesc],
    filter: { button: "Select Description", title: "Select Description", search: expenses },
    empty: "No expenses",
    start: "month",
  },
  supplierDue: {
    title: "View Supplier Due Date",
    kinds: [
      { kind: "supplierDue", label: "Due Date" },
      { kind: "supplierChecks", label: "Date Issue" },
    ],
    sorts: [byDate, { sort: "description", label: "Display by Supplier" }],
    empty: "Nothing due",
    start: "month",
    ahead: 30,
  },
  paidUnpaidCustomer: {
    title: "View Paid unpaid Invoice",
    kinds: [
      { kind: "unpaidCustomer", label: "UNPAID" },
      { kind: "paidCustomer", label: "PAID" },
    ],
    sorts: [
      { sort: "date", label: "by Date" },
      { sort: "ref", label: "by Invref" },
    ],
    empty: "No CHARGE invoices",
    start: "month",
  },
  paidUnpaidSupplier: {
    title: "View Paid unpaid Invoice Supplier",
    kinds: [
      { kind: "unpaidSupplier", label: "UNPAID" },
      { kind: "paidSupplier", label: "PAID" },
    ],
    sorts: [
      { sort: "date", label: "by Date" },
      { sort: "ref", label: "by Invref" },
    ],
    empty: "No CHARGE deliveries",
    start: "month",
  },
  historyCustomer: {
    title: "History of Customer Sales Summary",
    kinds: [
      { kind: "historyCustomer", label: "Display Purchase Entry" },
      { kind: "historyCustomerItems", label: "Display Purchase item Entry" },
    ],
    sorts: [byDate, byDesc],
    filter: { button: "SELECT CUSTOMER", title: "SELECT CUSTOMER", search: parties("customer") },
    empty: "No purchases",
    start: "month",
  },
  historySupplier: {
    title: "History of Suppliers Purchases Summary",
    kinds: [
      { kind: "historySupplier", label: "Display Purchase Entry" },
      { kind: "historySupplierItems", label: "Display Purchase item Entry" },
    ],
    sorts: [byDate, byDesc],
    filter: { button: "SELECT SUPPLIER", title: "SELECT SUPPLIER", search: parties("supplier") },
    empty: "No purchases",
    start: "month",
  },
  dailyExpense: {
    title: "Expense Header",
    kinds: [{ kind: "dailyExpense", label: "Expenses" }],
    sorts: [byDate, byDesc, { sort: "ref", label: "Display by Ref. no." }],
    filter: { button: "Select Description", title: "Select Description", search: expenses },
    empty: "No expenses",
    start: "today",
    onRow: "pick",
    expenseEdit: true,
    print: { button: "Print", title: "Summary of Daily Expense", cols: [1, 5, 2, 7, 6], footer: "Prepared by: ____________________" },
  },
  collectedCheque: {
    title: "Collected Cheque",
    kinds: [
      { kind: "checksByIssue", label: "Date Issue" },
      { kind: "checksByCheckDate", label: "Check Date" },
      { kind: "checksByDueDate", label: "Due Date" },
    ],
    sorts: [byDate, { sort: "description", label: "Display by Customer" }, { sort: "ref", label: "Display by Check No" }],
    filter: { button: "Name of Customer", title: "Name of Customer", search: parties("customer") },
    empty: "No checks collected",
    start: "month",
    print: { button: "Print", title: "Collected Cheque", cols: [0, 1, 2, 3, 4, 5, 6, 7] },
  },
  deletedItems: {
    title: "View Delete item",
    kinds: [
      { kind: "deletedSales", label: "View Deleted Sales Entry" },
      { kind: "deletedItems", label: "View Deleted Items" },
    ],
    sorts: [byDate, byDesc, { sort: "ref", label: "Display by Inv. no / Code" }],
    empty: "Nothing deleted",
    start: "month",
    onRow: "pick",
    print: { button: "PRINT", title: "Deleted", cols: [0, 1, 2, 3, 4, 5, 6] },
  },
  activityLog: {
    title: "Activity Log",
    kinds: [{ kind: "activity", label: "Activity" }],
    sorts: [byDate, { sort: "description", label: "Display by Activity" }, { sort: "ref", label: "Display by Username" }],
    empty: "No activity",
    start: "today",
    onRow: "pick",
    print: { button: "PRINT", title: "Activity Log", cols: [0, 1, 2, 3, 4] },
  },
} satisfies Record<string, ViewConfig>;

export type ViewId = keyof typeof VIEWS;
