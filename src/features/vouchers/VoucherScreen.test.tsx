import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { VoucherScreen } from "./VoucherScreen";
import { setupListsApi, vouchersApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  setupListsApi: { list: vi.fn() },
  vouchersApi: { save: vi.fn(), receivedNames: vi.fn() },
}));
const lists = vi.mocked(setupListsApi);
const api = vi.mocked(vouchersApi);

describe("Expense Entry (Voucher)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // Made-up lists (never real store data).
    lists.list.mockImplementation(async (kind) =>
      kind === "expense" ? { items: [{ id: 1, name: "LIGHT BILL", number: "" }], total: 1 } : { items: [{ id: 2, name: "TEST BANK", number: "" }], total: 1 },
    );
    api.receivedNames.mockResolvedValue(["TEST CLERK"]);
  });

  it("boxes stay locked until New; Save checks, asks and saves", async () => {
    api.save.mockResolvedValue({ id: 5, at: 1, refNo: "V-0001", expenseFor: "LIGHT BILL", receivedBy: "TEST CLERK", amountCents: 150_000, mode: "Check" });
    render(<VoucherScreen onExit={() => {}} />);
    await screen.findByRole("option", { name: "LIGHT BILL" });
    expect((screen.getByLabelText("Ref. no.") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toContain("Type the Ref. no. of the voucher.");
    fireEvent.change(screen.getByLabelText("Ref. no."), { target: { value: "V-0001" } });
    fireEvent.change(screen.getByLabelText("Expense for"), { target: { value: "LIGHT BILL" } });
    fireEvent.change(screen.getByLabelText("Received by"), { target: { value: "TEST CLERK" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "1500" } });
    expect((screen.getByLabelText("Check no.") as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("M O P"), { target: { value: "Check" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toContain("Type the Check no.");
    fireEvent.change(screen.getByLabelText("Check no."), { target: { value: "000123" } });
    fireEvent.change(screen.getByLabelText("Bank"), { target: { value: "TEST BANK" } });
    fireEvent.change(screen.getByLabelText("Particulars"), { target: { value: "November" } });
    expect(screen.getByLabelText("Amount shown").textContent).toBe("1,500.00");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("dialog").textContent).toContain("Save this Voucher?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Successfully Save: Ref. no. V-0001, LIGHT BILL, ₱1,500.00 received by TEST CLERK.")).toBeTruthy();
    expect(api.save).toHaveBeenCalledWith(
      expect.objectContaining({ at: null, refNo: "V-0001", expenseFor: "LIGHT BILL", receivedBy: "TEST CLERK", amountCents: 150_000, mode: "Check", checkNo: "000123", bank: "TEST BANK", particulars: "November" }),
    );
    expect((screen.getByLabelText("Ref. no.") as HTMLInputElement).disabled).toBe(true);
  });

  it("an empty Expense Description list says where to add them", async () => {
    lists.list.mockResolvedValue({ items: [], total: 0 });
    render(<VoucherScreen onExit={() => {}} />);
    expect(await screen.findByText(/Expense Description list is empty/)).toBeTruthy();
  });
});
