import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HomeScreen } from "./HomeScreen";
import { UserContext } from "../auth/AuthGate";
import { expensesApi, productsApi, chargesApi, viewsApi, lanApi, type LanStatus, type Product } from "../../lib/api";

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };
const TABLETS_ON: LanStatus = { enabled: true, running: true, port: 8787, address: "http://192.168.1.5:8787", problem: null, devices: [] };

vi.mock("../../lib/api", () => ({
  expensesApi: { cashFlow: vi.fn() },
  productsApi: { lowStock: vi.fn() },
  viewsApi: { page: vi.fn() },
  chargesApi: { page: vi.fn() },
  lanApi: { status: vi.fn(), set: vi.fn() },
}));

const expenses = vi.mocked(expensesApi);
const products = vi.mocked(productsApi);

const nails: Product = {
  id: 3, sku: "NAI-2", name: "Common nails 2in", category: "Nails", unit: "kg", priceCents: 9_000, priceHasVat: true,
  typedPriceCents: 9_000, costCents: 7_000, stock: 2, reorderLevel: 10, lumber: null, active: true, lowStock: true, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true
};

describe("HomeScreen", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    expenses.cashFlow.mockResolvedValue({ salesCount: 3, salesCents: 125_000, expenseCount: 1, expenseCents: 20_000, netCents: 105_000 });
    products.lowStock.mockResolvedValue({ items: [nails], total: 1, notCounted: 0 });
    vi.mocked(viewsApi.page).mockResolvedValue({ columns: [], rows: [], totalRows: 0, totals: [], dated: true });
    vi.mocked(chargesApi.page).mockResolvedValue({ items: [], total: 0, balanceCents: 0 });
    vi.mocked(lanApi.status).mockResolvedValue(TABLETS_ON);
  });

  it("Tablets: on with the address to open, and the admin can turn them off", async () => {
    vi.mocked(lanApi.set).mockResolvedValue({ ...TABLETS_ON, enabled: false, running: false, address: null });
    render(<HomeScreen store={null} onPick={() => {}} />);
    const sw = await screen.findByRole("switch", { name: "Let tablets connect" });
    await screen.findByText("http://192.168.1.5:8787");
    screen.getByRole("img", { name: "Scan to open http://192.168.1.5:8787 on a tablet" });
    expect((sw as HTMLInputElement).checked).toBe(true);
    fireEvent.click(sw);
    await waitFor(() => expect((sw as HTMLInputElement).checked).toBe(false));
    expect(vi.mocked(lanApi.set)).toHaveBeenCalledWith(false, 8787);
    screen.getByText("Tablets can't connect.");
  });

  it("shows today's totals, the low stock list, and opens daily work", async () => {
    const onPick = vi.fn();
    render(<HomeScreen store={null} onPick={onPick} />);
    expect(await screen.findByText("₱1,250.00")).toBeTruthy();
    expect(screen.getByText("3 sales")).toBeTruthy();
    expect(screen.getByText("Common nails 2in")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Customer Sales Entry/ }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "sales-entry" }));
  });

  it("asks to count the items whose Stock on Hand is NaN, and opens Product Entry", async () => {
    products.lowStock.mockResolvedValue({ items: [], total: 0, notCounted: 12 });
    const onPick = vi.fn();
    render(<HomeScreen store={null} onPick={onPick} />);
    expect((await screen.findByRole("note")).textContent).toContain("12 items have Stock on Hand NaN (not counted yet)");
    fireEvent.click(screen.getByRole("button", { name: "Open Product Entry" }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "product-entry" }));
  });

  it("a cashier or encoder doesn't see today's sales (owner, 2026-12-18)", async () => {
    render(
      <UserContext.Provider value={{ id: 2, username: "ana", staffName: "Sample Ana", level: "cashier" }}>
        <HomeScreen store={null} onPick={() => {}} />
      </UserContext.Provider>,
    );
    await screen.findByText("Expenses today");
    expect(screen.queryByText("Sales today")).toBeNull();
    expect(screen.queryByText("Sales minus expenses")).toBeNull();
    expect(screen.getAllByText("Low on stock").length).toBeGreaterThan(0);
  });

  it("Daily work comes first, Check Issue last", async () => {
    render(<HomeScreen store={null} onPick={() => {}} />);
    await screen.findByText("₱1,250.00");
    const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent ?? "");
    expect(titles[0]).toBe("Daily work");
    expect(titles[titles.length - 1]).toBe("Check Issue");
  });

  it("shows an error with Try again", async () => {
    expenses.cashFlow.mockRejectedValueOnce({ kind: "db", message: "Could not read the sales." });
    render(<HomeScreen store={null} onPick={() => {}} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not read the sales.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("₱1,250.00")).toBeTruthy();
  });
});
