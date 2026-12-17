import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EditSalesScreen } from "./EditSalesScreen";
import { customersApi, papersApi, salesApi, saleEditApi, type EditInvoice } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  saleEditApi: { find: vi.fn(), updateLine: vi.fn(), deleteLine: vi.fn(), deleteAll: vi.fn(), updateHeader: vi.fn(), setAgent: vi.fn() },
  customersApi: { search: vi.fn() },
  papersApi: { page: vi.fn(), balance: vi.fn() },
  partiesApi: { save: vi.fn() },
  salesApi: { people: vi.fn() },
}));
const api = vi.mocked(saleEditApi);

// Made-up invoice (never real store data).
const invoice = (over: Partial<EditInvoice> = {}): EditInvoice => ({
  saleId: 7,
  invRef: "T0002dr",
  soldAt: new Date(2026, 11, 5, 10).getTime(),
  customer: "Sample Builders",
  address: "",
  invType: "CHARGE",
  terms: "30_DAYS",
  encodedBy: "ana",
  agent: "",
  discountCents: 0,
  totalCents: 123_000,
  lines: [
    { id: 1, productId: 11, sku: "CEM-40", name: "TEST CEMENT", unit: "BAG", qty: 4, priceCents: 26_500, discountCents: 0, amountCents: 106_000 },
    { id: 2, productId: 12, sku: "NAI-3", name: "TEST NAIL 3", unit: "KLS", qty: 2, priceCents: 8_500, discountCents: 0, amountCents: 17_000 },
  ],
  ...over,
});

async function open() {
  api.find.mockResolvedValue(invoice());
  render(<EditSalesScreen onExit={() => {}} />);
  fireEvent.change(screen.getByLabelText("Find"), { target: { value: "T0002dr" } });
  fireEvent.keyDown(screen.getByLabelText("Find"), { key: "Enter" });
  return within(await screen.findByRole("table", { name: "Invoice items" })).findByText("TEST CEMENT");
}

