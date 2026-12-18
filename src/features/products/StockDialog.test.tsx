import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StockDialog } from "./StockDialog";
import { productsApi, type Product } from "../../lib/api";

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };

vi.mock("../../lib/api", () => ({ productsApi: { changeStock: vi.fn() } }));
const products = vi.mocked(productsApi);

const hammer: Product = {
  id: 3, sku: "TOO-0001", name: "Claw hammer", category: "Tools", unit: "pc", priceCents: 35_000, priceHasVat: true,
  typedPriceCents: 35_000, costCents: 27_300, stock: 65, reorderLevel: 20, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true
};

describe("StockDialog", () => {
  beforeEach(() => vi.resetAllMocks());

  it("adds what arrived and shows the stock after", async () => {
    products.changeStock.mockResolvedValue({ ...hammer, stock: 115 });
    const onSaved = vi.fn();
    render(<StockDialog product={hammer} onSaved={onSaved} onClose={() => {}} />);
    expect(screen.queryByRole("radio")).toBeNull(); // one job only: no receive/count choice
    fireEvent.change(screen.getByLabelText("How many arrived (pc)"), { target: { value: "50" } });
    expect(screen.getByRole("status").textContent).toBe("Now 65 pc → after 115 pc");
    fireEvent.click(screen.getByRole("button", { name: "Add stock" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(products.changeStock).toHaveBeenCalledWith(3, "receive", 50, "");
  });

  it("a NaN item starts from 0, whatever number the old data hid", () => {
    render(<StockDialog product={{ ...hammer, stock: -3, stockCounted: false }} onSaved={() => {}} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("How many arrived (pc)"), { target: { value: "2" } });
    expect(screen.getByRole("status").textContent).toBe("Now NaN (not counted yet, so it starts from 0) → after 2 pc");
  });
});
