import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AHEAD_DAYS, CheckIssuePanel, checkQuery } from "./CheckIssuePanel";
import { viewsApi } from "../../lib/api";
import { dayRange } from "../../lib/format";

vi.mock("../../lib/api", () => ({ viewsApi: { page: vi.fn() } }));

// Made-up check (never real store data).
const at = new Date(2026, 11, 10).getTime();
const page = (rows: number) => ({
  columns: [],
  rows: Array.from({ length: rows }, () => ({ link: null, cells: [at, at - 86_400_000, "SAMPLE SUPPLY", "D-0001", 1_250_050, "000123", "SAMPLE BANK", "OR-9"] })),
  totalRows: rows,
  totals: [{ label: "Total ===>", kind: "cents" as const, value: rows * 1_250_050 }],
  dated: true,
});

describe("Check Issue panel (Home)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows the checks due in the next 30 days, in their columns, with the blue total", async () => {
    vi.mocked(viewsApi.page).mockResolvedValue(page(1));
    render(<CheckIssuePanel />);
    expect(await screen.findByText("SAMPLE SUPPLY")).toBeTruthy();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Date Issue", "Supplier", "Inv no.", "Check Amt", "Check no.", "Check Date", "Bank Name", "O.R. no."]);
    expect(screen.getByLabelText("Total Check Amt").textContent).toBe("12,500.50");
    expect(vi.mocked(viewsApi.page).mock.calls[0]![0]).toMatchObject({ kind: "supplierChecks", sort: "date" });
  });

  it("Display all Check Issue asks for every check; an empty list says so", async () => {
    vi.mocked(viewsApi.page).mockResolvedValue(page(0));
    render(<CheckIssuePanel />);
    expect(await screen.findByText(`No checks to suppliers due from today to ${AHEAD_DAYS} days ahead.`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Display all Check Issue" }));
    await waitFor(() => expect(screen.getByText(/No checks to suppliers yet/)).toBeTruthy());
    const all = vi.mocked(viewsApi.page).mock.calls[1]![0];
    expect(all.toMs - all.fromMs).toBeGreaterThan(3_000 * 86_400_000);
  });

  it("checkQuery: Check Issue runs from the start of today to 30 days ahead", () => {
    const q = checkQuery("due", "2026-12-08");
    expect(q.fromMs).toBe(dayRange("2026-12-08")[0]);
    expect(q.toMs).toBe(dayRange("2026-12-08")[0] + 31 * 86_400_000);
  });
});
