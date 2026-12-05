import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TransactionsScreen } from "./TransactionsScreen";
import { expensesApi, salesApi, type Expense, type Sale } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  STOCK_PURCHASE: "Stock purchase",
  salesApi: { list: vi.fn(), get: vi.fn() },
  expensesApi: { list: vi.fn(), cashFlow: vi.fn(), remove: vi.fn(), categories: vi.fn(), itemsTotal: vi.fn(), add: vi.fn() },
  productsApi: { list: vi.fn() },
  reportsApi: { exportCsv: vi.fn() },
}));

const sales = vi.mocked(salesApi);
const expenses = vi.mocked(expensesApi);

const totals = { subtotalCents: 53_000, discountCents: 0, totalCents: 53_000, vatableCents: 47_321, vatCents: 5_679, withVat: true };
const sale: Sale = {
  id: 7, receiptNo: "00000007", createdAt: new Date(2026, 11, 3, 9, 15).getTime(), customer: "Juan", totals,
  paymentMethod: "GCash", tenderedCents: 53_000, changeCents: 0, reference: "R1", itemCount: 1, invRef: "", invType: "", terms: "", poNumber: "", address: "", encodedBy: "", items: [],
};
const purchase: Expense = {
  id: 4, spentAt: new Date(2026, 11, 3, 10).getTime(), category: "Stock purchase", note: "Supplier", amountCents: 480_000,
  items: [{ productId: 1, sku: "CEM-40", name: "Portland cement", unit: "sack", qty: 20, unitCostCents: 24_000, lineTotalCents: 480_000 }],
};

describe("TransactionsScreen", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sales.list.mockResolvedValue({ items: [sale], total: 1 });
    expenses.list.mockResolvedValue({ items: [purchase], total: 1, totalCents: 480_000 });
    expenses.cashFlow.mockResolvedValue({ salesCount: 1, salesCents: 53_000, expenseCount: 1, expenseCents: 480_000, netCents: -427_000 });
  });

  it("Purchase Entry opens on Expenses with a stock purchase form ready", async () => {
    expenses.categories.mockResolvedValue(["Stock purchase", "Rent"]);
    render(<TransactionsScreen store={null} start={{ view: "expenses", add: "purchase" }} />);
    expect(await screen.findByLabelText("Find a product to add")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Expenses" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows money in and out, and a sale's slip on click", async () => {
    sales.get.mockResolvedValue({ ...sale, items: [{ sku: "CEM-40", name: "Portland cement 40kg", unit: "sack", qty: 2, priceCents: 26_500, lineTotalCents: 53_000, priceLevel: "retail", listPriceCents: 26_500, discountCents: 0, overrideReason: "", saleDiscountCents: 0 }] });
    render(<TransactionsScreen store={null} />);
    expect(await screen.findByText("Sales minus expenses")).toBeTruthy();
    expect(screen.getByText("−₱4,270.00")).toBeTruthy();
    fireEvent.click(await screen.findByRole("row", { name: /Slip 00000007/ }));
    expect(await screen.findByRole("dialog", { name: "Sales slip #00000007" })).toBeTruthy();
  });

  it("lists expenses with the products a purchase added, and deleting asks first", async () => {
    expenses.remove.mockResolvedValue(undefined);
    render(<TransactionsScreen store={null} />);
    fireEvent.click(await screen.findByRole("button", { name: "Expenses" }));
    expect(await screen.findByText(/Portland cement × 20 sack \(added to stock\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Delete Stock purchase expense/ }));
    expect(screen.getByText(/takes its products back out of stock/)).toBeTruthy();
    expect(expenses.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(expenses.remove).toHaveBeenCalledWith(4));
  });

  it("a refused delete says why", async () => {
    expenses.remove.mockRejectedValue({ kind: "invalid", message: "Can't delete: only 2 sack are left." });
    render(<TransactionsScreen store={null} />);
    fireEvent.click(await screen.findByRole("button", { name: "Expenses" }));
    fireEvent.click(await screen.findByRole("button", { name: /Delete Stock purchase expense/ }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect((await screen.findByRole("alert")).textContent).toContain("only 2 sack are left");
  });

  it("after saving an expense dated another day, that day is shown with a saved message", async () => {
    const lastWeek = new Date(2026, 10, 26, 12).getTime();
    expenses.categories.mockResolvedValue(["Electricity"]);
    expenses.add.mockResolvedValue({ id: 9, spentAt: lastWeek, category: "Electricity", note: "", amountCents: 450_000, items: [] });
    render(<TransactionsScreen store={null} />);
    await screen.findByText("Sales minus expenses");
    fireEvent.click(screen.getAllByRole("button", { name: "Add expense" })[0]!);
    const select = await screen.findByLabelText("What was it for?");
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false));
    fireEvent.change(select, { target: { value: "Electricity" } });
    fireEvent.change(screen.getByLabelText("Amount paid (₱)"), { target: { value: "4500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save expense" }));
    expect((await screen.findByText(/Expense saved: Electricity, ₱4,500\.00/)).textContent).toBeTruthy();
    expect(screen.getByRole("button", { name: "Expenses" }).getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => expect(expenses.list.mock.calls.at(-1)?.[0]).toBe(new Date(2026, 10, 26).getTime()));
  });
});
