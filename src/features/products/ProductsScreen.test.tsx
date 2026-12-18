import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ProductsScreen } from "./ProductsScreen";
import { categoriesApi, pricesApi, productsApi, type Product, type User } from "../../lib/api";
import { UserContext } from "../auth/AuthGate";

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };

vi.mock("../../lib/api", () => ({ productsApi: { list: vi.fn(), units: vi.fn(), setActive: vi.fn(), deleteForever: vi.fn() }, categoriesApi: { inUse: vi.fn() }, pricesApi: { history: vi.fn() } }));
const products = vi.mocked(productsApi);
const prices = vi.mocked(pricesApi);
const cats = vi.mocked(categoriesApi);

const item = (id: number): Product => ({
  id, sku: `ITM-${id}`, name: `Item ${id}`, category: "Tools", unit: "pc", priceCents: 10_000, priceHasVat: true,
  typedPriceCents: 10_000, costCents: 0, stock: 5, reorderLevel: 0, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true
});

describe("ProductsScreen", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    products.units.mockResolvedValue([["pc", false]]);
    cats.inUse.mockResolvedValue([{ name: "Tools", count: 120 }]);
    products.list.mockImplementation(async (f) => {
      const start = f.offset ?? 0;
      return { items: Array.from({ length: Math.min(50, 120 - start) }, (_, i) => item(start + i + 1)), total: 120 };
    });
  });

  it("find left, the picked item right: every price, and only buttons that work", async () => {
    products.list.mockResolvedValue({
      items: [{ ...item(1), costCents: 7_000, levels: { creditCents: 2_750, priceACents: 0, priceBCents: 0 }, location: "FRONT003" }],
      total: 1,
    });
    render(<ProductsScreen onExit={() => {}} />);
    const grid = screen.getByRole("table", { name: "Items" });
    const row = await within(grid).findByRole("row", { name: /ITM-1/ });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Stock Code", "Description", "UM", "Unit Price", "Cash Price", "Stante", "Stock on Hand", "Warn at",
    ]);
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["ITM-1", "Item 1", "pc", "70.00", "100.00", "FRONT003", "5", "0"]);
    const panel = screen.getByRole("complementary", { name: "Picked item" });
    expect(panel.textContent).toContain("Click an item in the list");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Add New", "Exit"]);

    fireEvent.click(row);
    expect(within(panel).getByRole("heading", { name: "Item 1" })).toBeTruthy();
    const facts = within(panel).getAllByRole("term").map((t) => `${t.textContent}: ${t.nextElementSibling?.textContent?.trim()}`);
    expect(facts).toEqual([
      "Cash Price: ₱100.00", "Stock on Hand: 5 pc", "Warn at: 0 pc", "Unit Price: ₱70.00", "Credit: ₱27.50", "Price A: Not set", "Price B: Not set", "Um: pc", "Stante Location: FRONT003",
    ]);
    const buttons = within(panel).getAllByRole("button") as HTMLButtonElement[];
    expect(buttons.map((b) => b.textContent)).toEqual(["Edit", "Add stock", "Price history", "Delete"]);
    expect(buttons.some((b) => b.disabled)).toBe(false);
  });

  it("a warn level never set shows NaN in the list and the picked item", async () => {
    products.list.mockResolvedValue({ items: [{ ...item(1), reorderSet: false }, { ...item(2), reorderLevel: 4 }], total: 2 });
    render(<ProductsScreen onExit={() => {}} />);
    const grid = screen.getByRole("table", { name: "Items" });
    const nan = await within(grid).findByRole("row", { name: /ITM-1/ });
    expect(within(nan).getAllByRole("cell").at(-1)?.textContent).toBe("NaN");
    expect(within(within(grid).getByRole("row", { name: /ITM-2/ })).getAllByRole("cell").at(-1)?.textContent).toBe("4");
    fireEvent.click(nan);
    await screen.findByText(/Warn at NaN = not set yet/);
  });

  it("the Category filter and Enter in Find narrow it down to one item", async () => {
    render(<ProductsScreen />);
    await screen.findByText("Item 1");
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "Tools" } });
    await waitFor(() => expect(products.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: "Tools", offset: 0 })));
    fireEvent.keyDown(screen.getByLabelText("Find"), { key: "Enter" });
    expect(await screen.findByRole("heading", { name: "Item 1" })).toBeTruthy();
  });

  it("Delete asks, then hides the item; a hidden item can be brought back", async () => {
    products.list.mockResolvedValueOnce({ items: [item(1)], total: 1 });
    products.list.mockResolvedValue({ items: [], total: 0 }); // hidden items leave the list
    products.setActive.mockResolvedValue({ ...item(1), active: false });
    render(<ProductsScreen />);
    fireEvent.click(await screen.findByText("Item 1"));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure you want to Delete Item 1?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(products.setActive).toHaveBeenCalledWith(1, false));
    expect(await screen.findByRole("button", { name: "Bring back" })).toBeTruthy();
  });

  it("a hidden item can be deleted forever; one already used says why it stays", async () => {
    products.list.mockResolvedValue({ items: [{ ...item(1), active: false }], total: 1 });
    products.deleteForever.mockRejectedValueOnce({ kind: "invalid", message: "Item 1 was already used." });
    products.deleteForever.mockResolvedValue({ ...item(1), active: false });
    render(<ProductsScreen />);
    fireEvent.click(await screen.findByText("Item 1 (hidden)"));
    const ask = () => fireEvent.click(screen.getByRole("button", { name: "Delete forever" }));
    ask();
    expect(screen.getByRole("dialog").textContent).toContain("It can't be brought back.");
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect(products.deleteForever).not.toHaveBeenCalled();
    ask();
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete forever" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Item 1 was already used.");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    ask();
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete forever" }));
    expect(await screen.findByText("Item 1 was deleted forever.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete forever" })).toBeNull();
  });

  it("only the admin is offered Delete forever", async () => {
    products.list.mockResolvedValue({ items: [{ ...item(1), active: false }], total: 1 });
    render(
      <UserContext.Provider value={{ level: "encoder" } as User}>
        <ProductsScreen />
      </UserContext.Provider>,
    );
    fireEvent.click(await screen.findByText("Item 1 (hidden)"));
    expect(screen.getByRole("button", { name: "Bring back" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete forever" })).toBeNull();
  });

  it("shows 50 products a page, with page buttons", async () => {
    render(<ProductsScreen />);
    expect(await screen.findByText("1–50 of 120")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await screen.findByText("Item 51");
    expect(screen.getByText("51–100 of 120")).toBeTruthy();
    expect(products.list).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 50, limit: 50 }));
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await screen.findByText("101–120 of 120");
    expect((screen.getByRole("button", { name: "Next page" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    await waitFor(() => expect(screen.getByText("51–100 of 120")).toBeTruthy());
  });

  it("Price history opens the item's price changes", async () => {
    prices.history.mockResolvedValue({ changes: [{ atMs: new Date(2026, 0, 5).getTime(), field: "cash", oldCents: null, newCents: 10_000, changedBy: "", note: "New item" }], sold: [], soldTotal: 0 });
    render(<ProductsScreen />);
    fireEvent.click(await screen.findByText("Item 1"));
    fireEvent.click(screen.getByRole("button", { name: "Price history" }));
    expect(await screen.findByRole("dialog", { name: "Price history: Item 1" })).toBeTruthy();
    expect(prices.history).toHaveBeenCalledWith(1);
  });
});
