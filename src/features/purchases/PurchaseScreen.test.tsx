import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PurchaseScreen } from "./PurchaseScreen";
import { partiesApi, productsApi, purchasesApi, type Product } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  productsApi: { list: vi.fn() },
  partiesApi: { list: vi.fn() },
  purchasesApi: { save: vi.fn(), refUsed: vi.fn() },
}));
const products = vi.mocked(productsApi);
const parties = vi.mocked(partiesApi);
const purchases = vi.mocked(purchasesApi);

// Made-up items and supplier (never real store data).
const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };
const cement: Product = {
  id: 1, sku: "CEM-40", name: "TEST CEMENT", category: "Cement", unit: "BAG", priceCents: 26_500, priceHasVat: true, typedPriceCents: 26_500,
  costCents: 24_000, stock: 50, reorderLevel: 0, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "FRONT001", stockCounted: true,
};
const steel = { id: 3, code: "360", name: "Test Steel", address: "Test Ave.", contact: "", creditLimitCents: 0, balanceCents: 0, pdcCents: 0 };

async function addCement(qty: string, price?: string, selling?: string, freight?: string) {
  fireEvent.click(await within(screen.getByRole("table", { name: "Stock list" })).findByText("TEST CEMENT"));
  const box = screen.getByRole("dialog", { name: "TEST CEMENT" });
  fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: qty } });
  if (price) fireEvent.change(within(box).getByLabelText("Price"), { target: { value: price } });
  if (selling) fireEvent.change(within(box).getByLabelText("Selling Price"), { target: { value: selling } });
  if (freight) fireEvent.change(within(box).getByLabelText("Freight"), { target: { value: freight } });
  fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
}

describe("PurchaseScreen (Transaction → Purchase Entry)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    products.list.mockResolvedValue({ items: [cement], total: 1 });
    parties.list.mockResolvedValue({ items: [steel], total: 1 });
    purchases.refUsed.mockResolvedValue(false);
  });

  it("shows their stock list columns with the item's Cost and Retail Price", async () => {
    render(<PurchaseScreen onClose={() => {}} />);
    const grid = screen.getByRole("table", { name: "Stock list" });
    const row = await within(grid).findByRole("row", { name: /TEST CEMENT/ });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Description", "Code", "Um", "Cost Price", "Retail Price", "Stock on Hand", "Location"]);
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["TEST CEMENT", "CEM-40", "BAG", "240.00", "265.00", "50", "FRONT001"]);
  });

  it("Qty box → line with TOTAL DUE and TOTAL FR; SAVE asks and sends the delivery", async () => {
    purchases.save.mockResolvedValue({ id: 1, invRef: "DR-1001", supplier: "Test Steel", totalCents: 500_000 } as never);
    render(<PurchaseScreen onClose={() => {}} />);
    await addCement("20", "250", "275", "5");
    expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("5,000.00");
    expect(screen.getByLabelText("TOTAL FR").textContent).toBe("100.00");
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "DR-1001" } });
    fireEvent.change(screen.getByLabelText("SUPPLIER"), { target: { value: "test steel" } });
    await waitFor(() => expect((screen.getByLabelText("ADDRESS") as HTMLInputElement).value).toBe("Test Ave."));
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const ask = screen.getByRole("dialog", { name: "Product Delivery Entry" });
    expect(ask.textContent).toContain("Are you sure all detail are correct and final?");
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    expect(await screen.findByText(/Saved: INV REF NO DR-1001 from Test Steel/)).toBeTruthy();
    expect(purchases.save).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [{ productId: 1, qty: 20, costCents: 25_000, retailCents: 27_500, freightCents: 500 }],
        invRef: "DR-1001",
        invType: "CHARGE",
        termsDays: 30,
        supplier: "Test Steel",
        purchasedAt: null,
      }),
    );
  });

  it("SAVE checks the boxes like theirs; a used INV REF NO says Already Exist", async () => {
    purchases.refUsed.mockResolvedValue(true);
    render(<PurchaseScreen onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Add an item first");
    await addCement("2");
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect(screen.getByRole("alert").textContent).toContain("Type the INV REF NO");
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "DR-1" } });
    fireEvent.blur(screen.getByLabelText("INV REF NO"));
    await waitFor(() => expect(screen.getAllByRole("alert").some((a) => a.textContent === "INV REF NO DR-1 Already Exist.")).toBe(true));
    fireEvent.change(screen.getByLabelText("SUPPLIER"), { target: { value: "Nobody" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect(purchases.save).not.toHaveBeenCalled();
  });

  it("REMOVE DETAIL drops the picked line; CLOSE asks while there is work", async () => {
    const onClose = vi.fn();
    render(<PurchaseScreen onClose={onClose} />);
    await addCement("2");
    const lines = screen.getByRole("table", { name: "Delivery details" });
    fireEvent.click(within(lines).getByText("TEST CEMENT"));
    fireEvent.click(screen.getByRole("button", { name: "REMOVE DETAIL" }));
    expect(within(lines).queryByText("TEST CEMENT")).toBeNull();
    await addCement("1");
    fireEvent.click(screen.getByRole("button", { name: "CLOSE" }));
    fireEvent.click(screen.getByRole("button", { name: "Close without saving" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
