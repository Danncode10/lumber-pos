import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ViewScreen } from "./ViewScreen";
import { VIEWS } from "./configs";
import { partiesApi, salesApi, viewsApi, type ViewPage } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  viewsApi: { page: vi.fn(), exportCsv: vi.fn() },
  salesApi: { get: vi.fn() },
  partiesApi: { list: vi.fn() },
  productsApi: { list: vi.fn() },
  setupListsApi: { list: vi.fn() },
}));
const api = vi.mocked(viewsApi);

const at = new Date(2026, 10, 20, 12).getTime();
// Made-up rows (never real store data).
const unpaid: ViewPage = {
  columns: [
    { label: "Trandate", kind: "date" },
    { label: "Invref", kind: "text" },
    { label: "Company", kind: "text" },
    { label: "Cramnt", kind: "cents" },
    { label: "Paid", kind: "cents" },
    { label: "Balance", kind: "cents" },
    { label: "Datedue", kind: "date" },
    { label: "Terms", kind: "text" },
  ],
  rows: [{ link: 9, cells: [at, "T0002", "SAMPLE BUILDERS", 53_000, 0, 53_000, at, "30_DAYS"] }],
  totalRows: 1,
  totals: [
    { label: "Total Cramnt ===>", kind: "cents", value: 53_000 },
    { label: "Total Balance ===>", kind: "cents", value: 53_000 },
  ],
};

describe("View screens", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.page.mockResolvedValue(unpaid);
  });

  it("View Paid and Unpaid: UNPAID first, rows, totals; PAID tab and by Invref ask again", async () => {
    render(<ViewScreen config={VIEWS.paidUnpaidCustomer} store={null} onExit={() => {}} />);
    const grid = screen.getByRole("table", { name: "View Paid unpaid Invoice" });
    expect(await within(grid).findByText("T0002")).toBeTruthy();
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Trandate", "Invref", "Company", "Cramnt", "Paid", "Balance", "Datedue", "Terms"]);
    expect(within(grid).getAllByText("530.00")).toHaveLength(2);
    expect(screen.getByLabelText("Total Balance").textContent).toBe("₱530.00");
    expect(api.page.mock.calls[0]![0]).toMatchObject({ kind: "unpaidCustomer", sort: "date", filter: null });
    fireEvent.click(screen.getByRole("tab", { name: "PAID" }));
    expect(api.page.mock.lastCall![0]).toMatchObject({ kind: "paidCustomer" });
    await within(grid).findByText("T0002");
    fireEvent.click(screen.getByRole("button", { name: "by Invref" }));
    expect(api.page.mock.lastCall![0]).toMatchObject({ kind: "paidCustomer", sort: "ref" });
  });

  it("a sale's line opens its slip; SELECT CUSTOMER filters", async () => {
    vi.mocked(salesApi.get).mockRejectedValue({ kind: "notFound", message: "That sale is gone." });
    vi.mocked(partiesApi.list).mockResolvedValue({ items: [{ id: 7, code: "1001", name: "SAMPLE BUILDERS", address: "", contact: "", creditLimitCents: 0, balanceCents: 0, pdcCents: 0 }], total: 1 });
    render(<ViewScreen config={VIEWS.historyCustomer} store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByText("T0002"));
    expect(salesApi.get).toHaveBeenCalledWith(9);
    expect(await screen.findByText("That sale is gone.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "SELECT CUSTOMER" }));
    fireEvent.click(await within(screen.getByRole("dialog")).findByRole("button", { name: "SAMPLE BUILDERS" }));
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(api.page.mock.lastCall![0]).toMatchObject({ kind: "historyCustomer", filter: "7" });
    expect(screen.getByRole("button", { name: "Show all, not only SAMPLE BUILDERS" })).toBeTruthy();
  });

  it("an empty range says so", async () => {
    api.page.mockResolvedValue({ ...unpaid, rows: [], totalRows: 0, totals: [] });
    render(<ViewScreen config={VIEWS.salesReturns} store={null} onExit={() => {}} />);
    expect(await screen.findByText(/No sales returns/)).toBeTruthy();
  });
});

describe("View Supplier Due Date", () => {
  it("opens with To 30 days ahead, so bills coming due show", async () => {
    vi.mocked(viewsApi.page).mockResolvedValue({ ...unpaid, rows: [], totalRows: 0, totals: [] });
    render(<ViewScreen config={VIEWS.supplierDue} store={null} onExit={() => {}} />);
    await screen.findByText(/Nothing due/);
    const to = new Date((screen.getByLabelText("To") as HTMLInputElement).value + "T12:00:00").getTime();
    expect(Math.round((to - Date.now()) / 86_400_000)).toBe(30);
  });
});
