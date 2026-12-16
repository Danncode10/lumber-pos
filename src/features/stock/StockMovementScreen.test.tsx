import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StockMovementScreen, periodDates } from "./StockMovementScreen";
import { stockTicks } from "./StockChart";
import { pricesApi, productsApi, stockApi, type LedgerRow, type Product, type StockLedger } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  productsApi: { list: vi.fn() },
  stockApi: { ledger: vi.fn(), exportCsv: vi.fn() },
  pricesApi: { history: vi.fn() },
}));
const products = vi.mocked(productsApi);
const stock = vi.mocked(stockApi);

// Made-up items (never real store data).
const item = (id: number, name: string, sku: string): Product =>
  ({ id, name, sku, unit: "pc", stock: 0, stockCounted: true }) as unknown as Product;
const ITEMS = [item(1, "TEST HAMMER", "TOO-0001"), { ...item(2, "TEST NAIL 2IN", "NAI-0002"), stock: -4 }];

const row = (over: Partial<LedgerRow>): LedgerRow => ({
  atMs: new Date(2026, 11, 2).getTime(), reference: "T-1", party: "Sample Builders", priceCents: 25_000,
  qtyIn: 0, qtyOut: 2, balance: 8, agent: "", secNo: "R-0001", encoder: "ana", kind: "SALES", opening: false, ...over,
});
const LEDGER: StockLedger = {
  item: { id: 1, sku: "TOO-0001", name: "TEST HAMMER", unit: "pc", stock: 13, stockCounted: true, priceCents: 25_000, costCents: 20_000 },
  rows: [
    row({ atMs: 0, reference: "Beg. Bal", party: "", priceCents: 0, qtyOut: 0, balance: 10, secNo: "", encoder: "", kind: "", opening: true }),
    row({}),
    row({ reference: "Expense #4", party: "TEST SUPPLY", priceCents: 20_000, qtyIn: 5, qtyOut: 0, balance: 13, secNo: "", encoder: "", kind: "Dlvry" }),
  ],
  totalRows: 2,
  closing: 13,
  difference: null,
};

