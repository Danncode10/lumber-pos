import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StockCheck } from "./StockCheck";
import { stockApi, type StockCheckRow } from "../../lib/api";

vi.mock("../../lib/api", () => ({ stockApi: { checkList: vi.fn(), checkDecide: vi.fn() } }));
const api = vi.mocked(stockApi);

// Made-up items (never real store data).
const row = (moveId: number, name: string, stock: number, fromHistory: number): StockCheckRow => ({
  moveId, productId: moveId, sku: `TST-${moveId}`, name, unit: "pc", stock, fromHistory,
});

describe("StockCheck (Settings → Stock on Hand check)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows nothing when there is nothing to check", async () => {
    api.checkList.mockResolvedValue({ items: [], total: 0 });
    const { container } = render(<StockCheck />);
    await waitFor(() => expect(api.checkList).toHaveBeenCalled());
    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("lists theirs vs the history; a pick removes the row, Show more loads the next page", async () => {
    api.checkList.mockResolvedValueOnce({ items: [row(1, "TEST HAMMER", 10, 12), row(2, "TEST NAIL", 5, 4)], total: 3 });
    api.checkList.mockResolvedValueOnce({ items: [row(3, "TEST SAW", 1, 0)], total: 3 });
    api.checkDecide.mockResolvedValue(undefined);
    render(<StockCheck />);
    const table = await screen.findByRole("table", { name: "Items to check" });
    const first = within(table).getByText("TEST HAMMER").closest("tr")!;
    expect(within(first).getAllByRole("cell").map((c) => c.textContent).slice(0, 6)).toEqual(["TST-1", "TEST HAMMER", "pc", "10", "12", "-2"]);
    expect(screen.getByText("3")).toBeTruthy();

    fireEvent.click(within(first).getByRole("button", { name: "Use history" }));
    await waitFor(() => expect(api.checkDecide).toHaveBeenCalledWith(1, true));
    await waitFor(() => expect(screen.queryByText("TEST HAMMER")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Show more (1 left)" }));
    expect(await screen.findByText("TEST SAW")).toBeTruthy();
    expect(api.checkList).toHaveBeenLastCalledWith(1, 50);
  });

  it("an item already checked says so and Try again reloads the list", async () => {
    api.checkList.mockResolvedValue({ items: [row(1, "TEST HAMMER", 10, 12)], total: 1 });
    api.checkDecide.mockRejectedValueOnce({ kind: "notFound", message: "That item was already checked. Press Try again to see the list now." });
    render(<StockCheck />);
    fireEvent.click(await screen.findByRole("button", { name: "Keep theirs" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already checked");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.checkList).toHaveBeenCalledTimes(2));
  });
});
