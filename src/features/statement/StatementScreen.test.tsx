import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { StatementScreen } from "./StatementScreen";
import { partiesApi, paymentsApi, statementApi, type OpenInvoice, type Statement } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  partiesApi: { list: vi.fn() },
  paymentsApi: { unpaid: vi.fn() },
  statementApi: { compute: vi.fn(), history: vi.fn() },
}));

// Made-up customer and invoices (never real store data).
const day = (d: number) => new Date(2026, 10, d, 12).getTime();
const invoices: OpenInvoice[] = [
  { id: 1, invRef: "T0001", at: day(2), dueAt: day(30), totalCents: 106_000, paidCents: 60_000, balanceCents: 46_000 },
  { id: 2, invRef: "T0002", at: day(9), dueAt: day(30), totalCents: 26_500, paidCents: 0, balanceCents: 26_500 },
];
const both: Statement = {
  name: "SAMPLE BUILDERS",
  address: "Sample Town",
  lines: [
    { saleId: 1, at: day(2), invRef: "T0001", dueAt: day(30), amountCents: 106_000, paidCents: 60_000, balanceCents: 46_000, runningCents: 46_000 },
    { saleId: 2, at: day(9), invRef: "T0002", dueAt: day(30), amountCents: 26_500, paidCents: 0, balanceCents: 26_500, runningCents: 72_500 },
  ],
  totalCents: 72_500,
};

describe("Statement of Account - Customer", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(partiesApi.list).mockResolvedValue({ items: [{ id: 7, code: "1001", name: "SAMPLE BUILDERS", address: "", contact: "", creditLimitCents: 0, balanceCents: 0, pdcCents: 0 }], total: 1 });
    vi.mocked(paymentsApi.unpaid).mockResolvedValue(invoices);
    vi.mocked(statementApi.compute).mockResolvedValue(both);
  });

  it("Select all puts the unpaid invoices From–to on the statement; PLEASE PAY is their balance", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<StatementScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByText("SAMPLE BUILDERS"));
    const unpaid = screen.getByRole("table", { name: "Customers Unpaid Inv" });
    expect(await within(unpaid).findByText("T0002")).toBeTruthy();
    expect((screen.getByLabelText("From") as HTMLInputElement).value).toBe("2026-11-02");
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(statementApi.compute).toHaveBeenCalledWith(7, [1, 2]);
    const st = screen.getByRole("table", { name: "Statement" });
    expect(await within(st).findByText("725.00")).toBeTruthy();
    expect(screen.getByLabelText("PLEASE PAY THE AMOUNT OF").textContent).toBe("725.00");
    fireEvent.click(screen.getByRole("button", { name: "Print" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Statement of Account" })).getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });

  it("Add one invoice, refuse it twice, Remove takes it off", async () => {
    vi.mocked(statementApi.compute).mockResolvedValue({ ...both, lines: [both.lines[1]!], totalCents: 26_500 });
    render(<StatementScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByText("SAMPLE BUILDERS"));
    fireEvent.click(await within(screen.getByRole("table", { name: "Customers Unpaid Inv" })).findByText("T0002"));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(statementApi.compute).toHaveBeenCalledWith(7, [2]);
    const st = screen.getByRole("table", { name: "Statement" });
    const line = await within(st).findByText("T0002");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByText("Inv no T0002 is already on the statement.")).toBeTruthy();
    fireEvent.click(line);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(statementApi.compute).toHaveBeenLastCalledWith(7, []);
  });

  it("the payment history shows the picked invoice's payments", async () => {
    vi.mocked(statementApi.history).mockResolvedValue([{ at: day(5), invRef: "T0001", amountCents: 60_000, balanceCents: 46_000, mode: "Cash", paymentId: "3", bank: "", checkNo: "", checkDate: null, orNo: "OR-1" }]);
    render(<StatementScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByText("SAMPLE BUILDERS"));
    fireEvent.click(screen.getByRole("tab", { name: "Customer - Invoice Payment History" }));
    expect(screen.getByText("Click an invoice in Customers Unpaid Inv first.")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Customers Unpaid Inv" }));
    fireEvent.click(await screen.findByText("T0001"));
    fireEvent.click(screen.getByRole("tab", { name: "Customer - Invoice Payment History" }));
    expect(await screen.findByText("OR-1")).toBeTruthy();
    expect(statementApi.history).toHaveBeenCalledWith(1);
  });
});
