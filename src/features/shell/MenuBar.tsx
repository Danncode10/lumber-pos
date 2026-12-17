import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { Level } from "../../lib/api";
import { menusFor, itemsOf, type Menu, type MenuItem } from "./menus";
import { MENU_HELP, type MenuHelp } from "./menuHelp";

type Props = {
  /** The item whose screen is showing: its menu is highlighted. */
  current: string | null;
  onPick: (item: MenuItem) => void;
  /** The logged-on staff's level (8.1): items above it are not in the menus. */
  level?: Level;
};

type TipPos = { help: MenuHelp; top: number; left: number; side: "right" | "left" };

/** Inline SVG info circle — zero textContent, so menu button labels and test selectors never change. */
export function InfoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.75" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="8" cy="4.75" r="0.9" fill="currentColor" />
      <path d="M8 7.2V11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Floating plain-English explanation card (fixed so scrollbars never clip it). */
export function InfoCard({ tip }: { tip: TipPos }) {
  return (
    <div
      className={`info-tip info-tip--${tip.side}`}
      role="tooltip"
      style={{ top: tip.top, left: tip.left }}
    >
      <strong className="info-tip__title">{tip.help.title}</strong>
      <p className="info-tip__text">{tip.help.text}</p>
      {tip.help.example && <p className="info-tip__example">{tip.help.example}</p>}
    </div>
  );
}

function positionTip(el: HTMLElement, help: MenuHelp, below = false): TipPos {
  const r = el.getBoundingClientRect();
  const cardW = 300;
  if (below) {
    const left = Math.max(8, Math.min(r.left, window.innerWidth - cardW - 8));
    return { help, top: r.bottom + 8, left, side: "right" };
  }
  const gap = 10;
  const fitsRight = r.right + gap + cardW < window.innerWidth - 8;
  const left = fitsRight ? r.right + gap : Math.max(8, r.left - gap - cardW);
  const top = Math.max(10, Math.min(r.top - 8, window.innerHeight - 170));
  return { help, top, left, side: fitsRight ? "right" : "left" };
}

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

