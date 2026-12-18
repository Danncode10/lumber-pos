import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ActivityLogScreen } from "./ActivityLogScreen";
import { activityApi, type ActivityPage } from "../../lib/api";

vi.mock("../../lib/api", () => ({ activityApi: { page: vi.fn(), one: vi.fn(), exportCsv: vi.fn() } }));

const now = new Date().setHours(12, 0, 0, 0);
const staff = [
  { id: 1, username: "boss", active: true },
  { id: 2, username: "ana", active: false },
];
const page: ActivityPage = {
  items: [
    { id: 3, at: now, username: "boss", staffName: "Sample Boss", action: "Password changed", detail: "ana", work: "staff" },
    { id: 2, at: now - 86_400_000, username: "", staffName: "", action: "Log on refused", detail: "nobody", work: "staff" },
  ],
  total: 120,
  staff,
};

describe("Activity Log", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(activityApi.page).mockResolvedValue(page);
  });

  it("shows the last 7 days, a title for each day, who did what", async () => {
    render(<ActivityLogScreen store={null} onExit={() => {}} />);
    expect((await screen.findByText("Password changed")).closest("tr")!.textContent).toContain("boss Sample Boss");
    expect(screen.getByText(/^Today, /)).toBeTruthy();
    expect(screen.getByText(/^Yesterday, /)).toBeTruthy();
    expect(screen.getByText("Nobody")).toBeTruthy();
    const q = vi.mocked(activityApi.page).mock.calls[0]![0];
    expect(Math.round((q.toMs! - q.fromMs!) / 86_400_000)).toBe(7);
  });

  it("the filters ask again from the first page", async () => {
    render(<ActivityLogScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
    await waitFor(() => expect(activityApi.page).toHaveBeenLastCalledWith(expect.anything(), 50, 50));
    fireEvent.change(screen.getByLabelText("Staff"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Kind of work"), { target: { value: "staff" } });
    fireEvent.change(screen.getByLabelText("Find"), { target: { value: " ana " } });
    fireEvent.click(screen.getByLabelText("All"));
    await waitFor(() => expect(activityApi.page).toHaveBeenLastCalledWith({ fromMs: null, toMs: null, userId: 2, work: "staff", find: "ana" }, 0, 50));
  });

  it("nothing found, an error with Try again, and dates the wrong way round", async () => {
    vi.mocked(activityApi.page).mockRejectedValueOnce({ kind: "db", message: "Could not read it." });
    render(<ActivityLogScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByText("Password changed");
    vi.mocked(activityApi.page).mockResolvedValue({ items: [], total: 0, staff });
    fireEvent.change(screen.getByLabelText("Find"), { target: { value: "zzz" } });
    expect(await screen.findByText("Nothing found. Try more days, or All staff.")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Pick dates"));
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2020-01-01" } });
    expect(screen.getByText("The second date must be the same day or later.")).toBeTruthy();
  });

  it("a line clicked shows before and after, what stayed the same, and the items", async () => {
    vi.mocked(activityApi.one).mockResolvedValue({
      sheet: { title: "INV REF NO T0001", fields: [{ label: "Qty", old: "4", new: "3" }, { label: "Customer", old: "SAMPLE BUILDERS", new: "SAMPLE BUILDERS" }], lines: ["SAMPLE NAILS · 3 kg"] },
      around: [],
    });
    render(<ActivityLogScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByText("Password changed"));
    const changes = await screen.findByRole("table", { name: "What changed" });
    expect(changes.textContent).toContain("Qty43");
    expect(changes.textContent).not.toContain("SAMPLE BUILDERS");
    expect(screen.getByText("Not changed")).toBeTruthy();
    expect(screen.getByText("SAMPLE NAILS · 3 kg")).toBeTruthy();
    expect(activityApi.one).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("an older line shows what stock and prices did at that moment", async () => {
    vi.mocked(activityApi.page).mockResolvedValue({ ...page, items: [{ ...page.items[0]!, action: "Invoice item changed", detail: "INV REF NO T0001", work: "selling" }] });
    vi.mocked(activityApi.one).mockResolvedValue({ sheet: null, around: ["SAMPLE CEMENT · Stock on Hand +1 bag (SALES edited)"] });
    render(<ActivityLogScreen store={null} onExit={() => {}} />);
    fireEvent.click(await screen.findByText("Invoice item changed"));
    expect(await screen.findByText(/Stock on Hand \+1 bag/)).toBeTruthy();
    expect(screen.getByText(/has no before and after/)).toBeTruthy();
  });

  it("Download CSV saves what the filters show", async () => {
    vi.mocked(activityApi.exportCsv).mockResolvedValue("/Downloads/activity-log.csv");
    render(<ActivityLogScreen store={null} onExit={() => {}} />);
    await screen.findByText("Password changed");
    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    expect(await screen.findByText("activity-log.csv")).toBeTruthy();
    expect(screen.getByText("✓ Saved in Downloads")).toBeTruthy();
  });
});
