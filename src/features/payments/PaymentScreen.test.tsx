import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PaymentScreen, spread } from "./PaymentScreen";
import { partiesApi, paymentsApi, setupListsApi, type OpenInvoice, type PartyRow } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  partiesApi: { list: vi.fn() },
  paymentsApi: { unpaid: vi.fn(), save: vi.fn(), nextId: vi.fn(), nextCheck: vi.fn() },
  setupListsApi: { list: vi.fn(), save: vi.fn(), addCustomerBank: vi.fn() },
}));
const parties = vi.mocked(partiesApi);
const payments = vi.mocked(paymentsApi);

// Made-up customer and invoices (never real store data).
const builders: PartyRow = { id: 2, code: "12", name: "SAMPLE BUILDERS", address: "", contact: "", creditLimitCents: 0, balanceCents: 159_000, pdcCents: 0 };
const inv = (id: number, ref: string, day: number, balance: number): OpenInvoice => ({
  id, invRef: ref, at: new Date(2026, 10, day).getTime(), dueAt: new Date(2026, 11, day).getTime(), totalCents: balance, paidCents: 0, balanceCents: balance,
});

async function pickBuilders() {
  fireEvent.click(await within(screen.getByRole("table", { name: "Customers" })).findByText("SAMPLE BUILDERS"));
  return within(screen.getByRole("table", { name: "Unpaid invoices" })).findByText("T0001");
}

