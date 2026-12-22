import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { EditTransferScreen } from "./EditTransferScreen";
import { productsApi, transfersApi, type Transfer } from "../../lib/api";

vi.mock("../../lib/api", () => ({ productsApi: { list: vi.fn() }, transfersApi: { list: vi.fn(), find: vi.fn(), line: vi.fn(), deleteLine: vi.fn(), deleteAll: vi.fn(), header: vi.fn() } }));
const api = vi.mocked(transfersApi);

// Made-up transfer (never real store data).
const t: Transfer = {
  id: 7, direction: "out", invType: "STK TRA", refNo: "STK7", invRef: "", reason: "REPACKED", supplier: "", at: new Date(2026, 10, 20, 12).getTime(),
  lines: [{ id: 1, productId: 1, sku: "CEM-40", name: "TEST CEMENT", unit: "BAG", direction: "out", qty: 2, note: "" }],
};

describe("EditTransferScreen (Edit /Delete Stock Transfer)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.list.mockResolvedValue({ items: [{ id: 7, direction: "out", invType: "STK TRA", refNo: "STK7", invRef: "", reason: "REPACKED", supplier: "", at: t.at, itemCount: 1 }], total: 1 });
    api.find.mockResolvedValue(t);
  });

  async function findIt() {
    render(<EditTransferScreen onExit={() => {}} />);
    fireEvent.click(await screen.findByText("STK7"));
    return screen.findByRole("table", { name: "Transfer items" });
  }

  it("finds by Ref no, edits Qty Out and updates", async () => {
    api.line.mockResolvedValue({ ...t, lines: [{ ...t.lines[0]!, qty: 1 }] });
    const grid = await findIt();
    expect(api.find).toHaveBeenCalledWith("STK7");
    fireEvent.click(within(grid).getByText("TEST CEMENT"));
    const modal = screen.getByRole("dialog", { name: "STK7 · Edit item" });
    expect(within(modal).getByText("TEST CEMENT")).toBeTruthy();
    expect((within(modal).getByLabelText("Qty Out") as HTMLInputElement).value).toBe("2");
    fireEvent.change(within(modal).getByLabelText("Qty Out"), { target: { value: "1" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Update" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Updated")).toBeTruthy();
    expect(api.line).toHaveBeenCalledWith({ itemId: 1, productId: 1, qtyIn: 0, qtyOut: 1, note: "" });
  });

  it("changes the item itself, Qty Out to Qty In and the Note, and asks with every old → new", async () => {
    vi.mocked(productsApi).list.mockResolvedValue({ items: [{ id: 2, sku: "NAI-1", name: "TEST NAILS", unit: "KG", stock: 9, stockCounted: true }], total: 1 } as never);
    api.line.mockRejectedValueOnce({ kind: "invalid", message: "Only 1 KG of TEST NAILS is left." });
    const grid = await findIt();
    fireEvent.click(within(grid).getByText("TEST CEMENT"));
    const modal = () => screen.getByRole("dialog", { name: "STK7 · Edit item" });
    fireEvent.click(within(modal()).getByRole("button", { name: "Change item" }));
    fireEvent.click(await within(modal()).findByRole("button", { name: /TEST NAILS/ }));
    expect(within(modal()).getByText("NAI-1")).toBeTruthy();
    expect(within(modal()).getByText("KG")).toBeTruthy();
    fireEvent.change(within(modal()).getByLabelText("Qty In"), { target: { value: "5" } });
    fireEvent.click(within(modal()).getByRole("button", { name: "Update" }));
    expect(within(modal()).getByRole("alert").textContent).toContain("not both");
    fireEvent.change(within(modal()).getByLabelText("Qty Out"), { target: { value: "" } });
    fireEvent.change(within(modal()).getByLabelText("Note"), { target: { value: "Wrong item" } });
    fireEvent.click(within(modal()).getByRole("button", { name: "Update" }));
    const said = screen.getAllByRole("listitem").map((l) => l.textContent);
    expect(said).toEqual(["Code: CEM-40 → NAI-1", "Description: TEST CEMENT → TEST NAILS", "Um: BAG → KG", "Qty In: 0 → 5", "Qty Out: 2 → 0", "Note: (blank) → Wrong item"]);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    // Refused: the window stays, with what was typed.
    expect(await screen.findByText("Only 1 KG of TEST NAILS is left.")).toBeTruthy();
    expect((within(modal()).getByLabelText("Note") as HTMLInputElement).value).toBe("Wrong item");
    expect(api.line).toHaveBeenCalledWith({ itemId: 1, productId: 2, qtyIn: 5, qtyOut: 0, note: "Wrong item" });
  });

  it("opened from the menu lists Item In and Item Out together and says which is which", async () => {
    render(<EditTransferScreen onExit={() => {}} />);
    const list = await screen.findByRole("table", { name: "Saved transfers" });
    expect(await within(list).findByText("Item Out")).toBeTruthy();
    expect(api.list).toHaveBeenCalledWith(null, "", 0, 50);
  });

  it("Delete All asks and clears the screen", async () => {
    api.deleteAll.mockResolvedValue(undefined);
    await findIt();
    fireEvent.click(screen.getByRole("button", { name: "Delete All" }));
    expect(screen.getByRole("dialog").textContent).toContain("Its 1 item go back into stock.");
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete all" }));
    expect(await screen.findByText("Successfully Deleted: STK7.")).toBeTruthy();
    expect(api.deleteAll).toHaveBeenCalledWith(7);
  });
});
