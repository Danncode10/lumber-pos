import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EditAdjustmentScreen } from "./EditAdjustmentScreen";
import { adjustmentsApi, type Adjustment } from "../../lib/api";

vi.mock("../../lib/api", () => ({ adjustmentsApi: { list: vi.fn(), update: vi.fn(), delete: vi.fn() } }));
const api = vi.mocked(adjustmentsApi);

// Made-up adjustment (never real store data).
const a: Adjustment = { id: 3, party: "customer", partyId: 2, partyName: "SAMPLE BUILDERS", kind: "plus", at: new Date(2026, 10, 20, 12).getTime(), refNo: "INT-1", description: "Interest", amountCents: 15_000 };

describe("EditAdjustmentScreen", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.list.mockResolvedValue({ items: [a], total: 1 });
  });

  it("their columns; click → Less 100 → Update asks and saves", async () => {
    api.update.mockResolvedValue({ ...a, kind: "minus", amountCents: 10_000 });
    render(<EditAdjustmentScreen party="customer" onExit={() => {}} />);
    const grid = screen.getByRole("table", { name: "Customer adjustments" });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Trandate", "Inv. no", "Customer", "Amount", "Description", "Adjust Type"]);
    fireEvent.click(await within(grid).findByText("INT-1"));
    fireEvent.change(screen.getByLabelText("Adjust Type"), { target: { value: "minus" } });
    fireEvent.change(screen.getByLabelText("Adjust"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure you want to Update this Entry?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Update")).toBeTruthy();
    expect(api.update).toHaveBeenCalledWith(3, expect.objectContaining({ partyId: 2, kind: "minus", amountCents: 10_000, at: a.at, refNo: "INT-1" }));
  });

  it("with a change not updated yet, another row says what to do instead of nothing", async () => {
    api.list.mockResolvedValue({ items: [a, { ...a, id: 4, refNo: "INT-2" }], total: 2 });
    render(<EditAdjustmentScreen party="customer" onExit={() => {}} />);
    fireEvent.click(await screen.findByText("INT-1"));
    fireEvent.change(screen.getByLabelText("Adjust"), { target: { value: "99" } });
    fireEvent.click(screen.getByText("INT-2"));
    expect(screen.getByRole("alert").textContent).toContain("Press Update to keep the change, or Cancel");
    expect((screen.getByLabelText("Ref Inv No.") as HTMLInputElement).value).toBe("INT-1");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByText("INT-2"));
    expect((screen.getByLabelText("Ref Inv No.") as HTMLInputElement).value).toBe("INT-2");
  });

  it("Delete asks first", async () => {
    api.delete.mockResolvedValue(undefined);
    render(<EditAdjustmentScreen party="customer" onExit={() => {}} />);
    fireEvent.click(await screen.findByText("INT-1"));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("customer", 3));
    expect(await screen.findByText("Successfully Deleted")).toBeTruthy();
  });
});
