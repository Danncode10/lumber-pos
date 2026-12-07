import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SettingsScreen } from "./SettingsScreen";
import { devApi, exportApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  storeApi: { set: vi.fn() },
  devApi: { loadSampleData: vi.fn(), clearData: vi.fn() },
  exportApi: { allData: vi.fn(), sendToDeveloper: vi.fn() },
  // Stock on Hand check: nothing to check (the panel hides itself).
  stockApi: { checkList: vi.fn(async () => ({ items: [], total: 0 })), checkDecide: vi.fn() },
}));

const dev = vi.mocked(devApi);
const store = { storeName: "Big A", address: "", tin: "", phone: "", receiptFooter: "", developerEmail: "" };

describe("SettingsScreen developer tools (dev app)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("clearing asks first, and Cancel clears nothing", async () => {
    render(<SettingsScreen store={store} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear all data" }));
    expect(screen.getByRole("alert").textContent).toContain("Delete every product, sale and stock record");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(dev.clearData).not.toHaveBeenCalled();

    dev.clearData.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Clear all data" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, clear everything" }));
    expect((await screen.findByRole("status")).textContent).toContain("empty store again");
    await waitFor(() => expect(dev.clearData).toHaveBeenCalledOnce());
  });

  it("loading sample data says how much was added", async () => {
    dev.loadSampleData.mockResolvedValue([33, 4012]);
    render(<SettingsScreen store={store} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Load sample data" }));
    expect((await screen.findByRole("status")).textContent).toContain("33 products and 4,012 sales");
  });
});

describe("SettingsScreen export all data", () => {
  beforeEach(() => vi.resetAllMocks());

  it("saves the zip and says where; an error can be retried", async () => {
    const exp = vi.mocked(exportApi);
    exp.allData.mockRejectedValueOnce({ kind: "io", message: "Couldn't write the file." });
    exp.allData.mockResolvedValue({ path: "/Downloads/lumber-pos-data-2026-12-04-1530.zip", tables: 12, rows: 4321 });
    render(<SettingsScreen store={store} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Export all data" }));
    expect(await screen.findByText("Couldn't write the file.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findByText(/Saved 12 tables/)).textContent).toContain("4,321 rows) to /Downloads/lumber-pos-data-2026-12-04-1530.zip");
  });
});

describe("SettingsScreen send data to developer", () => {
  beforeEach(() => vi.resetAllMocks());

  it("says to type the email first, then saves the zip and says the email is open", async () => {
    const exp = vi.mocked(exportApi);
    exp.sendToDeveloper.mockRejectedValueOnce({
      kind: "invalid",
      message: "Type the developer's email in Store details above and press Save, then try again.",
    });
    exp.sendToDeveloper.mockResolvedValue({ path: "/Downloads/x.zip", tables: 12, rows: 10, email: "dev@example.com" });
    render(<SettingsScreen store={store} onSaved={() => {}} />);
    expect(screen.getByLabelText("Developer's email (for Send data to developer)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send data to developer" }));
    expect(await screen.findByText(/Type the developer's email/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findByText(/Saved 12 tables/)).textContent).toContain("The email to dev@example.com is open: attach that file");
    expect(exp.allData).not.toHaveBeenCalled();
  });
});

describe("SettingsScreen appearance", () => {
  beforeEach(() => localStorage.clear());

  it("switches between light and dark at once and remembers it on this computer", () => {
    render(<SettingsScreen store={store} onSaved={() => {}} />);
    expect(screen.getByRole("radio", { name: "Same as computer" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.getByRole("radio", { name: "Light" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("lumber-pos.theme")).toBe("dark");
  });
});
