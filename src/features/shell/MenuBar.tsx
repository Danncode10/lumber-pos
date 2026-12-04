import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { MENUS, type Menu, type MenuItem } from "./menus";

type Props = {
  /** The item whose screen is showing: its menu is highlighted. */
  current: string | null;
  onPick: (item: MenuItem) => void;
};

/** "Setup" with key "s" → S underlined, as in the old program's menus. */
function AccessLabel({ label, accessKey }: { label: string; accessKey: string }) {
  const i = label.toLowerCase().indexOf(accessKey);
  if (i < 0) return <>{label}</>;
  return (
    <>
      {label.slice(0, i)}
      <u>{label[i]}</u>
      {label.slice(i + 1)}
    </>
  );
}

/**
 * The old program's menu bar, modern look: click a menu (or Alt + its letter), hover to switch
 * while one is open, arrows to move, Enter to open an item, Esc to close.
 */
export function MenuBar({ current, onPick }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const panel = useRef<HTMLDivElement>(null);
  const currentMenu = MENUS.find((m) => m.groups.some((g) => g.some((i) => i.id === current)))?.id ?? null;

  const focusItem = (which: "first" | "last" | 1 | -1) => {
    const items = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      which === "first" ? 0 : which === "last" ? items.length - 1 : at < 0 ? 0 : (at + which + items.length) % items.length;
    items[next]?.focus();
  };

  const openMenu = (id: string, focus: "first" | null) => {
    setOpen(id);
    if (focus) requestAnimationFrame(() => focusItem("first"));
  };

  const close = (refocus: boolean) => {
    if (refocus && open) buttons.current[open]?.focus();
    setOpen(null);
  };

  // Alt + letter opens a menu; a click outside closes it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const menu = MENUS.find((m) => e.code === `Key${m.key.toUpperCase()}`);
      if (!menu) return;
      e.preventDefault();
      setOpen(menu.id);
      requestAnimationFrame(() => focusItem("first"));
    };
    const onDown = (e: MouseEvent) => {
      if (bar.current && !bar.current.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, []);

  const step = (menu: Menu, by: 1 | -1) => {
    const i = MENUS.indexOf(menu);
    const next = MENUS[(i + by + MENUS.length) % MENUS.length];
    if (!next) return;
    buttons.current[next.id]?.focus();
    openMenu(next.id, "first");
  };

  const onMenuKey = (menu: Menu) => (e: ReactKeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (open !== menu.id) openMenu(menu.id, "first");
      else focusItem(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (open !== menu.id) openMenu(menu.id, null);
      requestAnimationFrame(() => focusItem(open === menu.id ? -1 : "last"));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      step(menu, 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      step(menu, -1);
    } else if (e.key === "Tab") {
      setOpen(null);
    }
  };

  return (
    <div className="menubar" role="menubar" aria-label="Main menu" ref={bar}>
      {MENUS.map((menu) => {
        const isOpen = open === menu.id;
        return (
          <div key={menu.id} className="menubar__menu" onKeyDown={onMenuKey(menu)}>
            <button
              ref={(el) => {
                buttons.current[menu.id] = el;
              }}
              type="button"
              role="menuitem"
              aria-label={menu.label}
              aria-haspopup="menu"
              aria-expanded={isOpen}
              aria-keyshortcuts={`Alt+${menu.key.toUpperCase()}`}
              className={`menubar__item${isOpen ? " is-open" : ""}${currentMenu === menu.id ? " is-on" : ""}`}
              onClick={() => (isOpen ? setOpen(null) : openMenu(menu.id, null))}
              onMouseEnter={() => open && open !== menu.id && setOpen(menu.id)}
            >
              <AccessLabel label={menu.label} accessKey={menu.key} />
            </button>
            {isOpen && (
              <div className="menu" role="menu" aria-label={menu.label} ref={panel}>
                {menu.groups.map((group, g) => (
                  <div key={g} className="menu__group" role="group">
                    {group.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        className={`menu__item${item.id === current ? " is-on" : ""}`}
                        disabled={item.soon}
                        aria-disabled={item.soon || undefined}
                        onClick={() => {
                          setOpen(null);
                          onPick(item);
                        }}
                      >
                        <span className="menu__label">
                          {item.label}
                          {item.hint && <small>{item.hint}</small>}
                        </span>
                        {item.soon && <span className="menu__soon">Soon</span>}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
