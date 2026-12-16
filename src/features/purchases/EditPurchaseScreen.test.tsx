import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EditPurchaseScreen } from "./EditPurchaseScreen";
import { partiesApi, purchaseEditApi, viewsApi, type Purchase, type ViewQuery } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  partiesApi: { list: vi.fn() },
  viewsApi: { page: vi.fn() },
  purchaseEditApi: { find: vi.fn(), updateLine: vi.fn(), deleteLine: vi.fn(), deleteAll: vi.fn(), updateHeader: vi.fn() },
}));
const api = vi.mocked(purchaseEditApi);

// Made-up delivery (never real store data).
const delivery = (over: Partial<Purchase> = {}): Purchase => ({
  id: 4,
  invRef: "DR-1001",
  invType: "CHARGE",
  poNumber: "",
  supplierId: 3,
  supplier: "Test Steel",
  address: "Test Ave.",
  purchasedAt: new Date(2026, 11, 3, 9).getTime(),
  termsDays: 30,
  dueAt: new Date(2027, 0, 2, 9).getTime(),
  totalCents: 625_000,
  freightCents: 1_000,
  encodedBy: "",
  items: [
    { id: 1, productId: 11, sku: "CEM-40", name: "TEST CEMENT", unit: "BAG", qty: 20, unitCostCents: 25_000, retailCents: 26_500, freightCents: 0, amountCents: 500_000 },
    { id: 2, productId: 12, sku: "NAI-3", name: "TEST NAIL 3", unit: "KLS", qty: 5, unitCostCents: 25_000, retailCents: 30_000, freightCents: 200, amountCents: 125_000 },
  ],
  ...over,
});

const DAY = delivery().purchasedAt;
const steel = { id: 3, code: "360", name: "Test Steel", address: "", contact: "", creditLimitCents: 0, balanceCents: 0, pdcCents: 0 };
const views = (query: ViewQuery) =>
  Promise.resolve({
    columns: [], totals: [], dated: true, totalRows: 1,
    rows: query.kind === "unpaidSupplier"
      ? [{ link: null, cells: [DAY, "DR-1001", "Test Steel", 625_000, 125_000, 500_000, DAY, 30] }]
      : [{ link: null, cells: [DAY, "DR-1001", "Test Steel", "CHARGE", 30, 625_000] }],
  });

async function open() {
  api.find.mockResolvedValue(delivery());
  render(<EditPurchaseScreen onExit={() => {}} />);
  fireEvent.change(screen.getByLabelText("Ref. Invoice Number"), { target: { value: "DR-1001" } });
  fireEvent.keyDown(screen.getByLabelText("Ref. Invoice Number"), { key: "Enter" });
  return within(await screen.findByRole("table", { name: "Delivery items" })).findByText("TEST CEMENT");
}

describe("EditPurchaseScreen (Transaction → Edit/Delete Purchase)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(partiesApi).list.mockResolvedValue({ items: [steel], total: 1 });
    vi.mocked(viewsApi).page.mockImplementation(views);
  });

  it("finds the delivery and edits an item: stock sentence, then Update", async () => {
    api.updateLine.mockResolvedValue(delivery({ totalCents: 575_000 }));
    fireEvent.click(await open());
    expect((screen.getByLabelText("Supplier") as HTMLInputElement).value).toBe("Test Steel");
    expect((screen.getByLabelText("Terms, Day(s)") as HTMLInputElement).value).toBe("30");
    fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "18" } });
    fireEvent.change(screen.getByLabelText("U-Price"), { target: { value: "240" } });
    expect(screen.getByLabelText("Amount").textContent).toBe("4,320.00");
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(screen.getByRole("dialog").textContent).toContain("2 BAG comes back out of stock.");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("TEST CEMENT updated.")).toBeTruthy();
    expect(api.updateLine).toHaveBeenCalledWith(1, 18, 24_000, 0);
  });

  it("shows the refusal when the stock was already sold", async () => {
    api.deleteAll.mockRejectedValue({ kind: "invalid", message: "Only 15 BAG of TEST CEMENT is left: the rest of this delivery was already sold." });
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Delete All" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure, you want to delete all item?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already sold");
  });

  it("Edit on the delivery row changes the supplier and terms", async () => {
    api.updateHeader.mockResolvedValue(delivery({ supplier: "Other Supply", termsDays: 60 }));
    await open();
    fireEvent.change(screen.getByLabelText("Supplier"), { target: { value: "Other Supply" } });
    fireEvent.change(screen.getByLabelText("Terms, Day(s)"), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Delivery INV REF NO DR-1001 updated.")).toBeTruthy();
    expect(api.updateHeader).toHaveBeenCalledWith({ purchaseId: 4, purchasedAt: delivery().purchasedAt, supplier: "Other Supply", invType: "CHARGE", termsDays: 60 });
  });

  it("a delivery is picked from the list, with its Balance; only its own buttons show", async () => {
    api.find.mockResolvedValue(delivery());
    render(<EditPurchaseScreen onExit={() => {}} />);
    expect(screen.getByText("Click a delivery in the list to fix or delete it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete All" })).toBeNull();
    fireEvent.click(await within(screen.getByRole("table", { name: "Saved deliveries" })).findByText("DR-1001"));
    expect(await screen.findByText("TEST CEMENT")).toBeTruthy();
    expect(api.find).toHaveBeenCalledWith("DR-1001");
    await waitFor(() => expect(screen.getByLabelText("Balance").textContent).toBe("5,000.00"));
    expect(screen.queryByRole("button", { name: "Update" })).toBeNull(); // nothing changed yet
  });

  it("From supplier shows only that supplier's deliveries", async () => {
    render(<EditPurchaseScreen onExit={() => {}} />);
    fireEvent.change(screen.getByLabelText("From supplier"), { target: { value: "test steel" } });
    await waitFor(() => expect(vi.mocked(viewsApi).page).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "historySupplier", filter: "3" }), 0, 50));
  });

  it("says what to do first: no number typed, nothing changed, a change not updated yet", async () => {
    const item = await open();
    fireEvent.click(item);
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(screen.getByRole("alert").textContent).toBe("Change the Qty, U-Price or Freight first.");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.change(screen.getByLabelText("Terms, Day(s)"), { target: { value: "60" } });
    fireEvent.click(item);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Press Update to keep the change, or Cancel");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect((screen.getByLabelText("Terms, Day(s)") as HTMLInputElement).value).toBe("30");
    fireEvent.change(screen.getByLabelText("Ref. Invoice Number"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Find" }));
    expect(screen.getByRole("alert").textContent).toBe("Type the supplier's INV REF NO, or click a delivery in the list.");
  });

  it("No in the question goes back to the item with what was typed", async () => {
    fireEvent.click(await open());
    fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "18" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect((screen.getByLabelText("Qty") as HTMLInputElement).value).toBe("18");
    expect(api.updateLine).not.toHaveBeenCalled();
  });
});
