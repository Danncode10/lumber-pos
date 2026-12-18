import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ViewSalesEntryScreen } from "./ViewSalesEntryScreen";
import { UserContext } from "../auth/AuthGate";

const NOBODY = { agent: "", encoder: "" };
import { reportsApi, salesApi, type EntryPage, type EntryRow } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  salesApi: { entries: vi.fn(), get: vi.fn(), people: vi.fn() },
  NOBODY: { agent: "", encoder: "" },
  reportsApi: { exportCsv: vi.fn() },
}));
const sales = vi.mocked(salesApi);
const reports = vi.mocked(reportsApi);

// Made-up lines (never real store data).
const row = (over: Partial<EntryRow>): EntryRow => ({
  saleId: 1, soldAt: new Date(2026, 11, 4, 9).getTime(), invNo: "T-1", customer: "Cash / Walk-in", description: "TEST ADHESIVE",
  qty: 3, unitCostCents: 24_500, priceCents: 27_500, cashCents: 82_500, creditCents: 0, netCents: 9_000, freightCents: 0,
  cmCents: 3_000, tcmCents: 9_000, costCents: 73_500, paymentMethod: "Cash", reference: "", ...over,
});
const PAGE: EntryPage = {
  rows: [row({}), row({ saleId: 2, invNo: "T-2", customer: "Sample Builders", description: "TEST GROUT", qty: 1, unitCostCents: 6_205, priceCents: 12_500, cashCents: 0, creditCents: 12_500, netCents: 6_295, cmCents: 6_295, tcmCents: 6_295, costCents: 6_205, paymentMethod: "BankTransfer", reference: "BT-55" })],
  totalRows: 2,
  totals: { cashCents: 82_500, costCents: 79_705, creditCents: 12_500, profitCents: 15_295 },
};

