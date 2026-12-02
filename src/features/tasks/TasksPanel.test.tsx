import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TasksPanel } from "./TasksPanel";
import { tasksApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  tasksApi: { list: vi.fn(), create: vi.fn(), setDone: vi.fn(), remove: vi.fn() },
}));

const api = vi.mocked(tasksApi);

describe("TasksPanel", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows the empty state", async () => {
    api.list.mockResolvedValue([]);
    render(<TasksPanel />);
    expect(await screen.findByText("No tasks yet.")).toBeTruthy();
  });

  it("adds a task and clears the input", async () => {
    const task = { id: 1, title: "ship v1", done: false, createdAt: 0 };
    api.list.mockResolvedValueOnce([]).mockResolvedValueOnce([task]);
    api.create.mockResolvedValue(task);
    render(<TasksPanel />);

    const input = await screen.findByLabelText("New task");
    fireEvent.change(input, { target: { value: "ship v1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText("ship v1")).toBeTruthy();
    expect(api.create).toHaveBeenCalledWith("ship v1");
    await waitFor(() => expect((input as HTMLInputElement).value).toBe(""));
  });

  it("keeps what the user typed when saving fails", async () => {
    api.list.mockResolvedValue([]);
    api.create.mockRejectedValue({ kind: "invalid", message: "Keep tasks under 200 characters." });
    render(<TasksPanel />);

    const input = await screen.findByLabelText("New task");
    fireEvent.change(input, { target: { value: "too long" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe("too long");
  });

  it("offers a retry when loading fails", async () => {
    api.list.mockRejectedValueOnce({ kind: "db", message: "Your data couldn't be read." }).mockResolvedValueOnce([]);
    render(<TasksPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No tasks yet.")).toBeTruthy();
  });
});
