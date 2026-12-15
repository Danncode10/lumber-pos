import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AdjustmentScreen } from "./AdjustmentScreen";
import { adjustmentsApi, partiesApi, type PartyRow } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  partiesApi: { list: vi.fn(), save: vi.fn() },
  adjustmentsApi: { save: vi.fn() },
}));
const parties = vi.mocked(partiesApi);
const api = vi.mocked(adjustmentsApi);

// Made-up customer (never real store data).
const builders: PartyRow = { id: 2, code: "12", name: "SAMPLE BUILDERS", address: "", contact: "", creditLimitCents: 0, balanceCents: 0, pdcCents: 0 };

describe("AdjustmentScreen (Payment Adjustment ▸ Customer ▸ Adjustment + / -)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    parties.list.mockResolvedValue({ items: [builders], total: 1 });
  });

  it("pick the customer → Interest Amount → Save asks and saves a plus", async () => {
    api.save.mockResolvedValue({ id: 1, party: "customer", partyId: 2, partyName: "SAMPLE BUILDERS", kind: "plus", at: 0, refNo: "INT-1", description: "", amountCents: 15_000 });
    render(<AdjustmentScreen party="customer" kind="plus" onExit={() => {}} />);
    expect(screen.getByRole("heading").textContent).toBe("Adjust Payment + for Customers");
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toContain("Pick the customer from the list.");
    fireEvent.change(screen.getByLabelText("Company / Customer's Name"), { target: { value: "sample" } });
    fireEvent.click(await screen.findByRole("button", { name: /SAMPLE BUILDERS/ }));
    expect(screen.getByLabelText("Code").textContent).toBe("12");
    fireEvent.change(screen.getByLabelText("Inv No."), { target: { value: "INT-1" } });
    fireEvent.change(screen.getByLabelText("Interest Amount"), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure all detail are correct and final?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByText(/Successfully Save: \+ ₱150.00 for SAMPLE BUILDERS/)).toBeTruthy();
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ party: "customer", partyId: 2, kind: "plus", refNo: "INT-1", amountCents: 15_000, at: null }));
  });

  it("a customer who isn't in the list is added right there", async () => {
    parties.list.mockResolvedValue({ items: [], total: 0 });
    parties.save.mockResolvedValue({ ...builders, id: 9, code: "13", name: "TEST HOMES" });
    render(<AdjustmentScreen party="customer" kind="plus" onExit={() => {}} />);
    fireEvent.change(screen.getByLabelText("Company / Customer's Name"), { target: { value: "TEST HOMES" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add customer" }));
    expect((screen.getByLabelText("Company") as HTMLInputElement).value).toBe("TEST HOMES");
    fireEvent.click(screen.getByRole("button", { name: "Add customer" }));
    await waitFor(() => expect(screen.getByLabelText("Code").textContent).toBe("13"));
    expect(parties.save).toHaveBeenCalledWith("customer", { id: null, code: "", name: "TEST HOMES", address: "", contact: "", creditLimitCents: 0 });
  });

  it("Adjustment - for suppliers uses their words", () => {
    render(<AdjustmentScreen party="supplier" kind="minus" onExit={() => {}} />);
    expect(screen.getByRole("heading").textContent).toBe("Adjust Payment Less for Suppliers");
    expect(screen.getByLabelText("Adjust Payment less Amount")).toBeTruthy();
    expect(screen.getByLabelText("Company / Supplier's Name")).toBeTruthy();
  });
});