/** Items of one group or submenu. A submenu item (▸) opens its items just under it. */
function Items({ items, depth, current, expanded, onToggle, onPick, onHoverInfo, onLeaveInfo }: {
  items: MenuItem[];
  depth: number;
  current: string | null;
  expanded: Set<string>;
  onToggle: (id: string, open?: boolean) => void;
  onPick: (item: MenuItem) => void;
  onHoverInfo: (id: string, el: HTMLElement) => void;
  onLeaveInfo: () => void;
}) {
  return (
    <>
      {items.map((item) => {
        const isSub = Boolean(item.items);
        const isOpen = isSub && expanded.has(item.id);
        const hasHelp = Boolean(MENU_HELP[item.id]);
        return (
          <div key={item.id} className={depth > 0 ? "menu__sub" : undefined}>
            <div
              className="menu__row"
              onMouseEnter={(e) => hasHelp && onHoverInfo(item.id, e.currentTarget)}
              onMouseLeave={onLeaveInfo}
            >
              <button
                type="button"
                role="menuitem"
                className={`menu__item${item.id === current ? " is-on" : ""}${isSub ? " menu__item--parent" : ""}`}
                disabled={item.soon}
                aria-disabled={item.soon || undefined}
                aria-haspopup={isSub ? "menu" : undefined}
                aria-expanded={isSub ? isOpen : undefined}
                onClick={() => (isSub ? onToggle(item.id) : onPick(item))}
                onKeyDown={(e) => {
                  if (!isSub) return;
                  if (e.key === "ArrowRight" && !isOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    onToggle(item.id, true);
                  } else if (e.key === "ArrowLeft" && isOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    onToggle(item.id, false);
                  }
                }}
              >
                <span className="menu__label">
                  {item.label}
                  {item.hint && <small>{item.hint}</small>}
                </span>
                {item.shortcut && <kbd className="menu__key">{item.shortcut}</kbd>}
                {item.soon && <span className="menu__soon">Soon</span>}
                {isSub && (
                  <span className="menu__arrow" aria-hidden="true">
                    {isOpen ? "▾" : "▸"}
                  </span>
                )}
              </button>
              {hasHelp && (
                <span className="info-dot" aria-hidden="true">
                  <InfoIcon />
                </span>
              )}
            </div>
            {isOpen && item.items && (
              <div role="menu" aria-label={item.label} className="menu__subitems">
                <Items
                  items={item.items}
                  depth={depth + 1}
                  current={current}
                  expanded={expanded}
                  onToggle={onToggle}
                  onPick={onPick}
                  onHoverInfo={onHoverInfo}
                  onLeaveInfo={onLeaveInfo}
                />
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

/**
 * The old program's menu bar, modern look: click a menu (or Alt + its letter), hover to switch
 * while one is open, arrows to move, Enter to open an item, Esc to close. Hovering the "i" icon
 * on any item shows a plain-English explanation.
 */
export function MenuBar({ current, onPick, level = "admin" }: Props) {
  const MENUS = useMemo(() => menusFor(level), [level]);
  const [open, setOpen] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [tip, setTip] = useState<TipPos | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const panel = useRef<HTMLDivElement>(null);
  const currentMenu = MENUS.find((m) => itemsOf(m).some((x) => x.item.id === current))?.id ?? null;
  const toggle = (id: string, to?: boolean) =>
    setExpanded((e) => {
      const n = new Set(e);
      if (to ?? !n.has(id)) n.add(id);
      else n.delete(id);
      return n;
    });

  const showTip = (id: string, el: HTMLElement, below = false) => {
    const help = MENU_HELP[id];
    if (help) setTip(positionTip(el, help, below));
  };
  const clearTip = () => setTip(null);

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
    setExpanded(new Set());
    setTip(null);
    if (focus) requestAnimationFrame(() => focusItem("first"));
  };

  const close = (refocus: boolean) => {
    if (refocus && open) buttons.current[open]?.focus();
    setOpen(null);
    setTip(null);
  };

  // Alt + letter opens a menu; a click outside closes it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const menu = MENUS.find((m) => e.code === `Key${m.key.toUpperCase()}`);
      if (!menu) return;
      e.preventDefault();
      setOpen(menu.id);
      setTip(null);
      requestAnimationFrame(() => focusItem("first"));
    };
    const onDown = (e: MouseEvent) => {
      if (bar.current && !bar.current.contains(e.target as Node)) {
        setOpen(null);
        setTip(null);
      }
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
      setTip(null);
    }
  };

  return (
    <div className="menubar" role="menubar" aria-label="Main menu" ref={bar}>
      {MENUS.map((menu) => {
        const isOpen = open === menu.id;
        const menuHelp = MENU_HELP[menu.id];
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
              title={menuHelp ? `${menuHelp.title} — ${menuHelp.text}` : undefined}
              className={`menubar__item${isOpen ? " is-open" : ""}${currentMenu === menu.id ? " is-on" : ""}`}
              onClick={() => (isOpen ? close(false) : openMenu(menu.id, null))}
              onMouseEnter={(e) => {
                if (open && open !== menu.id) openMenu(menu.id, null);
                else if (!open) showTip(menu.id, e.currentTarget, true);
              }}
              onMouseLeave={() => !open && clearTip()}
            >
              <AccessLabel label={menu.label} accessKey={menu.key} />
            </button>
            {isOpen && (
              <div className="menu" role="menu" aria-label={menu.label} ref={panel} onMouseLeave={clearTip}>
                {menuHelp && (
                  <p className="menu__about">
                    <strong>{menuHelp.title}:</strong> {menuHelp.text}
                  </p>
                )}
                {menu.groups.map((group, g) => (
                  <div key={g} className="menu__group" role="group">
                    <Items
                      items={group}
                      depth={0}
                      current={current}
                      expanded={expanded}
                      onToggle={toggle}
                      onPick={(item) => {
                        setOpen(null);
                        setTip(null);
                        onPick(item);
                      }}
                      onHoverInfo={showTip}
                      onLeaveInfo={clearTip}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {tip && <InfoCard tip={tip} />}
    </div>
  );
}
