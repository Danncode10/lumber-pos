import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { EditPurchaseScreen } from "./EditPurchaseScreen";
import { partiesApi, purchaseEditApi, type Purchase } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  partiesApi: { list: vi.fn() },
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

async function open() {
  api.find.mockResolvedValue(delivery());
  render(<EditPurchaseScreen onExit={() => {}} />);
  fireEvent.change(screen.getByLabelText("Ref. Invoice Number"), { target: { value: "DR-1001" } });
  fireEvent.keyDown(screen.getByLabelText("Ref. Invoice Number"), { key: "Enter" });
  return within(screen.getByRole("table", { name: "Delivery items" })).findByText("TEST CEMENT");
}

describe("EditPurchaseScreen (Transaction → Edit/Delete Purchase)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(partiesApi).list.mockResolvedValue({ items: [], total: 0 });
  });

  it("finds the delivery and edits an item: stock sentence, then Update", async () => {
    api.updateLine.mockResolvedValue(delivery({ totalCents: 575_000 }));
    fireEvent.click(await open());
    expect((screen.getByLabelText("Supplier") as HTMLInputElement).value).toBe("Test Steel");
    expect((screen.getByLabelText("Terms") as HTMLInputElement).value).toBe("30 Day(s)");
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
    fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "18" } });
    fireEvent.change(screen.getByLabelText("U-Price"), { target: { value: "240" } });
    expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("4,320.00");
    fireEvent.click(screen.getAllByRole("button", { name: "Update" })[0]!);
    expect(screen.getByRole("dialog").textContent).toContain("2 BAG comes back out of stock.");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("status")).textContent).toBe("TEST CEMENT updated.");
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
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    fireEvent.change(screen.getByLabelText("Supplier"), { target: { value: "Other Supply" } });
    fireEvent.change(screen.getByLabelText("Terms"), { target: { value: "60" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Update" })[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("status")).textContent).toBe("Delivery INV REF NO DR-1001 updated.");
    expect(api.updateHeader).toHaveBeenCalledWith({ purchaseId: 4, purchasedAt: delivery().purchasedAt, supplier: "Other Supply", invType: "CHARGE", termsDays: 60 });
  });
});
