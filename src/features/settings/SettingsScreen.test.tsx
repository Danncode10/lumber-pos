import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SettingsScreen } from "./SettingsScreen";
import { devApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  storeApi: { set: vi.fn() },
  devApi: { loadSampleData: vi.fn(), clearData: vi.fn() },
}));

const dev = vi.mocked(devApi);
const store = { storeName: "Big A", address: "", tin: "", phone: "", receiptFooter: "" };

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
