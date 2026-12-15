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
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByRole("alert").textContent).toBe("You can't remove yourself.");
    fireEvent.click(screen.getByText("Sample Ana"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Removed: ana can't log on any more.")).toBeTruthy();
    expect(usersApi.remove).toHaveBeenCalledWith(2);
  });

  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const open = async (onExit = () => {}) => {
    render(<UsernameEntryScreen me={boss} onMe={() => {}} onExit={onExit} />);
    await screen.findByText("Sample Ana");
  };

  it("the boxes are open right away: type a new staff and Save, then the boxes are ready for the next one", async () => {
    vi.mocked(usersApi.create).mockResolvedValue({ ...ana, id: 3, username: "ben" });
    await open();
    for (const label of ["Username", "Password", "Confirm Password", "Staff Name"]) expect(screen.getByLabelText(label)).toHaveProperty("readOnly", false);
    expect(screen.getByLabelText("Level")).toHaveProperty("disabled", false);
    screen.getAllByRole("button").forEach((b) => expect(b).toHaveProperty("disabled", false));
    type("Username", "ben");
    type("Password", "1234");
    type("Confirm Password", "1234");
    type("Staff Name", "Sample Ben");
    press("Save");
    press("Yes");
    expect(await screen.findByText("Saved: ben can log on.")).toBeTruthy();
    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe("");
  });

  it("click a staff, type over it, Update (an empty Password keeps the old one)", async () => {
    vi.mocked(usersApi.update).mockResolvedValue({ ...ana, staffName: "Sample Anna" });
    await open();
    fireEvent.click(screen.getByText("Sample Ana"));
    type("Staff Name", "Sample Anna");
    press("Update");
    press("Yes");
    expect(await screen.findByText("Updated: ana.")).toBeTruthy();
    expect(usersApi.update).toHaveBeenCalledWith(2, { username: "ana", staffName: "Sample Anna", level: "cashier", password: "", confirm: "" });
  });

  it("a button that can't do anything yet says what to do", async () => {
    await open();
    for (const name of ["Edit", "Update", "Remove"]) {
      press(name);
      expect(screen.getByRole("alert").textContent).toBe("Click a staff in the list first.");
    }
    press("Save");
    expect(screen.getByRole("alert").textContent).toBe("Type the Username.");
    type("Username", "ben");
    press("Save");
    expect(screen.getByRole("alert").textContent).toBe("The Password needs at least 4 letters or numbers.");
    expect(document.activeElement).toBe(screen.getByLabelText("Password"));
    press("Update");
    expect(screen.getByRole("alert").textContent).toBe("This is a new staff: press Save.");
    press("RETRIEVE");
    expect(screen.getByRole("alert").textContent).toBe("Type the staff's name first, or click them in the list.");
    expect(usersApi.create).not.toHaveBeenCalled();
  });

  it("asks before losing what was typed", async () => {
    const onExit = vi.fn();
    await open(onExit);
    type("Username", "ben");
    fireEvent.click(screen.getByText("Sample Ana"));
    press("Keep working");
    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe("ben");
    fireEvent.click(screen.getByText("Sample Ana"));
    press("Leave without saving");
    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe("ana");
    press("Close");
    expect(onExit).toHaveBeenCalled();
  });
});
