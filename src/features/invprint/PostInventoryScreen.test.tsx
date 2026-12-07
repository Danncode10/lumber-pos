import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PostInventoryScreen } from "./PostInventoryScreen";
import { begInventoryApi, inventoryListApi, productsApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  begInventoryApi: { post: vi.fn() },
  inventoryListApi: { page: vi.fn() },
  productsApi: { locations: vi.fn() },
}));

// Made-up items (never real store data).
const page = {
  items: [
    { id: 1, code: "CEM-40", description: "SAMPLE CEMENT", um: "SACK", qty: 50, priceCents: 26_500, totalCents: 1_325_000, location: "RACK1", costCents: 0, creditCents: 0, priceACents: 0, priceBCents: 0 },
    { id: 2, code: "NL-1", description: "SAMPLE NAILS", um: "KGS", qty: null, priceCents: 9_000, totalCents: 0, location: "RACK1", costCents: 0, creditCents: 0, priceACents: 0, priceBCents: 0 },
  ],
  total: 2,
  totalCents: 1_325_000,
};

describe("Post Beg. Inventory (Post inventory by location)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(productsApi.locations).mockResolvedValue(["RACK1"]);
    vi.mocked(inventoryListApi.page).mockResolvedValue(page);
  });

  it("type the counts, Add, Post asks and posts them all", async () => {
    vi.mocked(begInventoryApi.post).mockResolvedValue(2);
    render(<PostInventoryScreen onExit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    const grid = screen.getByRole("table", { name: "Items" });
    fireEvent.click(await within(grid).findByText("SAMPLE CEMENT"));
    expect((screen.getByLabelText("Counted") as HTMLInputElement).value).toBe("50");
    fireEvent.change(screen.getByLabelText("Counted"), { target: { value: "42" } });
    fireEvent.submit(screen.getByLabelText("Counted"));
    fireEvent.click(within(grid).getByText("SAMPLE NAILS"));
    fireEvent.change(screen.getByLabelText("Counted"), { target: { value: "3.75" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const list = screen.getByRole("table", { name: "To post" });
    expect(within(list).getByText("42")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Beginning Inventory" })).getByRole("button", { name: "Post" }));
    expect(await screen.findByText("POSTING SUCCESSFUL: 2 items.")).toBeTruthy();
    expect(vi.mocked(begInventoryApi.post).mock.calls[0]![1]).toEqual([
      { productId: 1, qty: 42 },
      { productId: 2, qty: 3.75 },
    ]);
    expect(inventoryListApi.page).toHaveBeenCalledTimes(2);
  });

  it("a wrong count is refused, the database's refusal keeps the list", async () => {
    vi.mocked(begInventoryApi.post).mockRejectedValue({ kind: "invalid", message: "SAMPLE CEMENT: Stock on hand: sacks are whole numbers." });
    render(<PostInventoryScreen onExit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    fireEvent.click(await screen.findByText("SAMPLE CEMENT"));
    fireEvent.change(screen.getByLabelText("Counted"), { target: { value: "-1" } });
    expect(screen.getByRole("alert").textContent).toContain("0 or more");
    fireEvent.change(screen.getByLabelText("Counted"), { target: { value: "2.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Post" }));
    expect(await screen.findByText(/sacks are whole numbers/)).toBeTruthy();
    expect(within(screen.getByRole("table", { name: "To post" })).getByText("2.5")).toBeTruthy();
  });
});
