import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PriceHistoryDialog, fitTicks } from "./PriceHistoryDialog";
import { pricesApi, type PriceHistory, type Product } from "../../lib/api";

vi.mock("../../lib/api", () => ({ pricesApi: { history: vi.fn() } }));
const prices = vi.mocked(pricesApi);

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };
// Made-up item (never real store data).
const hammer = {
  id: 3, sku: "TOO-0001", name: "TEST HAMMER", category: "Tools", unit: "pc", priceCents: 37_500, priceHasVat: true, typedPriceCents: 37_500,
  costCents: 28_000, stock: 5, reorderLevel: 0, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true,
} as Product;
const day = (d: number) => new Date(2026, 10, d).getTime();
const HISTORY: PriceHistory = {
  changes: [
    { atMs: day(1), field: "cash", oldCents: null, newCents: 35_000, changedBy: "", note: "New item" },
    { atMs: day(1), field: "cost", oldCents: null, newCents: 27_300, changedBy: "", note: "New item" },
    { atMs: day(20), field: "cash", oldCents: 35_000, newCents: 37_500, changedBy: "", note: "Product Entry" },
  ],
  sold: [
    { atMs: day(10), invNo: "T-1", customer: "", qty: 1, priceCents: 35_000, costCents: 27_300, level: "retail" },
    { atMs: day(25), invNo: "T-2", customer: "Sample Builders", qty: 2, priceCents: 37_500, costCents: 28_000, level: "terms30" },
  ],
  soldTotal: 2,
};

describe("PriceHistoryDialog (Product Entry → Price history)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prices.history.mockResolvedValue(HISTORY);
  });

  it("shows the graph, every change newest first, and the prices it was sold at", async () => {
    render(<PriceHistoryDialog product={hammer} onClose={() => {}} />);
    expect(await screen.findByRole("img", { name: "Cash Price and Unit Price over time" })).toBeTruthy();
    const changes = within(screen.getByRole("table", { name: "Price changes" })).getAllByRole("row").slice(1);
    expect(within(changes[0]!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["11/20/2026", "Cash Price", "₱350.00", "₱375.00", "Product Entry"]);
    expect(within(changes[2]!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["11/01/2026", "Cash Price", "first price", "₱350.00", "New item"]);
    const sold = within(screen.getByRole("table", { name: "Sold at" })).getAllByRole("row").slice(1);
    expect(within(sold[0]!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["11/25/2026", "T-2", "Sample Builders", "2", "₱375.00", "₱280.00", "Terms 30 Days"]);
    expect(within(sold[1]!).getAllByRole("cell")[2]!.textContent).toBe("Cash / Walk-in");
  });

  it("an error can be retried; Close closes", async () => {
    prices.history.mockRejectedValueOnce({ kind: "Db", message: "Couldn't read the prices." });
    const onClose = vi.fn();
    render(<PriceHistoryDialog product={hammer} onClose={onClose} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByRole("table", { name: "Price changes" });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("the graph gives each price its own step with the price written on it, and fits the scale to the prices", async () => {
    // A change made a minute ago still shows as its own step (owner: "visually see the price change").
    const now = Date.now();
    prices.history.mockResolvedValue({
      ...HISTORY,
      changes: [
        { atMs: day(1), field: "cash", oldCents: null, newCents: 35_000, changedBy: "", note: "New item" },
        { atMs: day(1), field: "cost", oldCents: null, newCents: 27_300, changedBy: "", note: "New item" },
        { atMs: now - 60_000, field: "cash", oldCents: 35_000, newCents: 34_000, changedBy: "", note: "Customer Sales Entry" },
      ],
    });
    render(<PriceHistoryDialog product={hammer} onClose={() => {}} />);
    const chart = await screen.findByRole("img", { name: "Cash Price and Unit Price over time" });
    const labels = [...chart.querySelectorAll("text")].map((t) => t.textContent);
    expect(labels).toEqual(expect.arrayContaining(["₱350.00", "₱340.00", "before", "now"]));
    // Two steps of equal width: the change sits in the middle of the graph.
    const cut = chart.querySelector(".pricechart__cut")!;
    expect(Number(cut.getAttribute("x1"))).toBeCloseTo(60 + (720 - 60 - 16) / 2, 0);
    // The scale doesn't start at ₱0; both prices are drawn with the profit between them.
    expect(labels).not.toContain("₱0");
    expect(labels).toContain("₱273.00");
    expect(labels).toEqual(expect.arrayContaining(["profit ₱77.00 (22%)", "profit ₱67.00 (20%)"]));
    expect(chart.querySelectorAll(".pricechart__profit").length).toBe(2);
  });

  it("fitTicks hugs the prices", () => {
    const t = fitTicks(34_000, 37_500);
    expect(t[0]!).toBeGreaterThan(0);
    expect(t[0]!).toBeLessThanOrEqual(34_000);
    expect(t[t.length - 1]!).toBeGreaterThanOrEqual(37_500);
    expect(t.length).toBeLessThanOrEqual(8);
  });

  it("an item never sold says so", async () => {
    prices.history.mockResolvedValue({ ...HISTORY, sold: [], soldTotal: 0 });
    render(<PriceHistoryDialog product={hammer} onClose={() => {}} />);
    expect(await screen.findByText("Not sold yet.")).toBeTruthy();
  });
});
