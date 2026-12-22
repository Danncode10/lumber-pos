import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { EditTransferScreen } from "./EditTransferScreen";
import { transfersApi, type Transfer } from "../../lib/api";

vi.mock("../../lib/api", () => ({ transfersApi: { list: vi.fn(), find: vi.fn(), line: vi.fn(), deleteLine: vi.fn(), deleteAll: vi.fn(), header: vi.fn() } }));
const api = vi.mocked(transfersApi);

// Made-up transfer (never real store data).
const t: Transfer = {
  id: 7, direction: "out", invType: "STK TRA", refNo: "STK7", invRef: "", reason: "REPACKED", supplier: "", at: new Date(2026, 10, 20, 12).getTime(),
  lines: [{ id: 1, productId: 1, sku: "CEM-40", name: "TEST CEMENT", unit: "BAG", qty: 2 }],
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
    const modal = screen.getByRole("dialog", { name: "TEST CEMENT" });
    expect((within(modal).getByLabelText("Qty Out") as HTMLInputElement).value).toBe("2");
    fireEvent.change(within(modal).getByLabelText("Qty Out"), { target: { value: "1" } });
    fireEvent.click(within(modal).getByRole("button", { name: "Update" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Updated")).toBeTruthy();
    expect(api.line).toHaveBeenCalledWith(1, 1);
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
