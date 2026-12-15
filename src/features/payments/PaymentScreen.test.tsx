import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PaymentScreen, spread } from "./PaymentScreen";
import { partiesApi, paymentsApi, setupListsApi, type OpenInvoice, type PartyRow } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  partiesApi: { list: vi.fn() },
  paymentsApi: { unpaid: vi.fn(), save: vi.fn(), nextId: vi.fn(), nextCheck: vi.fn() },
  setupListsApi: { list: vi.fn() },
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

  it("Select all → Add → TOTAL AMOUNT; Compute → Save asks and saves", async () => {
    payments.save.mockResolvedValue({ id: 7, amountCents: 80_000, partyName: "SAMPLE BUILDERS", pdc: false } as never);
    render(<PaymentScreen party="customer" onExit={() => {}} />);
    await pickBuilders();
    expect(payments.unpaid).toHaveBeenCalledWith("customer", 2);
    expect((screen.getByLabelText("Payment ID") as HTMLInputElement).value).toBe("7");
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByLabelText("TOTAL AMOUNT").textContent).toBe("1,590.00");
    expect((screen.getByLabelText("TOTAL PAYMENT") as HTMLInputElement).value).toBe("1590.00");
    fireEvent.change(screen.getByLabelText("TOTAL PAYMENT"), { target: { value: "800" } });
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Compute" }));
    const toPay = screen.getByRole("table", { name: "Invoices to pay" });
    expect(within(toPay).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[3]!.textContent)).toEqual(["530.00", "270.00"]);
    fireEvent.change(screen.getByLabelText("Mode of Payment"), { target: { value: "Cash" } });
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

  it("Compute refuses more than the invoices picked", async () => {
    render(<PaymentScreen party="customer" onExit={() => {}} />);
    await pickBuilders();
    fireEvent.click(screen.getByRole("checkbox", { name: "Pick T0001" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByLabelText("TOTAL PAYMENT"), { target: { value: "600" } });
    fireEvent.click(screen.getByRole("button", { name: "Compute" }));
    expect(screen.getByRole("alert").textContent).toContain("more than the TOTAL AMOUNT");
  });

  it("a supplier check takes the bank's next Check Number", async () => {
    payments.nextCheck.mockResolvedValue("000120");
    render(<PaymentScreen party="supplier" onExit={() => {}} />);
    expect(await screen.findByRole("group", { name: "Supplier - Payment Entry" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Mode of Payment"), { target: { value: "Check" } });
    await waitFor(() => expect(screen.getByRole("option", { name: "TEST BANK" })).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "TEST BANK" } });
    await waitFor(() => expect((screen.getByLabelText("Check Number") as HTMLInputElement).value).toBe("000120"));
    expect(vi.mocked(setupListsApi).list).toHaveBeenCalledWith("bank_supplier", "", 0, 200);
  });

  it("Cash: Bank, Check Number and Check Date are off and say they are for Check; Check opens them", async () => {
    render(<PaymentScreen party="supplier" onExit={() => {}} />);
    const boxes = ["Bank", "Check Number", "Check Date"].map((l) => screen.getByLabelText(l) as HTMLInputElement);
    fireEvent.change(screen.getByLabelText("Mode of Payment"), { target: { value: "Cash" } });
    expect(boxes.map((b) => b.disabled)).toEqual([true, true, true]);
    expect(boxes[0]!.textContent).toContain("Check only");
    expect(boxes[1]!.placeholder).toBe("Check only");
    fireEvent.change(screen.getByLabelText("Mode of Payment"), { target: { value: "Check" } });
    expect(boxes.map((b) => b.disabled)).toEqual([false, false, false]);
    expect(boxes[1]!.placeholder).toBe("");
  });
});
