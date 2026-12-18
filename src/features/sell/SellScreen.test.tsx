import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SellScreen } from "./SellScreen";
import { categoriesApi, productsApi, salesApi, type Product, type Quote } from "../../lib/api";

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };

vi.mock("../../lib/api", () => ({
  productsApi: { list: vi.fn() },
  categoriesApi: { inUse: vi.fn() },
  salesApi: { quote: vi.fn(), checkout: vi.fn(), vatDefault: vi.fn() },
}));

const products = vi.mocked(productsApi);
const sales = vi.mocked(salesApi);
const categories = vi.mocked(categoriesApi);

const cement: Product = {
  id: 1, sku: "CEM-40", name: "Portland cement 40kg", category: "Cement & Aggregates", unit: "sack",
  priceCents: 26_500, priceHasVat: true, typedPriceCents: 26_500, costCents: 0, stock: 50, reorderLevel: 10, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true
};
const outOfStock: Product = { ...cement, id: 2, sku: "CHB-4", name: "Hollow block 4\"", stock: 0, lowStock: true, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true };

function quoteFor(qty: number, withVat = true): Quote {
  const price = withVat ? 26_500 : 23_661;
  const total = price * qty;
  const vatable = withVat ? Math.round(total / 1.12) : 0;
  return {
    lines: [{ productId: 1, sku: "CEM-40", name: cement.name, unit: "sack", qty, priceCents: price, listPriceCents: price, discountCents: 0, lineTotalCents: total, stock: 50, level: "retail", overrideReason: "" }],
    totals: { subtotalCents: total, discountCents: 0, totalCents: total, vatableCents: vatable, vatCents: withVat ? total - vatable : 0, withVat },
  };
}

