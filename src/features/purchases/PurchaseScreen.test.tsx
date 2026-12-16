import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PurchaseScreen } from "./PurchaseScreen";
import { categoriesApi, partiesApi, pricesApi, productsApi, purchasesApi, type Product, type User } from "../../lib/api";
import { UserContext } from "../auth/AuthGate";

vi.mock("../../lib/api", () => ({
  productsApi: { list: vi.fn(), units: vi.fn(), locations: vi.fn(), save: vi.fn(), suggestSku: vi.fn(), pricePreview: vi.fn() },
  categoriesApi: { list: vi.fn() },
  pricesApi: { similar: vi.fn(), history: vi.fn() },
  partiesApi: { list: vi.fn(), save: vi.fn() },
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

  it("Qty box: keep the Retail Price or type a new one, with what the store earns", async () => {
    render(<PurchaseScreen onClose={() => {}} />);
    fireEvent.click(await within(screen.getByRole("table", { name: "Stock list" })).findByText("TEST CEMENT"));
    const box = screen.getByRole("dialog", { name: "TEST CEMENT" });
    const selling = within(box).getByLabelText("Selling Price") as HTMLInputElement;
    const same = within(box).getByRole("radio", { name: /Same Retail Price/ }) as HTMLInputElement;
    const fresh = within(box).getByRole("radio", { name: /New price/ }) as HTMLInputElement;
    expect(same.checked).toBe(true);
    expect(box.textContent).toContain("You earn ₱25.00 per BAG");

    // The supplier's price went up: the old one is shown, and the store sees it would lose.
    fireEvent.change(within(box).getByLabelText("Price"), { target: { value: "270" } });
    expect(box.textContent).toContain("Was ₱240.00, up ₱30.00");
    expect(box.textContent).toContain("You lose ₱5.00 per BAG");

    // Typing a Selling Price picks New price; Same Retail Price puts the old one back.
    fireEvent.change(selling, { target: { value: "295" } });
    expect(fresh.checked).toBe(true);
    expect(box.textContent).toContain("You earn ₱25.00 per BAG");
    fireEvent.click(same);
    expect(selling.value).toBe("265.00");
    fireEvent.change(selling, { target: { value: "" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    expect(within(box).getByRole("alert").textContent).toContain("Type the new Selling Price");
  });

  it("Qty box: Price history opens on top and what was typed stays", async () => {
    vi.mocked(pricesApi).history.mockResolvedValue({ changes: [], sold: [] } as never);
    render(<PurchaseScreen onClose={() => {}} />);
    fireEvent.click(await within(screen.getByRole("table", { name: "Stock list" })).findByText("TEST CEMENT"));
    fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("Selling Price"), { target: { value: "295" } });
    fireEvent.click(screen.getByRole("button", { name: "Price history" }));
    expect(await screen.findByRole("dialog", { name: "Price history: TEST CEMENT" })).toBeTruthy();
    expect(pricesApi.history).toHaveBeenCalledWith(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect((screen.getByLabelText("Qty") as HTMLInputElement).value).toBe("20");
    expect((screen.getByLabelText("Selling Price") as HTMLInputElement).value).toBe("295");
  });

  it("the same item again starts with the Selling Price already typed for it", async () => {
    render(<PurchaseScreen onClose={() => {}} />);
    await addCement("2", "250", "275");
    fireEvent.click(within(screen.getByRole("table", { name: "Stock list" })).getByText("TEST CEMENT"));
    expect((screen.getByLabelText("Selling Price") as HTMLInputElement).value).toBe("275.00");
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

  it("a new supplier is added without leaving the delivery", async () => {
    parties.save.mockResolvedValue({ ...steel, id: 8, name: "TEST DEPOT", address: "Sample St." });
    render(<PurchaseScreen onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "DR-7" } });
    fireEvent.change(screen.getByLabelText("SUPPLIER"), { target: { value: "TEST DEPOT" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add supplier" }));
    const box = screen.getByRole("dialog", { name: "Add a supplier" });
    expect((within(box).getByLabelText("Company") as HTMLInputElement).value).toBe("TEST DEPOT");
    parties.list.mockResolvedValue({ items: [{ ...steel, id: 8, name: "TEST DEPOT", address: "Sample St." }], total: 1 });
    fireEvent.click(within(box).getByRole("button", { name: "Add supplier" }));
    await waitFor(() => expect((screen.getByLabelText("ADDRESS") as HTMLInputElement).value).toBe("Sample St."));
    expect(screen.queryByRole("button", { name: "+ Add supplier" })).toBeNull();
    expect((screen.getByLabelText("INV REF NO") as HTMLInputElement).value).toBe("DR-7");
  });

  it("a new item is added without leaving the delivery, and its Qty box opens", async () => {
    products.units.mockResolvedValue([["pc", false]]);
    products.locations.mockResolvedValue([]);
    products.suggestSku.mockResolvedValue("CEM-41");
    products.pricePreview.mockRejectedValue({ kind: "invalid", message: "" });
    vi.mocked(categoriesApi).list.mockResolvedValue(["Cement"]);
    vi.mocked(pricesApi).similar.mockResolvedValue([]);
    products.save.mockResolvedValue({ ...cement, id: 2, sku: "CEM-41", name: "TEST GROUT", stock: 0 });
    render(<PurchaseScreen onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Search Stock Description"), { target: { value: "TEST GROUT" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add new item" }));
    const form = await screen.findByRole("dialog", { name: "New Item" });
    expect(form.textContent).toContain("This delivery adds its Qty to the stock");
    expect(within(form).getByDisplayValue("TEST GROUT")).toBeTruthy();
    fireEvent.change(await within(form).findByLabelText("Category"), { target: { value: "Cement" } });
    fireEvent.change(within(form).getByLabelText(/Um/), { target: { value: "pc" } });
    fireEvent.change(within(form).getByLabelText(/Cash Price/), { target: { value: "90" } });
    fireEvent.change(within(form).getByLabelText(/Unit Price/), { target: { value: "70" } });
    await within(form).findByDisplayValue("CEM-41");
    fireEvent.submit(form.querySelector("form")!);
    expect(await screen.findByRole("dialog", { name: "TEST GROUT" })).toBeTruthy();
  });

  it("a cashier isn't offered an item they can't add", async () => {
    products.list.mockResolvedValue({ items: [], total: 0 });
    render(
      <UserContext.Provider value={{ level: "cashier" } as User}>
        <PurchaseScreen onClose={() => {}} />
      </UserContext.Provider>,
    );
    expect(await screen.findByText("No items yet. A new item? An encoder or the admin adds it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ Add new item" })).toBeNull();
  });
});
