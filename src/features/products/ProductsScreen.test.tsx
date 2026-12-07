import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ProductsScreen } from "./ProductsScreen";
import { pricesApi, productsApi, type Product } from "../../lib/api";

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };

vi.mock("../../lib/api", () => ({ productsApi: { list: vi.fn(), units: vi.fn() }, pricesApi: { history: vi.fn() } }));
const products = vi.mocked(productsApi);
const prices = vi.mocked(pricesApi);

const item = (id: number): Product => ({
  id, sku: `ITM-${id}`, name: `Item ${id}`, category: "Tools", unit: "pc", priceCents: 10_000, priceHasVat: true,
  typedPriceCents: 10_000, costCents: 0, stock: 5, reorderLevel: 0, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true
});

describe("ProductsScreen", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    products.units.mockResolvedValue([["pc", false]]);
    products.list.mockImplementation(async (f) => {
      const start = f.offset ?? 0;
      return { items: Array.from({ length: Math.min(50, 120 - start) }, (_, i) => item(start + i + 1)), total: 120 };
    });
  });

  it("lists items like the old Stock Maintenance: Stante and the other prices, a dash when not set", async () => {
    products.list.mockResolvedValue({
      items: [{ ...item(1), costCents: 7_000, levels: { creditCents: 2_750, priceACents: 0, priceBCents: 0 }, location: "FRONT003" }],
      total: 1,
    });
    render(<ProductsScreen />);
    const row = await screen.findByRole("row", { name: /ITM-1/ });
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers.slice(0, 10)).toEqual(["Code", "Description", "Um", "Stock on Hand", "Unit Price", "Cash Price", "Credit", "Price A", "Price B", "Stante"]);
    const cells = within(row).getAllByRole("cell").map((c) => c.textContent);
    expect(cells.slice(4, 10)).toEqual(["₱70.00", "₱100.00", "₱27.50", "—", "—", "FRONT003"]);
    expect(screen.getByRole("heading", { name: "Product Entry" })).toBeTruthy();
  });

  it("shows 50 products a page with Previous / Next", async () => {
    render(<ProductsScreen />);
    expect(await screen.findByText("1–50 of 120")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next ›" }));
    await screen.findByText("Item 51");
    expect(screen.getByText("51–100 of 120")).toBeTruthy();
    expect(products.list).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 50, limit: 50 }));
    fireEvent.click(screen.getByRole("button", { name: "Next ›" }));
    await screen.findByText("101–120 of 120");
    expect((screen.getByRole("button", { name: "Next ›" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "‹ Previous" }));
    await waitFor(() => expect(screen.getByText("51–100 of 120")).toBeTruthy());
  });

  it("Price history opens the item's price changes", async () => {
    prices.history.mockResolvedValue({ changes: [{ atMs: new Date(2026, 0, 5).getTime(), field: "cash", oldCents: null, newCents: 10_000, changedBy: "", note: "New item" }], sold: [], soldTotal: 0 });
    render(<ProductsScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "Price history of Item 1" }));
    expect(await screen.findByRole("dialog", { name: "Price history: Item 1" })).toBeTruthy();
    expect(prices.history).toHaveBeenCalledWith(1);
  });
});