describe("StockMovementScreen (Monitoring → Stock Movement)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    products.list.mockResolvedValue({ items: ITEMS, total: 2 });
    stock.ledger.mockResolvedValue(LEDGER);
  });

  it("lists items like the old screen and shows a picked item's ledger with the running balance", async () => {
    render(<StockMovementScreen store={null} onExit={() => {}} />);
    expect(screen.getByText("Pick an item on the left, then Display Ledger.")).toBeTruthy();
    fireEvent.click(await screen.findByText("TEST HAMMER"));
    await screen.findAllByText("TEST SUPPLY");
    expect(stock.ledger).toHaveBeenCalledWith(1, 0, expect.any(Number));
    const grid = screen.getByRole("table", { name: "Stock movement" });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Date", "Inv. No.", "Customer / Supplier", "Price", "Qty-in", "Qty-out", "Avail Bal.", "Agent", "Sec no.", "Encoder", "Type",
    ]);
    // Newest line on top, Beg. Bal at the bottom.
    const lines = within(grid).getAllByRole("row").slice(1);
    expect(within(lines[0]!).getAllByRole("cell")[1]!.textContent).toBe("Expense #4");
    expect(within(lines[2]!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["", "Beg. Bal", "", "", "", "", "10", "", "", "", ""]);
    expect(within(lines[1]!).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "12/02/2026", "T-1", "Sample Builders", "₱250.00", "0", "2", "8", "", "R-0001", "ana", "SALES",
    ]);
    expect(screen.getByLabelText("Item").textContent).toContain("TEST HAMMER");
    for (const name of ["Display Ledger", "PRINT STOCK MOVEMENT", "Download CSV", "Exit"]) expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  it("Price history of the item shown opens on top, and closing it keeps the ledger", async () => {
    vi.mocked(pricesApi.history).mockResolvedValue({ changes: [], sold: [], soldTotal: 0 });
    render(<StockMovementScreen store={null} onExit={() => {}} />);
    expect(screen.queryByRole("button", { name: "Price history" })).toBeNull(); // nothing picked yet
    fireEvent.click(await screen.findByText("TEST HAMMER"));
    fireEvent.click(await screen.findByRole("button", { name: "Price history" }));
    const box = await screen.findByRole("dialog", { name: "Price history: TEST HAMMER" });
    expect(box.textContent).toContain("₱250.00");
    expect(pricesApi.history).toHaveBeenCalledWith(1);
    fireEvent.keyDown(box, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("table", { name: "Stock movement" }).textContent).toContain("TEST SUPPLY");
  });

  it("Show: All, This year / month / week, Today show at once; the list and the item show Stock on Hand", async () => {
    render(<StockMovementScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST NAIL 2IN");
    const list = within(screen.getByRole("table", { name: "Items" }));
    expect(list.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Description", "Code", "Stock on Hand"]);
    expect(within(list.getAllByRole("row")[2]!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["TEST NAIL 2IN", "NAI-0002", "-4"]);
    fireEvent.click(screen.getByText("TEST NAIL 2IN"));
    expect(screen.getByLabelText("Item").textContent).toContain("Stock on Hand: -4 pc");
    await waitFor(() => expect(stock.ledger).toHaveBeenLastCalledWith(2, 0, expect.any(Number)));
    expect(screen.queryByLabelText("From")).toBeNull();
    const now = new Date();
    fireEvent.change(screen.getByLabelText("Show"), { target: { value: "year" } });
    await waitFor(() => expect(stock.ledger).toHaveBeenLastCalledWith(2, new Date(now.getFullYear(), 0, 1).getTime(), expect.any(Number)));
    fireEvent.change(screen.getByLabelText("Show"), { target: { value: "day" } });
    await waitFor(() => expect(stock.ledger).toHaveBeenLastCalledWith(2, new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), expect.any(Number)));
  });

  it("Graph shows Avail Bal. over time, with below 0 shaded; Table brings the lines back", async () => {
    stock.ledger.mockResolvedValue({ ...LEDGER, rows: [LEDGER.rows[0]!, row({ balance: -3, qtyOut: 13 }), LEDGER.rows[2]!] });
    render(<StockMovementScreen store={null} productId={1} onExit={() => {}} />);
    await screen.findAllByText("TEST SUPPLY");
    fireEvent.click(screen.getByRole("button", { name: "Graph" }));
    const chart = screen.getByRole("img", { name: "Avail Bal. over time, in pc" });
    const labels = [...chart.querySelectorAll("text")].map((t) => t.textContent);
    expect(labels).toEqual(expect.arrayContaining(["Beg. Bal", "10", "-3", "13"]));
    expect(chart.querySelector(".stockchart__below")).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Stock movement" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(screen.getByRole("table", { name: "Stock movement" })).toBeTruthy();
  });

  it("stockTicks covers 0 and the balances", () => {
    const t = stockTicks(-3, 13);
    expect(t[0]!).toBeLessThanOrEqual(-3);
    expect(t).toContain(0);
    expect(t[t.length - 1]!).toBeGreaterThanOrEqual(13);
    expect(stockTicks(0, 0).length).toBeGreaterThanOrEqual(2);
  });

  it("periodDates: a week starts on Monday, a month on the 1st", () => {
    // 2026-12-06 is a Sunday.
    expect(periodDates("week", "2026-12-06")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(periodDates("week", "2026-11-30")).toEqual({ from: "2026-11-30", to: "2026-11-30" });
    expect(periodDates("month", "2026-12-06")).toEqual({ from: "2026-12-01", to: "2026-12-06" });
    expect(periodDates("year", "2026-12-06")).toEqual({ from: "2026-01-01", to: "2026-12-06" });
    expect(periodDates("all", "2026-12-06")).toEqual({ from: "", to: "2026-12-06" });
    expect(periodDates("day", "2026-12-06")).toEqual({ from: "2026-12-06", to: "2026-12-06" });
  });

  it("Display Ledger applies new dates; a wrong range is refused", async () => {
    render(<StockMovementScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByText("TEST HAMMER"));
    await screen.findAllByText("TEST SUPPLY");
    fireEvent.change(screen.getByLabelText("Show"), { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Display Ledger" }));
    await waitFor(() => expect(stock.ledger).toHaveBeenLastCalledWith(1, new Date(2026, 11, 1).getTime(), expect.any(Number)));
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
    expect(screen.getByText(/"To" must be on or after "From"/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Display Ledger" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("opens on an item from Customer Sales Entry, and warns (without changing stock) when the count disagrees", async () => {
    stock.ledger.mockResolvedValue({ ...LEDGER, difference: -2 });
    render(<StockMovementScreen store={null} productId={1} onExit={() => {}} />);
    await screen.findAllByText("TEST SUPPLY");
    expect(stock.ledger).toHaveBeenCalledWith(1, 0, expect.any(Number));
    await waitFor(() => expect(within(screen.getByRole("table", { name: "Items" })).getByRole("row", { selected: true })).toBeTruthy());
    expect(screen.getByRole("note").textContent).toMatch(/Stock on Hand is 13 pc, but the movements add up to 15\. Difference: -2\./);
  });

  it("an item without movement, an error with retry, and the CSV", async () => {
    stock.ledger.mockResolvedValueOnce({ ...LEDGER, rows: LEDGER.rows.slice(0, 1), totalRows: 0 });
    render(<StockMovementScreen store={null} productId={1} onExit={() => {}} />);
    expect(await screen.findByText(/No movement from the first movement to/)).toBeTruthy();

    stock.ledger.mockRejectedValueOnce({ kind: "Db", message: "Couldn't read the stock." });
    fireEvent.click(screen.getByRole("button", { name: "Display Ledger" }));
    expect(await screen.findByText("Couldn't read the stock.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findAllByText("TEST SUPPLY");

    stock.exportCsv.mockResolvedValue("/Downloads/stock-movement-TOO-0001.csv");
    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    expect(await screen.findByText("Saved to /Downloads/stock-movement-TOO-0001.csv")).toBeTruthy();
    expect(stock.exportCsv).toHaveBeenCalledWith(1, 0, expect.any(Number), expect.any(Number));
  });

  it("searches by description and Enter shows the item picked with the arrow keys", async () => {
    render(<StockMovementScreen store={null} onExit={() => {}} />);
    await screen.findByText("TEST NAIL 2IN");
    const box = screen.getByLabelText("Search stock description");
    fireEvent.change(box, { target: { value: "nail" } });
    await waitFor(() => expect(products.list).toHaveBeenLastCalledWith({ query: "nail", limit: 300 }));
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(stock.ledger).toHaveBeenCalledWith(2, 0, expect.any(Number)));
  });
});

describe("Stock Movement-Deleted Items (View Deleted Item-individual)", () => {
  it("lists only hidden items", async () => {
    vi.resetAllMocks();
    vi.mocked(productsApi.list).mockResolvedValue({ items: [], total: 0 });
    render(<StockMovementScreen store={null} deleted onExit={() => {}} />);
    expect(await screen.findByText("No deleted items: none was hidden from the lists.")).toBeTruthy();
    expect(vi.mocked(productsApi.list).mock.calls[0]![0]).toMatchObject({ onlyInactive: true });
  });
});
