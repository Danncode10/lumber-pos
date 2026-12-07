import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ConnectedDevicesScreen } from "./ConnectedDevicesScreen";
import { lanApi, type LanStatus } from "../../lib/api";

vi.mock("../../lib/api", () => ({ lanApi: { status: vi.fn(), set: vi.fn(), disconnect: vi.fn() } }));

// Made-up device and staff (never real store data).
const off: LanStatus = { enabled: false, running: false, port: 8787, address: null, problem: null, devices: [] };
const on: LanStatus = {
  enabled: true,
  running: true,
  port: 8787,
  address: "http://192.168.1.20:8787",
  problem: null,
  devices: [{ id: 1, name: "Android tablet · Chrome", address: "192.168.1.31", username: "ana", staffName: "Sample Ana", sinceMs: Date.now(), lastSeenMs: Date.now(), online: true }],
};

describe("Utility → Connected Devices", () => {
  beforeEach(() => vi.resetAllMocks());

  it("turns tablets on and shows the address to open and who is connected", async () => {
    vi.mocked(lanApi.status).mockResolvedValue(off);
    vi.mocked(lanApi.set).mockResolvedValue(on);
    render(<ConnectedDevicesScreen onExit={() => {}} />);
    expect(await screen.findByText("Tablets are off.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Let tablets connect" }));
    expect((await screen.findByLabelText("Tablet address")).textContent).toBe("http://192.168.1.20:8787");
    expect(lanApi.set).toHaveBeenCalledWith(true, 8787);
    const row = within(screen.getByRole("table", { name: "Devices" })).getByText("Android tablet · Chrome").closest("tr")!;
    expect(row.textContent).toContain("Sample Ana (ana)");
    expect(row.textContent).toContain("Online");
  });

  it("turning off with tablets online asks first; Disconnect sends one away", async () => {
    vi.mocked(lanApi.status).mockResolvedValue(on);
    vi.mocked(lanApi.disconnect).mockResolvedValue({ ...on, devices: [] });
    vi.mocked(lanApi.set).mockResolvedValue(off);
    render(<ConnectedDevicesScreen onExit={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(lanApi.disconnect).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Turn tablets off" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Turn off" }));
    await vi.waitFor(() => expect(lanApi.set).toHaveBeenCalledWith(false, 8787));
  });
});
