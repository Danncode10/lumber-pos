import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ViewSalesEntryScreen } from "./ViewSalesEntryScreen";
import { reportsApi, salesApi, type EntryPage, type EntryRow } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  salesApi: { entries: vi.fn(), get: vi.fn() },
  reportsApi: { exportCsv: vi.fn() },
}));
const sales = vi.mocked(salesApi);
const reports = vi.mocked(reportsApi);

// Made-up lines (never real store data).
const row = (over: Partial<EntryRow>): EntryRow => ({
  saleId: 1, soldAt: new Date(2026, 11, 4, 9).getTime(), invNo: "T-1", customer: "Cash / Walk-in", description: "TEST ADHESIVE",
  qty: 3, unitCostCents: 24_500, priceCents: 27_500, cashCents: 82_500, creditCents: 0, netCents: 9_000, freightCents: 0,
  cmCents: 3_000, tcmCents: 9_000, costCents: 73_500, ...over,
});
const PAGE: EntryPage = {
  rows: [row({}), row({ saleId: 2, invNo: "T-2", customer: "Sample Builders", description: "TEST GROUT", qty: 1, unitCostCents: 6_205, priceCents: 12_500, cashCents: 0, creditCents: 12_500, netCents: 6_295, cmCents: 6_295, tcmCents: 6_295, costCents: 6_205 })],
  totalRows: 2,
  totals: { cashCents: 82_500, costCents: 79_705, creditCents: 12_500, profitCents: 15_295 },
};

describe("ViewSalesEntryScreen (View Customer Sales Entry)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sales.entries.mockResolvedValue(PAGE);
  });

  it("shows the old screen's columns, one row per item, and the four totals", async () => {
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST GROUT");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Trandate", "Inv. no", "Customer", "Description", "Qty", "Unit Cost", "S-Price", "Cash", "Credit", "Net", "Freight", "Cm", "Tcm",
    ]);
    const first = screen.getByText("TEST ADHESIVE").closest("tr")!;
    expect(within(first).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "12/04/2026", "T-1", "Cash / Walk-in", "TEST ADHESIVE", "3.00", "245.00", "275.00", "825.00", "0.00", "90.00", "0.00", "30.00", "90.00",
    ]);
    expect(screen.getByLabelText("Total Cash").textContent).toBe("825.00");
    expect(screen.getByLabelText("Total Credit").textContent).toBe("125.00");
    expect(screen.getByLabelText("Total Cost").textContent).toBe("797.05");
    expect(screen.getByLabelText("Total Profit").textContent).toBe("152.95");
    for (const name of ["Display", "Display by Description", "PRINT-Summary", "Exit", "Download sales CSV"]) expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  it("Display by Description re-sorts; a date range is shown only after Display", async () => {
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST GROUT");
    expect(sales.entries).toHaveBeenLastCalledWith(expect.any(Number), expect.any(Number), false);
    fireEvent.click(screen.getByRole("button", { name: "Display by Description" }));
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(expect.any(Number), expect.any(Number), true));
    const calls = sales.entries.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Trandate from"), { target: { value: "2026-12-01" } });
    expect(sales.entries).toHaveBeenCalledTimes(calls);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(new Date(2026, 11, 1).getTime(), expect.any(Number), false));
    fireEvent.change(screen.getByLabelText("Trandate to"), { target: { value: "2026-11-30" } });
    expect(screen.getByText(/must be on or after/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Display" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("downloads the lines as CSV and shows where it was saved", async () => {
    reports.exportCsv.mockResolvedValue("/Users/x/Downloads/sales-entry.csv");
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST GROUT");
    fireEvent.click(screen.getByRole("button", { name: "Download sales CSV" }));
    expect(await screen.findByText(/Saved to/)).toBeTruthy();
    expect(reports.exportCsv).toHaveBeenCalledWith(expect.objectContaining({ period: "day" }), "salesEntry", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it("an empty day says so; an error can be retried", async () => {
    sales.entries.mockRejectedValueOnce({ kind: "db", message: "Could not read the sales." }).mockResolvedValueOnce({ rows: [], totalRows: 0, totals: { cashCents: 0, costCents: 0, creditCents: 0, profitCents: 0 } });
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /try again|retry/i }));
    expect(await screen.findByText(/No sales on/)).toBeTruthy();
  });
});
