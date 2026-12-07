import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ExitDialog } from "./ExitDialog";
import { appApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({ appApi: { exit: vi.fn() } }));

describe("Exit (F12)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("asks, then closes the program; Stay keeps it open", () => {
    vi.mocked(appApi.exit).mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<ExitDialog unsaved={false} onClose={onClose} />);
    expect(screen.getByText("Exit the program?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stay" }));
    expect(onClose).toHaveBeenCalled();
    expect(appApi.exit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    expect(appApi.exit).toHaveBeenCalledTimes(1);
  });

  it("warns when Customer Sales Entry has items not saved, and shows a failure", async () => {
    vi.mocked(appApi.exit).mockRejectedValue({ kind: "internal", message: "Could not close." });
    render(<ExitDialog unsaved onClose={() => {}} />);
    expect(screen.getByText(/items that are not saved/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    expect(await screen.findByText(/Could not close/)).toBeTruthy();
  });
});
