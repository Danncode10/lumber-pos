import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ReturnScreen } from "./ReturnScreen";
import { EditReturnScreen } from "./EditReturnScreen";
import { purchaseAdapter, salesAdapter } from "./adapters";
import { purchaseReturnsApi, salesReturnsApi, type ReturnableInvoice, type SalesReturn } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  papersApi: { page: vi.fn().mockResolvedValue({ items: [], total: 0 }) },
  salesReturnsApi: { invoice: vi.fn(), nextRef: vi.fn(), save: vi.fn(), list: vi.fn(), find: vi.fn(), line: vi.fn(), deleteLine: vi.fn(), deleteAll: vi.fn(), header: vi.fn() },
  purchaseReturnsApi: { invoice: vi.fn(), nextRef: vi.fn(), save: vi.fn(), list: vi.fn(), find: vi.fn(), line: vi.fn(), deleteLine: vi.fn(), deleteAll: vi.fn(), header: vi.fn() },
}));
const api = vi.mocked(salesReturnsApi);
const papi = vi.mocked(purchaseReturnsApi);

// Made-up invoice (never real store data).
const inv: ReturnableInvoice = {
  saleId: 9, invRef: "T0001", customer: "SAMPLE BUILDERS", invType: "CHARGE", soldAt: new Date(2026, 10, 20, 12).getTime(),
  lines: [{ saleItemId: 41, productId: 1, sku: "CEM-40", name: "TEST CEMENT", unit: "BAG", soldQty: 4, returnedQty: 1, priceCents: 26_500 }],
};
const sr: SalesReturn = {
  id: 3, refNo: "SRT3", saleId: 9, invRef: "T0001", customer: "SAMPLE BUILDERS", reason: "Wrong item", at: inv.soldAt, totalCents: 53_000,
  lines: [{ id: 7, saleItemId: 41, productId: 1, sku: "CEM-40", name: "TEST CEMENT", unit: "BAG", qty: 2, priceCents: 26_500, amountCents: 53_000 }],
};