describe("ViewSalesEntryScreen (View Customer Sales Entry)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sales.entries.mockResolvedValue(PAGE);
  });

  it("View Customer Sales-Agent: SALES AGENT or ENCODER, each with its Display, keeps only their lines (8.4)", async () => {
    sales.people.mockResolvedValue({ staff: ["ana"], agents: ["ana", "ROMY"], encoders: ["ana"] });
    render(<ViewSalesEntryScreen byAgent store={null} onExit={() => {}} />);
    await screen.findByText("TEST GROUT");
    expect(sales.entries.mock.calls[0]![5]).toEqual({ agent: "", encoder: "" });
    expect(screen.queryByRole("button", { name: "Display by Description" })).toBeNull();
    expect(screen.getByRole("group", { name: "Only on old sales" }).textContent).toBe("ROMY");
    fireEvent.change(screen.getByLabelText("SALES AGENT"), { target: { value: "ROMY" } });
    fireEvent.click(screen.getByRole("button", { name: "Display SALES AGENT" }));
    await waitFor(() => expect(sales.entries.mock.lastCall![5]).toEqual({ agent: "ROMY", encoder: "" }));
    expect(screen.getByText("Showing SALES AGENT ROMY")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("ENCODER"), { target: { value: "ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Display ENCODER" }));
    await waitFor(() => expect(sales.entries.mock.lastCall![5]).toEqual({ agent: "", encoder: "ana" }));
  });

  it("shows the old screen's columns, one row per item, and the four totals", async () => {
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST GROUT");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Trandate", "Inv. no", "Customer", "Description", "Qty", "Unit Cost", "S-Price", "Cash", "Credit", "Net", "Freight", "Cm", "Tcm", "Mode of Payment", "Ref No.",
    ]);
    const first = screen.getByText("TEST ADHESIVE").closest("tr")!;
    expect(within(first).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "12/04/2026", "T-1", "Cash / Walk-in", "TEST ADHESIVE", "3", "₱245.00", "₱275.00", "₱825.00", "₱0.00", "₱90.00", "₱0.00", "₱30.00", "₱90.00", "Cash", "",
    ]);
    const second = screen.getByText("TEST GROUT").closest("tr")!;
    expect(within(second).getAllByRole("cell").slice(-2).map((c) => c.textContent)).toEqual(["Bank transfer", "BT-55"]);
    expect(screen.getByLabelText("Total Cash").textContent).toBe("₱825.00");
    expect(screen.getByLabelText("Total Credit").textContent).toBe("₱125.00");
    expect(screen.getByLabelText("Total Cost").textContent).toBe("₱797.05");
    expect(screen.getByLabelText("Total Profit").textContent).toBe("₱152.95");
    for (const name of ["Display by Description", "PRINT-Summary", "Exit", "Download sales CSV"]) expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  it("an encoder or cashier sees no profit: no Net, Cm, Tcm or Total Profit (owner, 2026-12-18)", async () => {
    render(
      <UserContext.Provider value={{ id: 2, username: "ena", staffName: "Sample Ena", level: "encoder" }}>
        <ViewSalesEntryScreen store={null} onExit={() => {}} />
      </UserContext.Provider>,
    );
    await screen.findByText("TEST GROUT");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Trandate", "Inv. no", "Customer", "Description", "Qty", "Unit Cost", "S-Price", "Cash", "Credit", "Freight", "Mode of Payment", "Ref No.",
    ]);
    const first = screen.getByText("TEST ADHESIVE").closest("tr")!;
    expect(within(first).getAllByRole("cell")).toHaveLength(12);
    expect(screen.queryByLabelText("Total Profit")).toBeNull();
    expect(screen.getByLabelText("Total Cash").textContent).toBe("₱825.00");
  });

  it("Display by Description turns the sort on and off; a typed Trandate shows at once and greys Daily", async () => {
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST GROUT");
    expect(sales.entries).toHaveBeenLastCalledWith(expect.any(Number), expect.any(Number), false, 0, 200, NOBODY);
    const byDesc = screen.getByRole("button", { name: "Display by Description" });
    fireEvent.click(byDesc);
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(expect.any(Number), expect.any(Number), true, 0, 200, NOBODY));
    expect(byDesc.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Daily" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(screen.getByLabelText("Trandate from"), { target: { value: "2026-12-01" } });
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(new Date(2026, 11, 1).getTime(), expect.any(Number), true, 0, 200, NOBODY));
    expect(screen.getByRole("button", { name: "Daily" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(byDesc);
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(new Date(2026, 11, 1).getTime(), expect.any(Number), false, 0, 200, NOBODY));
    const calls = sales.entries.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Trandate to"), { target: { value: "2026-11-30" } });
    expect(screen.getByText(/must be on or after/)).toBeTruthy();
    expect(sales.entries).toHaveBeenCalledTimes(calls);
    // Daily again lights up the period and loads it.
    fireEvent.click(screen.getByRole("button", { name: "Daily" }));
    expect(screen.getByRole("button", { name: "Daily" }).getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => expect(sales.entries.mock.calls.length).toBeGreaterThan(calls));
  });

  it("loads the newest lines first and the next page with Show more; the totals count every line", async () => {
    const page1: EntryPage = { ...PAGE, rows: [row({ invNo: "N-3", description: "TEST NEWEST" })], totalRows: 3 };
    const page2: EntryPage = { ...PAGE, rows: [row({ invNo: "N-2", description: "TEST OLDER" }), row({ invNo: "N-1", description: "TEST OLDEST" })], totalRows: 3 };
    sales.entries.mockResolvedValueOnce(page1).mockResolvedValueOnce(page2);
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST NEWEST");
    expect(screen.getByText(/Showing the newest 1 of 3 lines/)).toBeTruthy();
    expect(screen.getByLabelText("Total Cash").textContent).toBe("₱825.00");
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByText("TEST OLDEST");
    expect(sales.entries).toHaveBeenLastCalledWith(expect.any(Number), expect.any(Number), false, 1, 200, NOBODY);
    const descs = within(screen.getByRole("table", { name: "Customer sales entries" })).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[3]!.textContent);
    expect(descs).toEqual(["TEST NEWEST", "TEST OLDER", "TEST OLDEST"]);
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("an answer for an older Trandate that arrives late is dropped", async () => {
    let late: (p: EntryPage) => void = () => {};
    sales.entries.mockImplementationOnce(() => new Promise<EntryPage>((r) => (late = r)));
    sales.entries.mockResolvedValueOnce({ ...PAGE, rows: [row({ description: "TEST NOW" })], totalRows: 1 });
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Monthly" }));
    await screen.findByText("TEST NOW");
    late({ ...PAGE, rows: [row({ description: "TEST STALE" })], totalRows: 1 });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("TEST STALE")).toBeNull();
  });

  it("downloads the lines as CSV and shows where it was saved", async () => {
    reports.exportCsv.mockResolvedValue("/Users/x/Downloads/sales-entry.csv");
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST GROUT");
    fireEvent.click(screen.getByRole("button", { name: "Download sales CSV" }));
    expect(await screen.findByText(/Saved in Downloads/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
    expect(reports.exportCsv).toHaveBeenCalledWith(expect.objectContaining({ period: "day" }), "salesEntry", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it("an empty day says so; an error can be retried", async () => {
    sales.entries.mockRejectedValueOnce({ kind: "db", message: "Could not read the sales." }).mockResolvedValueOnce({ rows: [], totalRows: 0, totals: { cashCents: 0, costCents: 0, creditCents: 0, profitCents: 0 } });
    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /try again|retry/i }));
    expect(await screen.findByText(/No sales on/)).toBeTruthy();
  });

  it("Daily / Monthly / Yearly and previous / next set Trandate from/to, load right away, and CSV uses that range", async () => {
    reports.exportCsv.mockResolvedValue("/Users/x/Downloads/sales-entry-month.csv");
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const pad = (n: number) => String(n).padStart(2, "0");
    const lastDay = new Date(y, m + 1, 0).getDate();
    const monthFrom = `${y}-${pad(m + 1)}-01`;
    const monthTo = `${y}-${pad(m + 1)}-${pad(lastDay)}`;
    const monthStartMs = new Date(y, m, 1).getTime();
    const monthEndMs = new Date(y, m + 1, 1).getTime();

    const prevDate = new Date(y, m - 1, 1);
    const py = prevDate.getFullYear();
    const pm = prevDate.getMonth();
    const prevLast = new Date(py, pm + 1, 0).getDate();
    const prevFrom = `${py}-${pad(pm + 1)}-01`;
    const prevTo = `${py}-${pad(pm + 1)}-${pad(prevLast)}`;
    const prevStartMs = new Date(py, pm, 1).getTime();
    const prevEndMs = new Date(py, pm + 1, 1).getTime();

    render(<ViewSalesEntryScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST GROUT");

    // Keep Display by Description sort when switching periods.
    fireEvent.click(screen.getByRole("button", { name: "Display by Description" }));
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(expect.any(Number), expect.any(Number), true, 0, 200, NOBODY));

    // Clicking Monthly sets Trandate from = 1st, to = last day, and loads right away.
    fireEvent.click(screen.getByRole("button", { name: "Monthly" }));
    expect((screen.getByLabelText("Trandate from") as HTMLInputElement).value).toBe(monthFrom);
    expect((screen.getByLabelText("Trandate to") as HTMLInputElement).value).toBe(monthTo);
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(monthStartMs, monthEndMs, true, 0, 200, NOBODY));

    // Previous moves back one month.
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect((screen.getByLabelText("Trandate from") as HTMLInputElement).value).toBe(prevFrom);
    expect((screen.getByLabelText("Trandate to") as HTMLInputElement).value).toBe(prevTo);
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(prevStartMs, prevEndMs, true, 0, 200, NOBODY));

    // Next moves forward one month.
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect((screen.getByLabelText("Trandate from") as HTMLInputElement).value).toBe(monthFrom);
    expect((screen.getByLabelText("Trandate to") as HTMLInputElement).value).toBe(monthTo);
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(monthStartMs, monthEndMs, true, 0, 200, NOBODY));

    // Download sales CSV exports the same range shown.
    fireEvent.click(screen.getByRole("button", { name: "Download sales CSV" }));
    await waitFor(() =>
      expect(reports.exportCsv).toHaveBeenLastCalledWith(
        expect.objectContaining({ period: "month", fromMs: monthStartMs, toMs: monthEndMs }),
        "salesEntry",
        `${monthFrom.replaceAll("-", "")}-${monthTo.replaceAll("-", "")}`,
      ),
    );

    // Clicking Yearly sets Jan 1 to Dec 31.
    fireEvent.click(screen.getByRole("button", { name: "Yearly" }));
    expect((screen.getByLabelText("Trandate from") as HTMLInputElement).value).toBe(`${y}-01-01`);
    expect((screen.getByLabelText("Trandate to") as HTMLInputElement).value).toBe(`${y}-12-31`);
    await waitFor(() => expect(sales.entries).toHaveBeenLastCalledWith(new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime(), true, 0, 200, NOBODY));
  });
});
