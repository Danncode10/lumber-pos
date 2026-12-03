import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProductsScreen } from "./ProductsScreen";
import { productsApi, type Product } from "../../lib/api";

vi.mock("../../lib/api", () => ({ productsApi: { list: vi.fn(), units: vi.fn() } }));
const products = vi.mocked(productsApi);

const item = (id: number): Product => ({
  id, sku: `ITM-${id}`, name: `Item ${id}`, category: "Tools", unit: "pc", priceCents: 10_000, priceHasVat: true,
  typedPriceCents: 10_000, costCents: 0, stock: 5, reorderLevel: 0, lumber: null, active: true, lowStock: false,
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
});