describe("Sales Return", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.nextRef.mockResolvedValue("SRT3");
    api.invoice.mockResolvedValue(inv);
  });

  it("Inv. Ref. No. → items → Qty refused above what is left → SAVE asks and saves", async () => {
    api.save.mockResolvedValue(sr);
    render(<ReturnScreen adapter={salesAdapter} onClose={() => {}} onEdit={() => {}} />);
    fireEvent.change(screen.getByLabelText("Inv. Ref. No."), { target: { value: "t0001" } });
    fireEvent.keyDown(screen.getByLabelText("Inv. Ref. No."), { key: "Enter" });
    expect(api.invoice).toHaveBeenCalledWith("t0001");
    fireEvent.click(await within(screen.getByRole("table", { name: "Invoice items" })).findByText("TEST CEMENT"));
    expect(screen.getByText(/Customer: SAMPLE BUILDERS/)).toBeTruthy();
    const box = screen.getByRole("dialog", { name: "TEST CEMENT" });
    expect((within(box).getByLabelText("Qty") as HTMLInputElement).value).toBe("3");
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "4" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    expect(within(box).getByRole("alert").textContent).toBe("Only 3 BAG of TEST CEMENT can come back.");
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "2" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("530.00");
    // Edit / Delete on the added item: up to all 3 again, not only the 1 that is left.
    fireEvent.click(screen.getByRole("button", { name: "Edit or delete TEST CEMENT" }));
    const edit = screen.getByRole("dialog", { name: "TEST CEMENT" });
    fireEvent.change(within(edit).getByLabelText("Qty"), { target: { value: "3" } });
    fireEvent.click(within(edit).getByRole("button", { name: "Update" }));
    expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("795.00");
    fireEvent.click(screen.getByRole("button", { name: "Edit or delete TEST CEMENT" }));
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Qty"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Wrong item" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure all detail are correct and final?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Save: REF. NO SRT3, ₱530.00 back on INV REF NO T0001 (SAMPLE BUILDERS).")).toBeTruthy();
    expect(api.save).toHaveBeenCalledWith({ invoiceId: 9, at: null, reason: "Wrong item", lines: [{ itemId: 41, qty: 2, priceCents: 26_500 }] });
  });

  it("Edit Delete Sales Return: click saved return → Edit → Update, then Delete All", async () => {
    api.list.mockResolvedValue({ items: [{ id: 3, refNo: "SRT3", invRef: "T0001", customer: "SAMPLE BUILDERS", reason: "Wrong item", at: inv.soldAt, totalCents: 53_000, itemCount: 1 }], total: 1 });
    api.find.mockResolvedValue(sr);
    api.line.mockResolvedValue({ ...sr, totalCents: 26_500, lines: [{ ...sr.lines[0]!, qty: 1, amountCents: 26_500 }] });
    api.deleteAll.mockResolvedValue(undefined);
    render(<EditReturnScreen adapter={salesAdapter} onExit={() => {}} />);
    fireEvent.click(await screen.findByText("SRT3"));
    const grid = await screen.findByRole("table", { name: "Returned items" });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Code", "Description", "Qty", "S-Price", "Amount"]);
    fireEvent.click(within(grid).getByText("TEST CEMENT"));
    const modal = screen.getByRole("dialog", { name: "TEST CEMENT" });
    fireEvent.change(within(modal).getByLabelText("Qty"), { target: { value: "1" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Update" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Updated")).toBeTruthy();
    expect(api.line).toHaveBeenCalledWith(7, 1, 26_500);
    fireEvent.click(screen.getByRole("button", { name: "Delete All" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete all" }));
    expect(await screen.findByText("Successfully Deleted: SRT3.")).toBeTruthy();
  });
});

describe("Purchase Return", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    papi.nextRef.mockResolvedValue("PRT1");
    papi.invoice.mockResolvedValue({
      purchaseId: 4, invRef: "DR-1001", supplier: "TEST STEEL", invType: "CHARGE", boughtAt: inv.soldAt,
      lines: [{ purchaseItemId: 12, productId: 1, sku: "CEM-40", name: "TEST CEMENT", unit: "BAG", boughtQty: 10, returnedQty: 0, priceCents: 24_000 }],
    });
  });

  it("Inv. Ref. No. of a delivery → Supplier, Qty delivered → SAVE sends the delivery's line", async () => {
    papi.save.mockResolvedValue({ id: 1, refNo: "PRT1", purchaseId: 4, invRef: "DR-1001", supplier: "TEST STEEL", reason: "", at: inv.soldAt, totalCents: 48_000, lines: [] });
    render(<ReturnScreen adapter={purchaseAdapter} onClose={() => {}} onEdit={() => {}} />);
    expect(screen.getByRole("heading", { level: 1, name: "Purchase Return" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Inv. Ref. No."), { target: { value: "DR-1001" } });
    fireEvent.keyDown(screen.getByLabelText("Inv. Ref. No."), { key: "Enter" });
    const grid = screen.getByRole("table", { name: "Delivery items" });
    fireEvent.click(await within(grid).findByText("TEST CEMENT"));
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toContain("Qty delivered");
    expect(screen.getByText(/Supplier: TEST STEEL/)).toBeTruthy();
    const box = screen.getByRole("dialog", { name: "TEST CEMENT" });
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "11" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    expect(within(box).getByRole("alert").textContent).toBe("Only 10 BAG of TEST CEMENT can go back.");
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "2" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Save: REF. NO PRT1, ₱480.00 back on INV REF NO DR-1001 (TEST STEEL).")).toBeTruthy();
    expect(papi.save).toHaveBeenCalledWith({ invoiceId: 4, at: null, reason: "", lines: [{ itemId: 12, qty: 2, priceCents: 24_000 }] });
  });
});
