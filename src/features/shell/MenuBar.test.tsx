import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MenuBar } from "./MenuBar";
import { MENUS, itemsOf, menuOf } from "./menus";
import guide from "../../../docs/NAVIGATION.md?raw";

describe("menus", () => {
  it("keeps the old program's five menus in order, every item id unique", () => {
    expect(MENUS.map((m) => m.label)).toEqual(["Setup", "Transaction", "Monitoring", "Report", "Utility"]);
    const ids = MENUS.flatMap((m) => itemsOf(m).map((x) => x.item.id));
    expect(new Set(ids).size).toBe(ids.length);
    // Every item opens something, says it is coming, or is a submenu (▸) of such items.
    for (const id of ids) {
      const item = menuOf(id)?.item;
      expect([Boolean(item?.go), Boolean(item?.soon), Boolean(item?.items)].filter(Boolean).length).toBe(1);
    }
  });
});

describe("docs/NAVIGATION.md", () => {
  it("lists every menu and menu item, and says Soon only for items not built", () => {
    for (const menu of MENUS) {
      expect(guide, `menu ${menu.label}`).toContain(`#### ${menu.label}`);
      for (const { item, path } of itemsOf(menu)) {
        const row = guide.split("\n").find((l) => l.startsWith(`| ${path} |`));
        expect(row, `"${path}" has no row in docs/NAVIGATION.md`).toBeTruthy();
        expect(row!.includes("| Soon"), `"${path}" Soon in the guide must match menus.ts`).toBe(Boolean(item.soon));
      }
    }
  });
});

describe("MenuBar", () => {
  it("has Edit/Delete right in the menu for stock transfers and returns (the store asked, 2026-12-22)", () => {
    const onPick = vi.fn();
    render(<MenuBar current={null} onPick={onPick} />);
    for (const [name, screenName] of [
      [/Edit\/Delete Stock Transfer/, "editTransfer"],
      [/Edit\/Delete Sales Return/, "editSalesReturn"],
      [/Edit\/Delete Purchase Return/, "editPurchaseReturn"],
    ] as const) {
      fireEvent.click(screen.getByRole("menuitem", { name: "Transaction" }));
      fireEvent.click(screen.getByRole("menuitem", { name }));
      expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ go: { screen: screenName } }));
    }
  });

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
    fireEvent.click(screen.getByRole("menuitem", { name: "Utility" }));
    const ledger = screen.getByRole("menuitem", { name: /Forward Balance - Customer/ }) as HTMLButtonElement;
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

  it("opens a submenu (▸) under its item and picks from it", () => {
    const onPick = vi.fn();
    render(<MenuBar current={null} onPick={onPick} />);
    fireEvent.click(screen.getByRole("menuitem", { name: "Transaction" }));
    const payment = screen.getByRole("menuitem", { name: /^Payment[▸▾]?$/ });
    expect(payment.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(payment);
    const sub = screen.getByRole("menu", { name: "Payment" });
    fireEvent.click(within(sub).getByRole("menuitem", { name: /Supplier/ }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "payment-supplier" }));
  });

  it("marks the menu of the screen that is showing", () => {
    render(<MenuBar current="sales-entry" onPick={() => {}} />);
    expect(screen.getByRole("menuitem", { name: "Transaction" }).className).toContain("is-on");
    expect(screen.getByRole("menuitem", { name: "Setup" }).className).not.toContain("is-on");
  });
});

describe("menus by level (8.1)", () => {
  it("a cashier gets their short menu; the admin everything", async () => {
    const { menusFor, itemsOf } = await import("./menus");
    const ids = (level: "admin" | "encoder" | "cashier") => menusFor(level).flatMap((m) => itemsOf(m).map((x) => x.item.id));
    expect(ids("cashier")).toContain("sales-entry");
    expect(ids("cashier")).not.toContain("edit-sales");
    expect(ids("cashier")).not.toContain("edit-transfer");
    expect(ids("cashier")).not.toContain("employee");
    expect(ids("encoder")).toContain("edit-sales");
    expect(ids("encoder")).not.toContain("activity-log");
    expect(ids("admin")).toContain("activity-log");
    expect(menusFor("cashier").every((m) => m.groups.every((g) => g.length > 0))).toBe(true);
  });
});
