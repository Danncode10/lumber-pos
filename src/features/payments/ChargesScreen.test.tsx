import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ChargesScreen } from "./ChargesScreen";
import { dueText } from "./due";
import { UtangPanel } from "../home/UtangPanel";
import { chargesApi, paymentsApi, setupListsApi, type Charge } from "../../lib/api";

vi.mock("../../lib/api", () => ({ chargesApi: { page: vi.fn() }, paymentsApi: { save: vi.fn() }, setupListsApi: { list: vi.fn() } }));

const DAY = 86_400_000;
const charge: Charge = { id: 7, invRef: "T0007", customerId: 3, customer: "TEST BUILDERS", at: Date.now() - 40 * DAY, dueAt: Date.now() - 10 * DAY, totalCents: 57_000, paidCents: 0, balanceCents: 57_000, paidAt: null };

describe("Utang (Charge)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(chargesApi.page).mockResolvedValue({ items: [charge], total: 1, balanceCents: 57_000 });
    vi.mocked(paymentsApi.save).mockResolvedValue({} as never);
    vi.mocked(setupListsApi.list).mockResolvedValue({ items: [], total: 0 });
  });

  it("says when an invoice is due, by the day", () => {
    const noon = (d: string) => new Date(`${d}T12:00:00`).getTime();
    expect(dueText(noon("2026-12-16"), "2026-12-16")).toEqual({ text: "due today", late: false });
    expect(dueText(noon("2026-12-19"), "2026-12-16").text).toBe("due in 3 days");
    expect(dueText(noon("2026-12-15"), "2026-12-16")).toEqual({ text: "1 day late", late: true });
  });

  it("lists who owes; Mark as paid starts at the whole balance and saves a payment", async () => {
    render(<ChargesScreen onExit={() => {}} />);
    expect((await screen.findByText("TEST BUILDERS")).closest("tr")!.textContent).toContain("10 days late");
    fireEvent.click(screen.getByRole("button", { name: "Mark T0007 as paid" }));
    const box = screen.getByRole("dialog", { name: "Mark as paid" });
    expect((within(box).getByLabelText("Amount paid") as HTMLInputElement).value).toBe("570.00");
    fireEvent.click(within(box).getByRole("button", { name: "Mark as paid" }));
    await waitFor(() => expect(paymentsApi.save).toHaveBeenCalledWith(expect.objectContaining({ party: "customer", partyId: 3, amountCents: 57_000, invoices: [7], mode: "Cash", orNo: "" })));
    expect(await screen.findByText("T0007 of TEST BUILDERS is paid.")).toBeTruthy();
  });

  it("a smaller amount is a part payment; more than they owe is refused", async () => {
    render(<ChargesScreen onExit={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Mark T0007 as paid" }));
    const amount = screen.getByLabelText("Amount paid");
    fireEvent.change(amount, { target: { value: "600" } });
    expect(screen.getByRole("alert").textContent).toBe("They only owe ₱570.00.");
    fireEvent.change(amount, { target: { value: "200" } });
    fireEvent.click(screen.getByRole("button", { name: "Save part payment" }));
    expect(await screen.findByText("TEST BUILDERS paid ₱200.00 for T0007. Still owed: ₱370.00.")).toBeTruthy();
  });

  it("Late and Paid ask for those; an error has Try again", async () => {
    vi.mocked(chargesApi.page).mockRejectedValueOnce({ kind: "db", message: "Could not read the invoices." });
    render(<ChargesScreen onExit={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByText("TEST BUILDERS");
    fireEvent.click(screen.getByLabelText("Late"));
    await waitFor(() => expect(chargesApi.page).toHaveBeenLastCalledWith("late", "", expect.any(Number), 0, 50));
    fireEvent.click(screen.getByLabelText("Paid"));
    await waitFor(() => expect(chargesApi.page).toHaveBeenLastCalledWith("paid", "", expect.any(Number), 0, 50));
    expect(screen.queryByRole("button", { name: "Mark T0007 as paid" })).toBeNull();
  });

  it("Home shows what to collect now and opens the list", async () => {
    const onSeeAll = vi.fn();
    render(<UtangPanel onSeeAll={onSeeAll} />);
    expect(await screen.findByText("10 days late")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See all utang (1 late)" }));
    expect(onSeeAll).toHaveBeenCalled();
  });
});
