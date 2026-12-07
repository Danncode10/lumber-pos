import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ArLedgerScreen } from "./ArLedgerScreen";
import { ledgerApi, partiesApi, type ArLedger } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  partiesApi: { list: vi.fn() },
  ledgerApi: { page: vi.fn() },
}));
const parties = vi.mocked(partiesApi);
const api = vi.mocked(ledgerApi);

// Made-up customer (never real store data).
const builder = { id: 7, code: "1001", name: "SAMPLE BUILDERS", address: "Test St.", contact: "", creditLimitCents: 5_000_000, balanceCents: 0, pdcCents: 0 };
const at = new Date(2026, 10, 20, 12).getTime();
const ledger: ArLedger = {
  name: "SAMPLE BUILDERS",
  address: "Test St.",
  creditLimitCents: 5_000_000,
  pdcCents: 60_000,
  balanceCents: 46_000,
  total: 3,
  items: [
    { at, invNo: "T0001", description: "Payment", debitCents: 0, creditCents: 60_000, balanceCents: 46_000, mode: "Check", bank: "TEST BANK", checkNo: "000123", checkDate: at, orNo: "OR-1" },
    { at, invNo: "T0001", description: "CHARGE", debitCents: 106_000, creditCents: 0, balanceCents: 106_000, mode: "", bank: "", checkNo: "", checkDate: null, orNo: "" },
  ],
};

describe("AR Ledger - Customer", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    parties.list.mockResolvedValue({ items: [builder], total: 1 });
  });

  it("click a customer → Display Ledger → its lines, CREDIT LIMIT and Total PDC", async () => {
    api.page.mockResolvedValue(ledger);
    render(<ArLedgerScreen party="customer" onExit={() => {}} />);
    fireEvent.click(await screen.findByText("SAMPLE BUILDERS"));
    fireEvent.click(screen.getByRole("button", { name: "Display Ledger" }));
    const grid = screen.getByRole("table", { name: "Ledger" });
    expect(await within(grid).findByText("OR-1")).toBeTruthy();
    expect(api.page).toHaveBeenCalledWith("customer", 7, 0, 100);
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent).slice(0, 6)).toEqual(["Date", "Inv. No.", "Description", "Debit", "Credit", "Avail Bal."]);
    expect(screen.getByLabelText("CREDIT LIMIT").textContent).toBe("50,000.00");
    expect(screen.getByLabelText("Total PDC").textContent).toBe("600.00");
    expect(within(grid).getByText("Showing the newest 2 of 3 lines.", { exact: false })).toBeTruthy();
  });

  it("Display Ledger with nobody picked says so; a supplier has no CREDIT LIMIT", async () => {
    render(<ArLedgerScreen party="supplier" onExit={() => {}} />);
    await screen.findByText("SAMPLE BUILDERS");
    fireEvent.click(screen.getByRole("button", { name: "Display Ledger" }));
    expect(screen.getByRole("alert").textContent).toContain("Click a supplier in the list first.");
    expect(screen.queryByLabelText("CREDIT LIMIT")).toBeNull();
  });
});
