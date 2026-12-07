import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EditPaymentScreen } from "./EditPaymentScreen";
import { paidApi, setupListsApi, type PaidRow } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  paidApi: { list: vi.fn(), update: vi.fn(), delete: vi.fn() },
  setupListsApi: { list: vi.fn() },
}));
const api = vi.mocked(paidApi);

// Made-up payment (never real store data).
const row: PaidRow = {
  lineId: 5, paymentId: 7, paidAt: new Date(2026, 10, 20, 12).getTime(), invRef: "T0002", partyName: "SAMPLE BUILDERS",
  amountCents: 27_000, mode: "Cash", bank: "", checkNo: "", checkDate: null, orNo: "OR-55", remarks: "", maxCents: 106_000,
};

describe("EditPaymentScreen (Transaction → Edit/Delete Payment ▸ Customer)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.list.mockResolvedValue({ items: [row], total: 1 });
    vi.mocked(setupListsApi).list.mockResolvedValue({ items: [{ id: 1, name: "TEST BANK", number: "" }], total: 1 } as never);
  });

  it("shows their columns; click → Edit → Update asks and saves the new amount and check", async () => {
    api.update.mockResolvedValue({ ...row, amountCents: 50_000, mode: "Check" });
    render(<EditPaymentScreen party="customer" onExit={() => {}} />);
    const grid = screen.getByRole("table", { name: "Customer payments" });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Trandate", "Inv. no", "Customer", "Amount", "M O P", "Bank Name", "Check No.", "Check Date", "Orno", "Remarks",
    ]);
    fireEvent.click(await within(grid).findByText("T0002"));
    expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("270.00");
    expect((screen.getByLabelText("Amount") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "1,060.01" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(screen.getByRole("alert").textContent).toContain("more than INV REF NO T0002's balance (₱1,060.00)");
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText("Mode of Payment"), { target: { value: "Check" } });
    fireEvent.change(screen.getByLabelText("Bank Name"), { target: { value: "TEST BANK" } });
    fireEvent.change(screen.getByLabelText("Check number"), { target: { value: "0042" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure you want to Update this Customer Payment Entry?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Updated")).toBeTruthy();
    expect(api.update).toHaveBeenCalledWith("customer", expect.objectContaining({
      lineId: 5, paidAt: row.paidAt, mode: "Check", bank: "TEST BANK", checkNo: "0042", orNo: "OR-55", amountCents: 50_000,
    }));
  });

  it("Delete asks, then the invoice is unpaid again", async () => {
    api.delete.mockResolvedValue(undefined);
    render(<EditPaymentScreen party="customer" onExit={() => {}} />);
    fireEvent.click(await screen.findByText("T0002"));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog").textContent).toContain("₱270.00 on INV REF NO T0002 (SAMPLE BUILDERS) goes back to unpaid.");
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("customer", 5));
    expect(await screen.findByText(/Successfully Deleted/)).toBeTruthy();
  });

  it("searches, and says so when nothing matches", async () => {
    render(<EditPaymentScreen party="supplier" onExit={() => {}} />);
    await screen.findByText("T0002");
    api.list.mockResolvedValue({ items: [], total: 0 });
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "zzz" } });
    expect(await screen.findByText('No payment matches "zzz".')).toBeTruthy();
    expect(api.list).toHaveBeenLastCalledWith("supplier", "zzz", 0, 50);
  });
});
