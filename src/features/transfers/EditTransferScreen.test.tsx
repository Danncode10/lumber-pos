import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { EditTransferScreen } from "./EditTransferScreen";
import { transfersApi, type Transfer } from "../../lib/api";

vi.mock("../../lib/api", () => ({ transfersApi: { find: vi.fn(), line: vi.fn(), deleteLine: vi.fn(), deleteAll: vi.fn(), header: vi.fn() } }));
const api = vi.mocked(transfersApi);

// Made-up transfer (never real store data).
const t: Transfer = {
  id: 7, direction: "out", invType: "STK TRA", refNo: "STK7", invRef: "", reason: "REPACKED", supplier: "", at: new Date(2026, 10, 20, 12).getTime(),
  lines: [{ id: 1, productId: 1, sku: "CEM-40", name: "TEST CEMENT", unit: "BAG", qty: 2 }],
};

describe("EditTransferScreen (Edit /Delete Stock Transfer)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.find.mockResolvedValue(t);
  });

  async function findIt() {
    render(<EditTransferScreen onExit={() => {}} />);
    fireEvent.change(screen.getByLabelText("Ref no / Inv No"), { target: { value: "stk7" } });
    fireEvent.click(screen.getByRole("button", { name: "Find" }));
    fireEvent.click(await within(screen.getByRole("table", { name: "Transfer items" })).findByText("TEST CEMENT"));
  }

  it("finds by Ref no, edits Qty Out and updates", async () => {
    api.line.mockResolvedValue({ ...t, lines: [{ ...t.lines[0]!, qty: 1 }] });
    await findIt();
    expect(api.find).toHaveBeenCalledWith("stk7");
    expect((screen.getByLabelText("Inv Type") as HTMLInputElement).value).toBe("STK TRA");
    expect((screen.getByLabelText("Qty Out") as HTMLInputElement).value).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Qty Out"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Updated")).toBeTruthy();
    expect(api.line).toHaveBeenCalledWith(1, 1);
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