describe("EditSalesScreen (Transaction → Edit/Delete Cust. Sales Entry)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(salesApi).people.mockResolvedValue({ staff: ["ana", "ROMY"], agents: ["ana", "OLD NAME", "ROMY"], encoders: ["ana"] });
    vi.mocked(customersApi).search.mockResolvedValue([]);
    vi.mocked(papersApi).balance.mockResolvedValue(0);
    vi.mocked(papersApi).page.mockResolvedValue({
      total: 1,
      items: [{ at: invoice().soldAt, invRef: "T0002dr", party: "Sample Builders", invType: "CHARGE", totalCents: 123_000, item: "TEST CEMENT", unit: "BAG", qty: 4, lines: 2 }],
    });
  });

  it("an invoice is picked from the list, found by customer or item too; paid = Balance 0", async () => {
    api.find.mockResolvedValue(invoice());
    render(<EditSalesScreen onExit={() => {}} />);
    fireEvent.change(screen.getByLabelText("Find"), { target: { value: "cement" } });
    await waitFor(() => expect(vi.mocked(papersApi).page).toHaveBeenLastCalledWith("sale", "cement", 0, 50));
    fireEvent.click(await within(screen.getByRole("table", { name: "Saved invoices" })).findByText("T0002dr"));
    await waitFor(() => expect(screen.getByLabelText("Remarks").textContent).toBe("Paid"));
    expect(screen.getByLabelText("Balance").textContent).toBe("0.00");
  });

  it("while invoices are selected the right side only shows them; Clear brings the open one back", async () => {
    await open();
    fireEvent.click(await screen.findByLabelText("Select T0002dr"));
    expect(await screen.findByRole("table", { name: "Selected invoices" })).toBeTruthy();
    expect(screen.queryByLabelText("Customer")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete All" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(await screen.findByLabelText("Customer")).toBeTruthy();
  });

  it("a CHARGE invoice for a new customer offers + Add customer", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Customer"), { target: { value: "New Builders" } });
    expect(screen.getByRole("button", { name: "+ Add customer" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "CASH" }));
    expect(screen.queryByRole("button", { name: "+ Add customer" })).toBeNull();
  });

  it("SALES AGENT: picking a name saves it for the whole invoice and says so (8.4)", async () => {
    await open();
    api.setAgent.mockResolvedValue(invoice({ agent: "ROMY" }));
    const box = screen.getByLabelText("Sales Agent") as HTMLSelectElement;
    await within(box).findByRole("option", { name: "ROMY" });
    expect(within(box).queryByRole("option", { name: "OLD NAME" })).toBeNull(); // only who works here now
    fireEvent.change(box, { target: { value: "ROMY" } });
    expect(await screen.findByText("SALES AGENT ROMY set for INV REF NO T0002dr.")).toBeTruthy();
    expect(api.setAgent).toHaveBeenCalledWith(7, "ROMY");
    expect(box.value).toBe("ROMY");
  });

  it("finds the invoice by its Ref. Invoice Number and shows its row", async () => {
    await open();
    expect(api.find).toHaveBeenCalledWith("T0002dr");
    expect(screen.getByRole("heading", { name: "Inv No. T0002dr" })).toBeTruthy();
    expect((screen.getByLabelText("Customer") as HTMLInputElement).value).toBe("Sample Builders");
    expect(screen.getByLabelText("Total Amount").textContent).toBe("₱1,230.00");
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-05");
  });

  it("says when there is no such invoice", async () => {
    api.find.mockRejectedValue({ kind: "not_found", message: "There is no INV REF NO X9." });
    render(<EditSalesScreen onExit={() => {}} />);
    fireEvent.change(screen.getByLabelText("Find"), { target: { value: "X9" } });
    fireEvent.keyDown(screen.getByLabelText("Find"), { key: "Enter" });
    expect((await screen.findByRole("alert")).textContent).toContain("There is no INV REF NO X9.");
  });

  it("Edit → Qty and S-Price → Update asks, says what happens to stock, and saves", async () => {
    api.updateLine.mockResolvedValue(invoice({ totalCents: 92_000 }));
    fireEvent.click(await open());
    fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("S-Price"), { target: { value: "250" } });
    expect(screen.getByLabelText("Amount").textContent).toBe("750.00");
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    const ask = screen.getByRole("dialog");
    expect(ask.textContent).toContain("Are you sure, all detail are correct and final?");
    expect(ask.textContent).toContain("1 BAG goes back to stock.");
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("TEST CEMENT updated.")).toBeTruthy();
    expect(api.updateLine).toHaveBeenCalledWith(1, 3, 25_000);
    expect(screen.getByLabelText("Total Amount").textContent).toBe("₱920.00");
  });

  it("a Qty of 0 is refused: Delete Item takes an item off", async () => {
    fireEvent.click(await open());
    fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Delete Item");
    expect(api.updateLine).not.toHaveBeenCalled();
  });

  it("Delete Item and Delete All ask in their words", async () => {
    api.deleteLine.mockResolvedValue(invoice({ lines: invoice().lines.slice(1), totalCents: 17_000 }));
    api.deleteAll.mockResolvedValue("T0002dr");
    fireEvent.click(await open());
    fireEvent.click(screen.getByRole("button", { name: "Delete Item" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure, you want to delete this item?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText(/its Qty is back in stock/)).toBeTruthy();
    expect(api.deleteLine).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Delete All" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure, you want to delete all item?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("INV REF NO T0002dr deleted; every item is back in stock.")).toBeTruthy();
    expect(api.deleteAll).toHaveBeenCalledWith(7);
  });

  it("Edit on the invoice row changes Customer, Inv. Type and Terms", async () => {
    api.updateHeader.mockResolvedValue(invoice({ invType: "CASH", terms: "CASH", customer: "Cash / Walk-in" }));
    await open();
    fireEvent.click(screen.getByRole("radio", { name: "CASH" }));
    fireEvent.change(screen.getByLabelText("Customer"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("INV REF NO T0002dr updated.")).toBeTruthy();
    expect(api.updateHeader).toHaveBeenCalledWith({ saleId: 7, soldAt: invoice().soldAt, customer: "", invType: "CASH", terms: "CASH" });
  });
});