describe("SellScreen", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    products.list.mockResolvedValue({ items: [cement, outOfStock], total: 2 });
    categories.inUse.mockResolvedValue([]);
    sales.quote.mockImplementation(async (lines, _discount, withVat) => quoteFor(lines[0]?.qty ?? 1, withVat));
    sales.vatDefault.mockResolvedValue(true);
  });

  it("unchecking VAT re-prices without VAT and the sale is saved without it", async () => {
    sales.checkout.mockImplementation(async (input) => ({
      id: 1, receiptNo: "00000001", createdAt: Date.now(), customer: "", totals: quoteFor(1, input.withVat).totals,
      paymentMethod: "Cash", tenderedCents: 30_000, changeCents: 6_339, reference: "", itemCount: 1, invRef: "", invType: "", terms: "", poNumber: "", address: "", encodedBy: "",
      items: [{ sku: "CEM-40", name: cement.name, unit: "sack", qty: 1, priceCents: 23_661, lineTotalCents: 23_661, priceLevel: "retail", listPriceCents: 23_661, discountCents: 0, overrideReason: "", saleDiscountCents: 0 }],
    }));
    render(<SellScreen store={null} onGoToProducts={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Portland cement/ }));
    await screen.findByRole("button", { name: "Charge ₱265.00" });
    fireEvent.click(screen.getByLabelText("VAT included (12%)"));
    expect(await screen.findByRole("button", { name: "Charge ₱236.61" })).toBeTruthy();
    expect(screen.getByText("No VAT")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Charge ₱236.61" }));
    fireEvent.change(screen.getByLabelText("Cash received"), { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete sale" }));
    expect(await screen.findByText("Non-VAT sale")).toBeTruthy();
    expect(sales.checkout.mock.calls[0]?.[0].withVat).toBe(false);

    // The next sale starts the same way (unchecked).
    fireEvent.click(screen.getByRole("button", { name: "New sale" }));
    expect((screen.getByLabelText("VAT included (12%)") as HTMLInputElement).checked).toBe(false);
  });

  it("starts unchecked when the last sale had no VAT", async () => {
    sales.vatDefault.mockResolvedValue(false);
    render(<SellScreen store={null} onGoToProducts={() => {}} />);
    await waitFor(() => expect((screen.getByLabelText("VAT included (12%)") as HTMLInputElement).checked).toBe(false));
  });

  it("Enter adds the first item in stock, and totals come from Rust", async () => {
    render(<SellScreen store={null} onGoToProducts={() => {}} />);
    const search = screen.getByLabelText("Search items");
    await screen.findByText("Portland cement 40kg");
    fireEvent.keyDown(search, { key: "Enter" });
    expect(await screen.findByRole("button", { name: "Charge ₱265.00" })).toBeTruthy();
    expect(sales.quote).toHaveBeenCalledWith([{ productId: 1, qty: 1 }], { kind: "none", value: 0 }, true);
  });

  it("out-of-stock items can't be added", async () => {
    render(<SellScreen store={null} onGoToProducts={() => {}} />);
    const out = await screen.findByRole("button", { name: /Hollow block/ });
    expect((out as HTMLButtonElement).disabled).toBe(true);
  });

  it("changing the quantity re-prices the sale", async () => {
    render(<SellScreen store={null} onGoToProducts={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Portland cement/ }));
    fireEvent.change(await screen.findByLabelText("Quantity of Portland cement 40kg"), { target: { value: "3" } });
    expect(await screen.findByRole("button", { name: "Charge ₱795.00" })).toBeTruthy();
  });

  it("a bad quantity blocks charging", async () => {
    render(<SellScreen store={null} onGoToProducts={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Portland cement/ }));
    fireEvent.change(await screen.findByLabelText("Quantity of Portland cement 40kg"), { target: { value: "0" } });
    expect((await screen.findByRole("alert")).textContent).toContain("Fix the quantity");
    expect((screen.getByRole("button", { name: /^Charge/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("completing payment shows the receipt", async () => {
    sales.checkout.mockResolvedValue({
      id: 1, receiptNo: "00000001", createdAt: Date.now(), customer: "", totals: quoteFor(1).totals,
      paymentMethod: "Cash", tenderedCents: 50_000, changeCents: 23_500, reference: "", itemCount: 1, invRef: "", invType: "", terms: "", poNumber: "", address: "", encodedBy: "",
      items: [{ sku: "CEM-40", name: cement.name, unit: "sack", qty: 1, priceCents: 26_500, lineTotalCents: 26_500, priceLevel: "retail", listPriceCents: 26_500, discountCents: 0, overrideReason: "", saleDiscountCents: 0 }],
    });
    render(<SellScreen store={null} onGoToProducts={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Portland cement/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Charge ₱265.00" }));
    fireEvent.change(screen.getByLabelText("Cash received"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete sale" }));
    expect(await screen.findByRole("dialog", { name: "Change ₱235.00" })).toBeTruthy();
    expect(screen.getByLabelText("Receipt 00000001")).toBeTruthy();
    await waitFor(() => expect(sales.checkout).toHaveBeenCalledOnce());
  });

  it("category buttons narrow the cards, and Show more adds the next ones", async () => {
    const wire: Product = { ...cement, id: 3, sku: "ELE-1", name: "THHN wire", category: "Electrical" };
    categories.inUse.mockResolvedValue([
      { name: "Cement & Aggregates", count: 2 },
      { name: "Electrical", count: 1 },
    ]);
    products.list.mockImplementation(async (f) => {
      if (f.category === "Electrical") return { items: [wire], total: 1 };
      return (f.offset ?? 0) === 0 ? { items: [cement], total: 3 } : { items: [outOfStock, wire], total: 3 };
    });
    render(<SellScreen store={null} onGoToProducts={() => {}} />);
    expect(await screen.findByRole("button", { name: /All/ })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Show more (2 more)" }));
    expect(await screen.findByRole("button", { name: /THHN wire/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Show more/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Electrical/ }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Portland cement/ })).toBeNull());
    expect(screen.getByRole("button", { name: /^Electrical/ }).getAttribute("aria-pressed")).toBe("true");
    expect(products.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: "Electrical" }));

    // Searching for something in another category offers to search them all.
    products.list.mockResolvedValue({ items: [], total: 0 });
    fireEvent.change(screen.getByLabelText("Search items"), { target: { value: "cement" } });
    fireEvent.click(await screen.findByRole("button", { name: "Search all categories" }));
    expect(screen.getByRole("button", { name: /^All/ }).getAttribute("aria-pressed")).toBe("true");
  });
});
