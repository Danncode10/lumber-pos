import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { InvoiceControlScreen } from "./InvoiceControlScreen";
import { bookletsApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({ bookletsApi: { plan: vi.fn(), save: vi.fn(), list: vi.fn(), of: vi.fn() } }));
const api = vi.mocked(bookletsApi);

const b = (controlNo: number, startNo: number) => ({ controlNo, startNo, endNo: startNo + 49 });

describe("InvoiceControlScreen (Setup → Invoice Control)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.list.mockResolvedValue({ items: [b(12, 20551)], total: 1 });
  });

  it("Start → Go lists the booklets, Remove drops one, Save asks and saves the rest", async () => {
    api.plan.mockResolvedValue([b(13, 20601), b(14, 20651), b(15, 20701)]);
    api.save.mockResolvedValue(2);
    render(<InvoiceControlScreen onExit={() => {}} />);
    expect(await within(screen.getByRole("table", { name: "Saved booklets" })).findByText("20551")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.change(screen.getByLabelText("Control No."), { target: { value: "13" } });
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "20601" } });
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "20750" } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    const grid = screen.getByRole("table", { name: "Booklets to save" });
    expect(await within(grid).findByText("20701")).toBeTruthy();
    expect(api.plan).toHaveBeenCalledWith(13, 20601, 20750);
    expect((screen.getByLabelText("No of Booklet") as HTMLInputElement).value).toBe("3");

    fireEvent.click(within(grid).getByText("20701"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(within(grid).queryByText("20701")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure you want to Save this Control number?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("status")).textContent).toBe("Saved 2 booklets.");
    expect(api.save).toHaveBeenCalledWith([b(13, 20601), b(14, 20651)]);
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
  });

  it("numbers are checked; the server's message shows; Exit asks while started", async () => {
    api.plan.mockRejectedValue({ kind: "invalid", message: "Start to End must be whole booklets of 50 (e.g. 20601 to 20650): this is 40 numbers." });
    const onExit = vi.fn();
    render(<InvoiceControlScreen onExit={onExit} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect((await screen.findByRole("alert")).textContent).toContain("as numbers");
    fireEvent.change(screen.getByLabelText("Control No."), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect((await screen.findByRole("alert")).textContent).toContain("whole booklets of 50");
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    fireEvent.click(screen.getByRole("button", { name: "Exit without saving" }));
    expect(onExit).toHaveBeenCalledOnce();
  });
});
