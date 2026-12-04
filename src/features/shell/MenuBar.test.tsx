import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MenuBar } from "./MenuBar";
import { MENUS, menuOf } from "./menus";
import guide from "../../../docs/NAVIGATION.md?raw";

describe("menus", () => {
  it("keeps the old program's five menus in order, every item id unique", () => {
    expect(MENUS.map((m) => m.label)).toEqual(["Setup", "Transaction", "Monitoring", "Report", "Utility"]);
    const ids = MENUS.flatMap((m) => m.groups.flat().map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    // Every item either opens something or says it is coming.
    for (const id of ids) {
      const item = menuOf(id)?.item;
      expect(Boolean(item?.go) !== Boolean(item?.soon)).toBe(true);
    }
  });
});

describe("docs/NAVIGATION.md", () => {
  it("lists every menu and menu item, and says Soon only for items not built", () => {
    for (const menu of MENUS) {
      expect(guide, `menu ${menu.label}`).toContain(`#### ${menu.label}`);
      for (const item of menu.groups.flat()) {
        const row = guide.split("\n").find((l) => l.startsWith(`| ${item.label} |`));
        expect(row, `"${item.label}" has no row in docs/NAVIGATION.md`).toBeTruthy();
        expect(row!.includes("| Soon"), `"${item.label}" Soon in the guide must match menus.ts`).toBe(Boolean(item.soon));
      }
    }
  });
});

describe("MenuBar", () => {
  it("opens a menu, picks an item, and closes", () => {
    const onPick = vi.fn();
    render(<MenuBar current={null} onPick={onPick} />);
    fireEvent.click(screen.getByRole("menuitem", { name: "Transaction" }));
    expect(screen.getByRole("menu", { name: "Transaction" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: /Purchase Entry/ }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "purchase-entry" }));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("shows items not built yet as Soon and does not pick them", () => {
    const onPick = vi.fn();
    render(<MenuBar current={null} onPick={onPick} />);
    fireEvent.click(screen.getByRole("menuitem", { name: "Monitoring" }));
    const ledger = screen.getByRole("menuitem", { name: /AR Ledger - Customer/ }) as HTMLButtonElement;
    expect(ledger.disabled).toBe(true);
    expect(ledger.textContent).toContain("Soon");
    fireEvent.click(ledger);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("Alt + letter opens a menu, hover switches, Escape closes", () => {
    render(<MenuBar current={null} onPick={() => {}} />);
    fireEvent.keyDown(window, { altKey: true, code: "KeyU", key: "u" });
    expect(screen.getByRole("menu", { name: "Utility" })).toBeTruthy();
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: "Report" }));
    expect(screen.getByRole("menu", { name: "Report" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menu", { name: "Report" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("marks the menu of the screen that is showing", () => {
    render(<MenuBar current="sales-entry" onPick={() => {}} />);
    expect(screen.getByRole("menuitem", { name: "Transaction" }).className).toContain("is-on");
    expect(screen.getByRole("menuitem", { name: "Setup" }).className).not.toContain("is-on");
  });
});
