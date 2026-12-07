import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PriceListScreen } from "./PriceListScreen";
import { inventoryListApi, pricelistApi, productsApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  inventoryListApi: { page: vi.fn() },
  pricelistApi: { post: vi.fn() },
  productsApi: { locations: vi.fn() },
}));

// Made-up item (never real store data).
const cement = { id: 1, code: "CEM-40", description: "SAMPLE CEMENT", um: "SACK", qty: 50, priceCents: 26_500, totalCents: 0, location: "RACK1", costCents: 24_000, creditCents: 27_500, priceACents: 28_500, priceBCents: 25_500 };

describe("Update Pricelist (Setup Price List)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(productsApi.locations).mockResolvedValue(["RACK1"]);
    vi.mocked(inventoryListApi.page).mockResolvedValue({ items: [cement], total: 1, totalCents: 0 });
  });

  it("Display finds by description; new prices go on the list; POST asks and posts them", async () => {
    vi.mocked(pricelistApi.post).mockResolvedValue(1);
    render(<PriceListScreen onExit={() => {}} />);
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "cement" } });
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(inventoryListApi.page).toHaveBeenCalledWith({ location: null, ids: null, find: "cement" }, 0, 200);
    const grid = screen.getByRole("table", { name: "Items" });
    fireEvent.click(await within(grid).findByText("SAMPLE CEMENT"));
    expect((screen.getByLabelText("Retail Price") as HTMLInputElement).value).toBe("265.00");
    fireEvent.change(screen.getByLabelText("Retail Price"), { target: { value: "280" } });
    fireEvent.change(screen.getByLabelText("30 Days"), { target: { value: "290" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const list = screen.getByRole("table", { name: "To post" });
    expect(within(list).getByText("280.00").className).toContain("plist__changed");
    expect(within(list).getByText("240.00").className).not.toContain("plist__changed");
    fireEvent.click(screen.getByRole("button", { name: "POST" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Update Pricelist" })).getByRole("button", { name: "Post" }));
    expect(await screen.findByText("POSTED: 1 item changed.")).toBeTruthy();
    expect(vi.mocked(pricelistApi.post).mock.calls[0]![1]).toEqual([{ productId: 1, costCents: 24_000, cashCents: 28_000, creditCents: 29_000, priceACents: 28_500, priceBCents: 25_500 }]);
  });

  it("a Retail Price of 0 can't be added; a refusal keeps the list", async () => {
    vi.mocked(pricelistApi.post).mockRejectedValue({ kind: "invalid", message: "SAMPLE CEMENT: a price is below 0 or too big." });
    render(<PriceListScreen onExit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    fireEvent.click(await screen.findByText("SAMPLE CEMENT"));
    fireEvent.change(screen.getByLabelText("Retail Price"), { target: { value: "0" } });
    expect(screen.getByRole("alert").textContent).toBe("Type a Retail Price above 0.");
    expect(screen.getByRole("button", { name: "Add" })).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText("Retail Price"), { target: { value: "270" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "POST" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Post" }));
    expect(await screen.findByText(/below 0 or too big/)).toBeTruthy();
    expect(within(screen.getByRole("table", { name: "To post" })).getByText("270.00")).toBeTruthy();
  });
});
