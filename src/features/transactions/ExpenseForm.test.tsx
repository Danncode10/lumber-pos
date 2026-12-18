import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ExpenseForm } from "./ExpenseForm";
import { expensesApi, productsApi, type Product } from "../../lib/api";

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };

vi.mock("../../lib/api", () => ({
  STOCK_PURCHASE: "Stock purchase",
  expensesApi: { categories: vi.fn(), itemsTotal: vi.fn(), add: vi.fn() },
  productsApi: { list: vi.fn() },
}));

const expenses = vi.mocked(expensesApi);
const products = vi.mocked(productsApi);

const cement: Product = {
  id: 1, sku: "CEM-40", name: "Portland cement", category: "Cement & Aggregates", unit: "sack", priceCents: 26_500, priceHasVat: true,
  typedPriceCents: 26_500, costCents: 24_000, stock: 50, reorderLevel: 10, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true
};

describe("ExpenseForm", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    expenses.categories.mockResolvedValue(["Stock purchase", "Electricity", "Rent"]);
    expenses.add.mockResolvedValue({ id: 1, spentAt: 1, category: "x", note: "", amountCents: 1, items: [] });
    expenses.itemsTotal.mockImplementation(async (items) => {
      const lines = items.map((i) =>
        i.qty > 0 ? (i.lineTotalCents !== null ? { unitCostCents: Math.round(i.lineTotalCents / i.qty), lineTotalCents: i.lineTotalCents } : { unitCostCents: i.unitCostCents, lineTotalCents: Math.round(i.qty * i.unitCostCents) }) : null,
      );
      return { lines, totalCents: lines.reduce((n, l) => n + (l?.lineTotalCents ?? 0), 0) };
    });
    products.list.mockResolvedValue({ items: [cement], total: 1 });
  });

  async function choose(category: string) {
    const select = await screen.findByLabelText("What was it for?");
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false));
    fireEvent.change(select, { target: { value: category } });
  }

  it("a bill saves its amount", async () => {
    const onSaved = vi.fn();
    render(<ExpenseForm onSaved={onSaved} onClose={() => {}} />);
    await choose("Electricity");
    fireEvent.change(screen.getByLabelText("Amount paid (₱)"), { target: { value: "4,500.50" } });
    fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: "Meralco" } });
    fireEvent.click(screen.getByRole("button", { name: "Save expense" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(expenses.add.mock.calls[0]?.[0]).toMatchObject({ category: "Electricity", note: "Meralco", amountCents: 450_050, items: [] });
  });

  it("a stock purchase finds products, totals them, and sends them to stock", async () => {
    const onSaved = vi.fn();
    render(<ExpenseForm onSaved={onSaved} onClose={() => {}} />);
    await choose("Stock purchase");
    fireEvent.change(screen.getByLabelText("Find a product to add"), { target: { value: "cement" } });
    fireEvent.click(await screen.findByRole("button", { name: /Portland cement/ }));
    expect((screen.getByLabelText("Cost of one Portland cement") as HTMLInputElement).value).toBe("240.00");
    expect(screen.queryByLabelText("Amount paid (₱)")).toBeNull();
    fireEvent.change(screen.getByLabelText("How many Portland cement"), { target: { value: "20" } });
    expect((await screen.findByText(/Total: ₱4,800\.00/)).textContent).toContain("adds these quantities to stock");
    fireEvent.click(screen.getByRole("button", { name: "Save expense" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(expenses.add.mock.calls[0]?.[0]).toMatchObject({ category: "Stock purchase", items: [{ productId: 1, qty: 20, unitCostCents: 24_000, lineTotalCents: null }] });
  });

  it("a product line without a quantity is caught before saving", async () => {
    render(<ExpenseForm onSaved={vi.fn()} onClose={() => {}} />);
    await choose("Stock purchase");
    fireEvent.change(screen.getByLabelText("Find a product to add"), { target: { value: "cement" } });
    fireEvent.click(await screen.findByRole("button", { name: /Portland cement/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save expense" }));
    expect((await screen.findByRole("alert")).textContent).toContain("how many of each product");
    expect(expenses.add).not.toHaveBeenCalled();
  });

  it("the total cost of a line can be typed instead, and the cost of one is worked out", async () => {
    const onSaved = vi.fn();
    render(<ExpenseForm onSaved={onSaved} onClose={() => {}} />);
    await choose("Stock purchase");
    fireEvent.change(screen.getByLabelText("Find a product to add"), { target: { value: "cement" } });
    fireEvent.click(await screen.findByRole("button", { name: /Portland cement/ }));
    fireEvent.change(screen.getByLabelText("How many Portland cement"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("Total cost of Portland cement"), { target: { value: "2,808" } });
    const one = screen.getByLabelText("Cost of one Portland cement") as HTMLInputElement;
    expect(one.value).toBe("");
    await waitFor(() => expect(one.placeholder).toBe("140.40"));
    expect(screen.getByText(/Total: ₱2,808\.00/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save expense" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(expenses.add.mock.calls[0]?.[0].items).toEqual([{ productId: 1, qty: 20, unitCostCents: 0, lineTotalCents: 280_800 }]);
  });

  it("Enter in the search adds the first product instead of saving, and no false 'no match' while searching", async () => {
    let resolve: (v: { items: Product[]; total: number }) => void = () => {};
    products.list.mockImplementation(() => new Promise((r) => (resolve = r)));
    render(<ExpenseForm onSaved={vi.fn()} onClose={() => {}} />);
    await choose("Stock purchase");
    const box = screen.getByLabelText("Find a product to add");
    fireEvent.change(box, { target: { value: "cem" } });
    expect(screen.getByText("Searching…")).toBeTruthy();
    expect(screen.queryByText(/No product matches/)).toBeNull();
    await waitFor(() => expect(products.list).toHaveBeenCalled());
    resolve({ items: [cement], total: 1 });
    await screen.findByRole("button", { name: /Portland cement/ });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByLabelText("How many Portland cement")).toBeTruthy();
    expect(expenses.add).not.toHaveBeenCalled();
  });
});
