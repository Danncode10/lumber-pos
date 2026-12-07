import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { UsernameEntryScreen } from "./UsernameEntryScreen";
import { usersApi } from "../../lib/api";

vi.mock("../../lib/api", async (orig) => ({
  ...(await orig<typeof import("../../lib/api")>()),
  usersApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

// Made-up staff (never real store data).
const boss = { id: 1, username: "boss", staffName: "Sample Owner", level: "admin" as const };
const ana = { id: 2, username: "ana", staffName: "Sample Ana", level: "cashier" as const };

describe("Setup → Employee (Username Entry)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(usersApi.list).mockResolvedValue([ana, boss]);
  });

  it("New → Save adds a staff with a level", async () => {
    vi.mocked(usersApi.create).mockResolvedValue({ ...ana, id: 3, username: "ben", staffName: "Sample Ben", level: "encoder" });
    render(<UsernameEntryScreen me={boss} onMe={() => {}} onExit={() => {}} />);
    await screen.findByText("Sample Ana");
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "ben" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "1234" } });
    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "1235" } });
    expect(screen.getByRole("alert").textContent).toBe("Password and Confirm Password are not the same.");
    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "1234" } });
    fireEvent.change(screen.getByLabelText("Staff Name"), { target: { value: "Sample Ben" } });
    fireEvent.change(screen.getByLabelText("Level"), { target: { value: "encoder" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Saved: ben can log on.")).toBeTruthy();
    expect(usersApi.create).toHaveBeenCalledWith({ username: "ben", staffName: "Sample Ben", level: "encoder", password: "1234", confirm: "1234" });
  });

  it("RETRIEVE finds by staff name; nobody removes themself", async () => {
    render(<UsernameEntryScreen me={boss} onMe={() => {}} onExit={() => {}} />);
    await screen.findByText("Sample Ana");
    fireEvent.change(screen.getByLabelText("STAFF NICK NAME TO RETRIEVE"), { target: { value: "owner" } });
    fireEvent.click(screen.getByRole("button", { name: "RETRIEVE" }));
    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe("boss");
    expect(screen.getByRole("button", { name: "Remove" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByText("Sample Ana"));
    expect(screen.getByRole("button", { name: "Remove" })).toHaveProperty("disabled", false);
  });
});
