import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PostBalanceScreen } from "./PostBalanceScreen";
import { balancesApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({ balancesApi: { page: vi.fn(), post: vi.fn() } }));
const api = vi.mocked(balancesApi);

// Made-up customers (never real store data).
const rows = [
  { id: 7, code: "1001", name: "SAMPLE BUILDERS", openingCents: 0, asOfMs: null },
  { id: 8, code: "1002", name: "SAMPLE HOMES", openingCents: 50_000, asOfMs: 1 },
];

describe("Post Customer / Supplier Beginning Balance", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.page.mockResolvedValue({ items: rows, total: 2 });
  });

  it("type a balance, Add, Post Beg. Balance asks and posts every line", async () => {
    api.post.mockResolvedValue(2);
    render(<PostBalanceScreen party="customer" onExit={() => {}} />);
    fireEvent.click(await screen.findByText("SAMPLE BUILDERS"));
    fireEvent.change(screen.getByLabelText("Balance"), { target: { value: "1,250.50" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByText("SAMPLE HOMES"));
    expect((screen.getByLabelText("Balance") as HTMLInputElement).value).toBe("500.00");
    fireEvent.change(screen.getByLabelText("Balance"), { target: { value: "-300" } });
    fireEvent.submit(screen.getByLabelText("Balance"));
    const list = screen.getByRole("table", { name: "To post" });
    expect(within(list).getByText("1,250.50")).toBeTruthy();
    expect(within(list).getByText("-300.00")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Post Beg. Balance" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Post Beg. Balance" })).getByRole("button", { name: "Post" }));
    await screen.findByText(/Posted 2 beginning balances/);
    expect(api.post.mock.calls[0]![0]).toBe("customer");
    expect(api.post.mock.calls[0]![2]).toEqual([
      { partyId: 7, amountCents: 125_050 },
      { partyId: 8, amountCents: -30_000 },
    ]);
    expect(within(list).getByText(/Nothing to post yet/)).toBeTruthy();
  });

  it("a bad amount can't be added; Exit with lines asks first", async () => {
    const onExit = vi.fn();
    render(<PostBalanceScreen party="supplier" onExit={onExit} />);
    fireEvent.click(await screen.findByText("SAMPLE BUILDERS"));
    fireEvent.change(screen.getByLabelText("Balance"), { target: { value: "abc" } });
    expect(screen.getByRole("alert").textContent).toContain("Type pesos");
    expect(screen.getByRole("button", { name: "Add" })).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText("Balance"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    expect(onExit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Leave without posting" }));
    expect(onExit).toHaveBeenCalled();
    expect(screen.getByRole("columnheader", { name: "Supplier Balance" })).toBeTruthy();
  });

  it("an error posting shows and keeps the lines", async () => {
    api.post.mockRejectedValue({ kind: "notFound", message: "That customer is not in the list." });
    render(<PostBalanceScreen party="customer" onExit={() => {}} />);
    fireEvent.click(await screen.findByText("SAMPLE BUILDERS"));
    fireEvent.change(screen.getByLabelText("Balance"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "Post Beg. Balance" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Post" }));
    expect(await screen.findByText("That customer is not in the list.")).toBeTruthy();
    expect(within(screen.getByRole("table", { name: "To post" })).getByText("5.00")).toBeTruthy();
  });
});
