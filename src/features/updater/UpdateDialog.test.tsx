import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { UpdateDialog } from "./UpdateDialog";

const update = { version: "1.4.0", currentVersion: "1.3.9", body: "• Fixed the report export" };

describe("UpdateDialog", () => {
  it("offers Later and Update and restart", () => {
    const onInstall = vi.fn();
    const onLater = vi.fn();
    render(<UpdateDialog appName="My App" update={update} progress={null} onInstall={onInstall} onLater={onLater} />);

    expect(screen.getByRole("dialog", { name: "My App 1.4.0 is available." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Update and restart" }));
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(onInstall).toHaveBeenCalledOnce();
    expect(onLater).toHaveBeenCalledOnce();
  });

  it("shows what's new right away, and can hide it", () => {
    render(<UpdateDialog appName="My App" update={update} progress={null} onInstall={() => {}} onLater={() => {}} />);
    expect(screen.getByText(update.body)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide notes" }));
    expect(screen.queryByText(update.body)).toBeNull();
  });

  it("cannot be dismissed while installing", () => {
    const onLater = vi.fn();
    render(<UpdateDialog appName="My App" update={update} progress={40} onInstall={() => {}} onLater={onLater} />);
    expect(screen.queryByRole("button", { name: "Later" })).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onLater).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("Downloading");
  });
});