describe("PaymentScreen (Transaction → Payment ▸ Customer)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    parties.list.mockResolvedValue({ items: [builders], total: 1 });
    payments.unpaid.mockResolvedValue([inv(10, "T0001", 1, 53_000), inv(11, "T0002", 5, 106_000)]);
    payments.nextId.mockResolvedValue(7);
    vi.mocked(setupListsApi).list.mockResolvedValue({ items: [{ id: 1, name: "TEST BANK", number: "" }], total: 1 } as never);
  });

  it("spreads the payment oldest first", () => {
    expect(spread(80_000, [inv(1, "a", 1, 53_000), inv(2, "b", 2, 106_000)])).toEqual([53_000, 27_000]);
  });

  it("Select all → Add → TOTAL AMOUNT; splits live → Save asks and saves", async () => {
    payments.save.mockResolvedValue({ id: 7, amountCents: 80_000, partyName: "SAMPLE BUILDERS", pdc: false } as never);
    render(<PaymentScreen party="customer" onExit={() => {}} />);
    await pickBuilders();
    expect(payments.unpaid).toHaveBeenCalledWith("customer", 2);
    expect(screen.getByLabelText("Payment ID").textContent).toContain("7");
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByLabelText("TOTAL AMOUNT").textContent).toBe("1,590.00");
    expect((screen.getByLabelText("TOTAL PAYMENT") as HTMLInputElement).value).toBe("1590.00");
    fireEvent.change(screen.getByLabelText("TOTAL PAYMENT"), { target: { value: "800" } });
    // Split updates automatically oldest first (no Compute button needed).
    const toPay = screen.getByRole("table", { name: "Invoices to pay" });
    expect(within(toPay).getAllByRole("row").slice(1).map((r) => (within(r).getByRole("textbox") as HTMLInputElement).value)).toEqual(["530.00", "270.00"]);
    // Cash is selected by default; missing OR Number says so.
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toContain("OR Number");
    fireEvent.change(screen.getByLabelText("OR Number"), { target: { value: "OR-55" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure all detail are correct and final?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Payment ID 7 saved: ₱800.00 from SAMPLE BUILDERS.")).toBeTruthy();
    expect(payments.save).toHaveBeenCalledWith(
      expect.objectContaining({ party: "customer", partyId: 2, mode: "Cash", orNo: "OR-55", amountCents: 80_000, invoices: [10, 11], checkDate: null }),
    );
  });

  it("typing an amount on one invoice pays only that part (one invoice, three checks)", async () => {
    payments.save.mockResolvedValue({ id: 7, amountCents: 20_000, partyName: "SAMPLE BUILDERS", pdc: false } as never);
    render(<PaymentScreen party="customer" onExit={() => {}} />);
    await pickBuilders();
    fireEvent.click(screen.getByRole("checkbox", { name: "Pick T0001" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByLabelText("Payment on T0001"), { target: { value: "200" } });
    // TOTAL PAYMENT follows the typed amounts.
    expect((screen.getByLabelText("TOTAL PAYMENT") as HTMLInputElement).value).toBe("200.00");
    fireEvent.change(screen.getByLabelText("OR Number"), { target: { value: "OR-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await screen.findByText(/Payment ID 7 saved/);
    expect(payments.save).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 20_000, invoices: [10], parts: [{ invoiceId: 10, amountCents: 20_000 }] }),
    );
  });

  it("an amount over an invoice's balance is allowed after a warning, and says so when saved", async () => {
    payments.save.mockResolvedValue({ id: 7, amountCents: 60_000, partyName: "SAMPLE BUILDERS", pdc: false } as never);
    render(<PaymentScreen party="customer" onExit={() => {}} />);
    await pickBuilders();
    fireEvent.click(screen.getByRole("checkbox", { name: "Pick T0001" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByLabelText("Payment on T0001"), { target: { value: "600" } });
    expect(screen.getByRole("status", { name: "Over the balance" }).textContent).toContain("70.00 above the invoice balance");
    fireEvent.change(screen.getByLabelText("OR Number"), { target: { value: "OR-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("dialog").textContent).toContain("MORE than the invoice balance");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await screen.findByText(/Payment ID 7 saved/);
    expect(payments.save).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 60_000, allowOver: true, parts: [{ invoiceId: 10, amountCents: 60_000 }] }),
    );
  });

  it("a TOTAL PAYMENT above everything owed puts the extra on the newest invoice, after a warning", async () => {
    render(<PaymentScreen party="customer" onExit={() => {}} />);
    await pickBuilders();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByLabelText("TOTAL PAYMENT"), { target: { value: "1600" } });
    const toPay = screen.getByRole("table", { name: "Invoices to pay" });
    expect(within(toPay).getAllByRole("textbox").map((i) => (i as HTMLInputElement).value)).toEqual(["530.00", "1070.00"]);
    expect(screen.getByRole("status", { name: "Over the balance" }).textContent).toContain("10.00 above the invoice balance");
  });

  it("a supplier check takes the bank's next Check Number", async () => {
    payments.nextCheck.mockResolvedValue("000120");
    render(<PaymentScreen party="supplier" onExit={() => {}} />);
    expect(await screen.findByRole("group", { name: "Supplier - Payment Entry" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Check" }));
    await waitFor(() => expect(screen.getByRole("option", { name: "TEST BANK" })).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "TEST BANK" } });
    await waitFor(() => expect((screen.getByLabelText("Check Number") as HTMLInputElement).value).toBe("000120"));
    expect(vi.mocked(setupListsApi).list).toHaveBeenCalledWith("bank_supplier", "", 0, 200);
  });

  it("Cash: Bank, Check Number and Check Date are off and say they are for Check; Check opens them", async () => {
    render(<PaymentScreen party="supplier" onExit={() => {}} />);
    const boxes = ["Bank", "Check Number", "Check Date"].map((l) => screen.getByLabelText(l) as HTMLInputElement);
    expect(boxes.map((b) => b.disabled)).toEqual([true, true, true]);
    expect(boxes[0]!.textContent).toContain("Check only");
    expect(boxes[1]!.placeholder).toBe("Check only");
    fireEvent.click(screen.getByRole("radio", { name: "Check" }));
    expect(boxes.map((b) => b.disabled)).toEqual([false, false, false]);
    expect(boxes[1]!.placeholder).toBe("");
  });

  it("+ Add new bank… adds a customer's bank and picks it, without leaving the payment", async () => {
    vi.mocked(setupListsApi).addCustomerBank.mockResolvedValue({ id: 9, name: "SAMPLE BANK", number: "", items: 0 });
    render(<PaymentScreen party="customer" onExit={() => {}} />);
    fireEvent.click(screen.getByRole("radio", { name: "Check" }));
    await screen.findByRole("option", { name: "TEST BANK" });
    const bank = screen.getByLabelText("Bank") as HTMLSelectElement;
    const add = () => fireEvent.change(bank, { target: { value: (screen.getByRole("option", { name: "+ Add new bank…" }) as HTMLOptionElement).value } });
    add();
    const dialog = screen.getByRole("dialog", { name: "Add a customer's bank" });
    expect(within(dialog).queryByLabelText("Next check number")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Add bank" }));
    expect(within(dialog).getByRole("alert").textContent).toContain("Type the Bank Name.");
    fireEvent.change(within(dialog).getByLabelText("Bank Name"), { target: { value: " SAMPLE  BANK " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add bank" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(setupListsApi.addCustomerBank).toHaveBeenCalledWith("SAMPLE BANK");
    expect(bank.value).toBe("SAMPLE BANK");
    // One already in the list is only picked.
    add();
    fireEvent.change(screen.getByLabelText("Bank Name"), { target: { value: "test bank" } });
    fireEvent.click(screen.getByRole("button", { name: "Add bank" }));
    expect(bank.value).toBe("TEST BANK");
    expect(setupListsApi.addCustomerBank).toHaveBeenCalledTimes(1);
  });

  it("our own new bank also takes the next check number, and fills it in", async () => {
    vi.mocked(setupListsApi).save.mockResolvedValue({ id: 9, name: "SAMPLE BANK", number: "000501", items: 0 });
    payments.nextCheck.mockResolvedValue("000501");
    render(<PaymentScreen party="supplier" onExit={() => {}} />);
    fireEvent.click(screen.getByRole("radio", { name: "Check" }));
    fireEvent.change(screen.getByLabelText("Bank"), { target: { value: (screen.getByRole("option", { name: "+ Add new bank…" }) as HTMLOptionElement).value } });
    fireEvent.change(screen.getByLabelText("Bank Name"), { target: { value: "SAMPLE BANK" } });
    fireEvent.change(screen.getByLabelText("Next check number"), { target: { value: "000501" } });
    fireEvent.click(screen.getByRole("button", { name: "Add bank" }));
    await waitFor(() => expect((screen.getByLabelText("Check Number") as HTMLInputElement).value).toBe("000501"));
    expect(setupListsApi.save).toHaveBeenCalledWith("bank_supplier", null, "SAMPLE BANK", "000501");
  });

  it("a cashier can't add one of our banks: the list says who to ask", async () => {
    render(<PaymentScreen party="supplier" mayAddBank={false} onExit={() => {}} />);
    fireEvent.click(screen.getByRole("radio", { name: "Check" }));
    expect(screen.queryByRole("option", { name: "+ Add new bank…" })).toBeNull();
    expect((screen.getByRole("option", { name: /Ask an encoder or the admin/ }) as HTMLOptionElement).disabled).toBe(true);
  });
});
