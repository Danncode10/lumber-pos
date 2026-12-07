import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ProductsScreen } from "./ProductsScreen";
import { pricesApi, productsApi, type Product } from "../../lib/api";

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };

vi.mock("../../lib/api", () => ({ productsApi: { list: vi.fn(), units: vi.fn(), setActive: vi.fn() }, pricesApi: { history: vi.fn() } }));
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

  it("uses the old Stock Maintenance layout: boxes on top, black grid, Add New … Exit", async () => {
    products.list.mockResolvedValue({
      items: [{ ...item(1), costCents: 7_000, levels: { creditCents: 2_750, priceACents: 0, priceBCents: 0 }, location: "FRONT003" }],
      total: 1,
    });
    render(<ProductsScreen onExit={() => {}} />);
    const grid = screen.getByRole("table", { name: "Items" });
    const row = await within(grid).findByRole("row", { name: /ITM-1/ });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Stock Code", "Description", "UM", "Unit Price", "Cash Price", "Credit", "Price A", "Price B", "Stante", "Stock on Hand",
    ]);
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["ITM-1", "Item 1", "pc", "70.00", "100.00", "27.50", "", "", "FRONT003", "5"]);
    expect(screen.getAllByRole("button").map((b) => b.textContent).filter((t) => ["Add New", "Cancel", "Save", "Edit", "Update", "Delete", "Exit"].includes(t ?? ""))).toEqual([
      "Add New", "Cancel", "Save", "Edit", "Update", "Delete", "Exit",
    ]);
    expect((screen.getByRole("button", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(row);
    expect((screen.getByLabelText("Description") as HTMLInputElement).value).toBe("Item 1");
    expect((screen.getByLabelText("Cash Price") as HTMLInputElement).value).toBe("100.00");
    expect((screen.getByLabelText("Stante Location") as HTMLInputElement).value).toBe("FRONT003");
    expect((screen.getByRole("button", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("heading", { name: /Product Entry/ })).toBeTruthy();
  });

  it("Delete asks, then hides the item; a hidden item can be brought back", async () => {
    products.list.mockResolvedValueOnce({ items: [item(1)], total: 1 });
    products.list.mockResolvedValue({ items: [], total: 0 }); // hidden items leave the list
    products.setActive.mockResolvedValue({ ...item(1), active: false });
    render(<ProductsScreen />);
    fireEvent.click(await screen.findByText("Item 1"));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure you want to Delete Item 1?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(products.setActive).toHaveBeenCalledWith(1, false));
    expect(await screen.findByRole("button", { name: "Bring back" })).toBeTruthy();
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
    fireEvent.click(await screen.findByText("Item 1"));
    fireEvent.click(screen.getByRole("button", { name: "Price history" }));
    expect(await screen.findByRole("dialog", { name: "Price history: Item 1" })).toBeTruthy();
    expect(prices.history).toHaveBeenCalledWith(1);
  });
});
