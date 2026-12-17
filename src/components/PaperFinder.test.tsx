import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PaperFinder } from "./PaperFinder";
import { papersApi, type Paper } from "../lib/api";

vi.mock("../lib/api", () => ({ papersApi: { page: vi.fn(), setDates: vi.fn(), deleteMany: vi.fn() } }));
const api = vi.mocked(papersApi);

// Made-up invoices: T1 to T4, the newest first, all in February by mistake.
const at = (day: number) => new Date(2026, 1, day, 9, 30).getTime();
const paper = (n: number, day: number): Paper => ({ at: at(day), invRef: `T${n}`, party: "SAMPLE", invType: "CASH", totalCents: 100, item: "NAILS", unit: "kg", qty: 1, lines: 1 });

async function list(days = [11, 11, 11, 11], mayChange = () => true) {
  api.page.mockResolvedValue({ items: days.map((d, i) => paper(i + 1, d)), total: 120 });
  const onOpen = vi.fn().mockResolvedValue(true);
  const onDone = vi.fn();
  render(<PaperFinder kind="sale" openRef={null} version={0} onOpen={onOpen} mayChange={mayChange} onDone={onDone} onChosen={vi.fn()} />);
  const row = (await screen.findByText("T1")).closest("tr")!;
  return { onOpen, onDone, row };
}
const selected = () => screen.getAllByRole("checkbox", { name: /^Select T/, checked: true }).map((b) => b.getAttribute("aria-label")!.slice(7));
const pickDate = (value: string) => fireEvent.change(within(screen.getByRole("dialog")).getByLabelText(/^Right date/), { target: { value } });

describe("PaperFinder: selecting several", () => {
  beforeEach(() => vi.resetAllMocks());

  it("boxes, Shift+click for a run, and the page's own box; a plain click still opens", async () => {
    const { onOpen } = await list();
    fireEvent.click(screen.getByLabelText("Select T1"));
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("T3"), { shiftKey: true });
    expect(selected()).toEqual(["T1", "T2", "T3"]);
    expect(screen.getByText("3 invoices selected")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Select T2"));
    expect(selected()).toEqual(["T1", "T3"]);
    fireEvent.click(screen.getByLabelText("Select all on this page"));
    expect(selected()).toHaveLength(4);
    fireEvent.click(screen.getByLabelText("Select all on this page"));
    expect(screen.queryByText(/selected/)).toBeNull();
    fireEvent.click(screen.getByText("T3"));
    expect(onOpen).toHaveBeenCalledWith("T3");
  });

  it("Shift+↓ selects on the way and Shift+↑ lets go again; kept on another page", async () => {
    const { row } = await list();
    row.focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown", shiftKey: true });
    expect(selected()).toEqual(["T1", "T2", "T3"]);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp", shiftKey: true });
    expect(selected()).toEqual(["T1", "T2"]);
    api.page.mockResolvedValue({ items: [paper(9, 10)], total: 120 });
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.click(await screen.findByLabelText("Select T9"));
    expect(screen.getByText("3 invoices selected")).toBeTruthy();
  });

  it("gives them one right date, keeping each one's time; not a day still to come", async () => {
    api.setDates.mockResolvedValue(null);
    const { onDone } = await list();
    fireEvent.click(screen.getByLabelText("Select T1"));
    fireEvent.click(screen.getByLabelText("Select T2"));
    fireEvent.click(screen.getByRole("button", { name: "Change date" }));
    expect(screen.queryByLabelText("Keep the days apart")).toBeNull();
    pickDate("2099-01-01");
    expect(screen.getByRole("alert").textContent).toBe("The date can't be in the future.");
    pickDate("2026-03-05");
    fireEvent.click(screen.getByRole("button", { name: "Change 2 invoices" }));
    expect(screen.getByRole("dialog", { name: "Are you sure?" }).textContent).toContain("2 invoices");
    expect(api.setDates).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect((screen.getByLabelText("Right date") as HTMLInputElement).value).toBe("2026-03-05");
    fireEvent.click(screen.getByRole("button", { name: "Change 2 invoices" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    const right = new Date(2026, 2, 5, 9, 30).getTime();
    await waitFor(() =>
      expect(api.setDates).toHaveBeenCalledWith("sale", [
        { invRef: "T1", at: right },
        { invRef: "T2", at: right },
      ]),
    );
    expect(onDone).toHaveBeenCalledWith(["T1", "T2"], "Date of 2 invoices changed to Mar 5, 2026.");
    expect(screen.queryByText(/selected/)).toBeNull();
  });

  it("while some are selected a click selects too and opens nothing", async () => {
    const { onOpen } = await list();
    fireEvent.click(screen.getByLabelText("Select T1"));
    fireEvent.click(screen.getByText("T3"));
    expect(selected()).toEqual(["T1", "T3"]);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("nothing is selected while the open one is half changed", async () => {
    await list(undefined, () => false);
    fireEvent.click(screen.getByLabelText("Select T1"));
    expect(screen.queryByText(/selected/)).toBeNull();
  });

  it("Delete selected warns in red first; refused = still selected", async () => {
    api.deleteMany.mockRejectedValueOnce({ kind: "invalid", message: "Nothing was deleted. T2 has a payment." }).mockResolvedValue(null);
    const { onDone } = await list();
    fireEvent.click(screen.getByLabelText("Select T1"));
    fireEvent.click(screen.getByLabelText("Select T2"));
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    const box = screen.getByRole("dialog", { name: "Delete 2 invoices?" });
    expect(within(box).getByRole("alert").textContent).toContain("can't be undone");
    expect(document.activeElement?.textContent).toBe("No");
    expect(api.deleteMany).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole("button", { name: "Yes, delete 2 invoices" }));
    await screen.findByText("Nothing was deleted. T2 has a payment.");
    expect(selected()).toEqual(["T1", "T2"]);
    fireEvent.click(within(box).getByRole("button", { name: "Yes, delete 2 invoices" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(["T1", "T2"], "2 invoices deleted. Every item goes back to stock."));
    expect(api.deleteMany).toHaveBeenCalledWith("sale", ["T1", "T2"]);
  });

  it("several days move together, or all go on the same day; refused = nothing lost", async () => {
    api.setDates.mockRejectedValueOnce({ kind: "not_found", message: "INV REF NO T2 was deleted." }).mockResolvedValue(null);
    await list([13, 12, 11, 11]);
    fireEvent.click(screen.getByLabelText("Select all on this page"));
    fireEvent.click(screen.getByRole("button", { name: "Change date" }));
    pickDate("2026-03-05");
    expect(screen.getByText("They become Mar 5, 2026 to Mar 7, 2026.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change 4 invoices" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await screen.findByText("INV REF NO T2 was deleted.");
    const days = () => api.setDates.mock.lastCall![1].map((d) => new Date(d.at).getDate());
    expect(days()).toEqual([7, 6, 5, 5]);
    fireEvent.click(screen.getByLabelText("All on the same day"));
    fireEvent.click(screen.getByRole("button", { name: "Change 4 invoices" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(days()).toEqual([5, 5, 5, 5]));
  });
});
