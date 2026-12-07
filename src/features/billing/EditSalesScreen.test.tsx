import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { EditSalesScreen } from "./EditSalesScreen";
import { salesApi, saleEditApi, type EditInvoice } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  saleEditApi: { find: vi.fn(), updateLine: vi.fn(), deleteLine: vi.fn(), deleteAll: vi.fn(), updateHeader: vi.fn(), setAgent: vi.fn() },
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
  fireEvent.change(screen.getByLabelText("Ref. Invoice Number"), { target: { value: "T0002dr" } });
  fireEvent.keyDown(screen.getByLabelText("Ref. Invoice Number"), { key: "Enter" });
  return within(screen.getByRole("table", { name: "Invoice items" })).findByText("TEST CEMENT");
}

describe("EditSalesScreen (Transaction → Edit/Delete Cust. Sales Entry)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(salesApi).people.mockResolvedValue({ agents: ["ROMY", "ana"], encoders: ["ana"] });
  });

  it("SALES AGENT: picking a name saves it for the whole invoice and says so (8.4)", async () => {
    await open();
    api.setAgent.mockResolvedValue(invoice({ agent: "ROMY" }));
    const box = screen.getByLabelText("SALES AGENT") as HTMLSelectElement;
    await within(box).findByRole("option", { name: "ROMY" });
    fireEvent.change(box, { target: { value: "ROMY" } });
    expect(await screen.findByText("SALES AGENT ROMY set for INV REF NO T0002dr.")).toBeTruthy();
    expect(api.setAgent).toHaveBeenCalledWith(7, "ROMY");
    expect(box.value).toBe("ROMY");
  });

  it("finds the invoice by its Ref. Invoice Number and shows its row", async () => {
    await open();
    expect(api.find).toHaveBeenCalledWith("T0002dr");
    expect((screen.getByLabelText("Inv No.") as HTMLInputElement).value).toBe("T0002dr");
    expect((screen.getByLabelText("Customer") as HTMLInputElement).value).toBe("Sample Builders");
    expect((screen.getByLabelText("Total Amount") as HTMLInputElement).value).toBe("1,230.00");
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-05");
  });

  it("says when there is no such invoice", async () => {
    api.find.mockRejectedValue({ kind: "notFound", message: "There is no INV REF NO X9." });
    render(<EditSalesScreen onExit={() => {}} />);
    fireEvent.change(screen.getByLabelText("Ref. Invoice Number"), { target: { value: "X9" } });
    fireEvent.click(screen.getByRole("button", { name: "Find" }));
    expect((await screen.findByRole("alert")).textContent).toContain("There is no INV REF NO X9.");
  });

  it("Edit → Qty and S-Price → Update asks, says what happens to stock, and saves", async () => {
    api.updateLine.mockResolvedValue(invoice({ totalCents: 92_000 }));
    fireEvent.click(await open());
    const [editItem] = screen.getAllByRole("button", { name: "Edit" });
    fireEvent.click(editItem!);
    fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("S-Price"), { target: { value: "250" } });
    expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("750.00");
    fireEvent.click(screen.getAllByRole("button", { name: "Update" })[0]!);
    const ask = screen.getByRole("dialog");
    expect(ask.textContent).toContain("Are you sure, all detail are correct and final?");
    expect(ask.textContent).toContain("1 BAG goes back to stock.");
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("status")).textContent).toBe("TEST CEMENT updated.");
    expect(api.updateLine).toHaveBeenCalledWith(1, 3, 25_000);
    expect((screen.getByLabelText("Total Amount") as HTMLInputElement).value).toBe("920.00");
  });

  it("a Qty of 0 is refused: Delete Item takes an item off", async () => {
    fireEvent.click(await open());
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
    fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "0" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Update" })[0]!);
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
    expect((await screen.findByRole("status")).textContent).toContain("back in stock");
    expect(api.deleteLine).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Delete All" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure, you want to delete all item?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("status")).textContent).toBe("INV REF NO T0002dr deleted; every item is back in stock.");
    expect(api.deleteAll).toHaveBeenCalledWith(7);
  });

  it("Edit on the invoice row changes Customer, Inv. Type and Terms", async () => {
    api.updateHeader.mockResolvedValue(invoice({ invType: "CASH", terms: "CASH", customer: "Cash / Walk-in" }));
    await open();
    const edits = screen.getAllByRole("button", { name: "Edit" });
    fireEvent.click(edits[1]!);
    fireEvent.change(screen.getByLabelText("Inv. Type"), { target: { value: "CASH" } });
    fireEvent.change(screen.getByLabelText("Customer"), { target: { value: "" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Update" })[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("status")).textContent).toBe("INV REF NO T0002dr updated.");
    expect(api.updateHeader).toHaveBeenCalledWith({ saleId: 7, soldAt: invoice().soldAt, customer: "", invType: "CASH", terms: "CASH" });
  });
});
