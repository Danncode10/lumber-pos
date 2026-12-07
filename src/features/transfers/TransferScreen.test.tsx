import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TransferScreen } from "./TransferScreen";
import { partiesApi, productsApi, transfersApi, type Product } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  productsApi: { list: vi.fn() },
  partiesApi: { list: vi.fn() },
  transfersApi: { nextRef: vi.fn(), save: vi.fn() },
}));
const products = vi.mocked(productsApi);
const api = vi.mocked(transfersApi);

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };
// Made-up item (never real store data).
const cement: Product = {
  id: 1, sku: "CEM-40", name: "TEST CEMENT", category: "Cement", unit: "BAG", priceCents: 26_500, priceHasVat: true, typedPriceCents: 26_500,
  costCents: 24_000, stock: 5, reorderLevel: 0, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true,
};

async function add(qty: string) {
  fireEvent.click(await within(screen.getByRole("table", { name: "Stock list" })).findByText("TEST CEMENT"));
  const box = screen.getByRole("dialog", { name: "Qty" });
  fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: qty } });
  fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
}

describe("TransferScreen (Stock Transfer - Item Out / Delivery Item In)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    products.list.mockResolvedValue({ items: [cement], total: 1 });
    vi.mocked(partiesApi).list.mockResolvedValue({ items: [], total: 0 });
    api.nextRef.mockImplementation(async (d) => (d === "out" ? "STK7" : "DLR7"));
  });

  it("Item Out: STK TRA, the REF. NO, Qty refused above stock, then SAVE asks and saves", async () => {
    api.save.mockResolvedValue({ id: 7, direction: "out", invType: "STK TRA", refNo: "STK7", invRef: "", reason: "REPACKED", supplier: "", at: 0, lines: [{ id: 1, productId: 1, sku: "CEM-40", name: "TEST CEMENT", unit: "BAG", qty: 2 }] });
    render(<TransferScreen direction="out" onClose={() => {}} onEdit={() => {}} />);
    expect((screen.getByLabelText("INV TYPE") as HTMLInputElement).value).toBe("STK TRA");
    await waitFor(() => expect((screen.getByLabelText("REF. NO") as HTMLInputElement).value).toBe("STK7"));
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect(screen.getByRole("alert").textContent).toContain("Add the items first");
    fireEvent.click(await within(screen.getByRole("table", { name: "Stock list" })).findByText("TEST CEMENT"));
    const box = screen.getByRole("dialog", { name: "Qty" });
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "6" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    expect(within(box).getByRole("alert").textContent).toBe("Only 5 BAG of TEST CEMENT is in stock.");
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "2" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "REPACKED" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure all detail are correct and final?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Save: REF. NO STK7, 1 item taken out of stock.")).toBeTruthy();
    expect(api.save).toHaveBeenCalledWith({ direction: "out", at: null, invRef: "", reason: "REPACKED", supplier: "", lines: [{ productId: 1, qty: 2 }] });
  });

  it("Delivery Item In: DELIVER, any Qty, REMOVE DETAIL", async () => {
    render(<TransferScreen direction="in" onClose={() => {}} onEdit={() => {}} />);
    expect((screen.getByLabelText("INV TYPE") as HTMLInputElement).value).toBe("DELIVER");
    await add("12");
    const details = screen.getByRole("table", { name: "Transfer details" });
    fireEvent.click(within(details).getByText("TEST CEMENT"));
    fireEvent.click(screen.getByRole("button", { name: "REMOVE DETAIL" }));
    expect(within(details).queryByText("TEST CEMENT")).toBeNull();
  });
});
