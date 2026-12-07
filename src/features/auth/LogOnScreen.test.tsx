import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LogOnScreen } from "./LogOnScreen";
import { AuthGate } from "./AuthGate";
import { authApi, LOGGED_OFF } from "../../lib/api";

vi.mock("../../lib/api", async (orig) => ({
  ...(await orig<typeof import("../../lib/api")>()),
  appApi: { exit: vi.fn() },
  authApi: { status: vi.fn(), setup: vi.fn(), logOn: vi.fn(), logOff: vi.fn() },
}));

// Made-up staff (never real store data).
const ana = { id: 2, username: "ana", staffName: "Sample Ana", level: "cashier" as const };

describe("Log on", () => {
  beforeEach(() => vi.resetAllMocks());

  it("OK logs on; a wrong password shows the message and empties the box", async () => {
    vi.mocked(authApi.logOn).mockRejectedValueOnce({ kind: "invalid", message: "Wrong Username or Password." }).mockResolvedValueOnce(ana);
    const onDone = vi.fn();
    render(<LogOnScreen setup={false} onDone={onDone} />);
    expect(screen.getByRole("heading", { name: "User Validation" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "ana" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(await screen.findByText("Wrong Username or Password.")).toBeTruthy();
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith(ana));
    expect(authApi.logOn).toHaveBeenLastCalledWith("ana", "1234");
  });

  it("first start asks for the administrator", async () => {
    vi.mocked(authApi.setup).mockResolvedValue({ ...ana, level: "admin" });
    render(<LogOnScreen setup onDone={() => {}} />);
    expect(screen.getByRole("heading", { name: "Set up the administrator" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "boss" } });
    fireEvent.change(screen.getByLabelText("Staff Name"), { target: { value: "Sample Owner" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "1234" } });
    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(authApi.setup).toHaveBeenCalledWith({ username: "boss", staffName: "Sample Owner", level: "admin", password: "1234", confirm: "1234" }));
  });

  it("the gate shows the store only after log on, and goes back to Log on when Rust says logged off", async () => {
    vi.mocked(authApi.status).mockResolvedValue({ needsSetup: false, user: ana });
    render(<AuthGate>{(s) => <p>Store for {s.user.username}</p>}</AuthGate>);
    expect(await screen.findByText("Store for ana")).toBeTruthy();
    window.dispatchEvent(new Event(LOGGED_OFF));
    expect(await screen.findByRole("heading", { name: "User Validation" })).toBeTruthy();
  });
});
