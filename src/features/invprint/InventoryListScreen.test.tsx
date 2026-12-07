import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { InventoryListScreen } from "./InventoryListScreen";
import { inventoryListApi, productsApi, type InvListPage } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  inventoryListApi: { page: vi.fn() },
  productsApi: { locations: vi.fn() },
}));
const api = vi.mocked(inventoryListApi);

// Made-up items (never real store data).
const rack: InvListPage = {
  items: [
    { id: 1, code: "A-1", description: "SAMPLE ANCHOR", um: "PCS", qty: 2, priceCents: 1_000, totalCents: 2_000, location: "RACK1", costCents: 0, creditCents: 0, priceACents: 0, priceBCents: 0 },
    { id: 2, code: "B-1", description: "SAMPLE BOLT", um: "PCS", qty: null, priceCents: 500, totalCents: 0, location: "RACK1", costCents: 0, creditCents: 0, priceACents: 0, priceBCents: 0 },
  ],
  total: 2,
  totalCents: 2_000,
};

describe("Print Inventory by Location / Master List", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(productsApi.locations).mockResolvedValue(["RACK1", "RACK2"]);
    api.page.mockResolvedValue(rack);
  });

  it("Display lists a Stante's items; Add and Remove fill the list to print", async () => {
    render(<InventoryListScreen store={null} onExit={() => {}} />);
    expect(screen.getByText(/then Display/)).toBeTruthy();
    await screen.findByRole("option", { name: "RACK2" });
    fireEvent.change(screen.getByRole("combobox", { name: "Stante Location" }), { target: { value: "RACK1" } });
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    const grid = screen.getByRole("table", { name: "Items" });
    expect(await within(grid).findByText("SAMPLE ANCHOR")).toBeTruthy();
    expect(api.page).toHaveBeenCalledWith({ location: "RACK1", ids: null }, 0, 200);
    expect(within(grid).queryByRole("columnheader", { name: "Price" })).toBeNull();
    expect(screen.getByRole("button", { name: "Print Short" })).toHaveProperty("disabled", true);
    fireEvent.click(within(grid).getByText("SAMPLE BOLT"));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const list = screen.getByRole("table", { name: "To print" });
    expect(within(list).getByText("SAMPLE BOLT")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByText(/already in the list to print/)).toBeTruthy();
    fireEvent.click(within(list).getByText("SAMPLE BOLT"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(within(list).getByText(/Nothing to print yet/)).toBeTruthy();
  });

  it("Select all, then Print Long asks first and prints every line on long bond", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<InventoryListScreen masterList store={null} onExit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    const grid = screen.getByRole("table", { name: "Items" });
    expect(await within(grid).findByText("20.00")).toBeTruthy();
    expect(screen.getByLabelText("Total").textContent).toBe("₱20.00");
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(within(screen.getByRole("table", { name: "To print" })).getByText("All 2 items of every location")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Print Long" }));
    const ask = screen.getByRole("dialog", { name: "Print Stante Location" });
    expect(ask.textContent).toContain("long bond");
    fireEvent.click(within(ask).getByRole("button", { name: "Print" }));
    await vi.waitFor(() => expect(print).toHaveBeenCalled());
    expect(api.page).toHaveBeenLastCalledWith({ location: null, ids: null }, 0, 500);
    print.mockRestore();
  });

  it("an error from the database shows with Retry", async () => {
    api.page.mockRejectedValue({ kind: "io", message: "Could not read the items." });
    render(<InventoryListScreen store={null} onExit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(await screen.findByText("Could not read the items.")).toBeTruthy();
  });
});
