import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Product } from "../lib/api";
import type { AppError } from "../lib/errors";
import { peso, qty, stockText } from "../lib/format";
import { ErrorBanner } from "../components/ErrorBanner";
import { Icon } from "../components/Icon";
import { tabletApi } from "./api";

/** How an item's stock reads at a glance: out, low, not counted yet (NaN) or fine. */
export type StockState = "out" | "low" | "nan" | "ok";

export function stockState(p: Product): StockState {
  if (!p.stockCounted) return "nan";
  if (p.stock <= 0) return "out";
  if (p.lowStock) return "low";
  return "ok";
}

const STATE_WORDS: Record<StockState, string> = { out: "Out of stock", low: "Low stock", nan: "Not counted (NaN)", ok: "" };

/** Stock on Hand with its warning: red when out or low, amber when not counted yet. */
export function StockBadge({ p }: { p: Product }) {
  const s = stockState(p);
  return (
    <span className={`tstock tstock--${s}`} title={STATE_WORDS[s] || "Stock on Hand"}>
      <span className="tstock__num">
        {stockText(p)} <small>{p.unit}</small>
      </span>
      {s !== "ok" && <span className="tstock__warn">{s === "low" && p.reorderSet ? `Low · warn at ${qty(p.reorderLevel)}` : STATE_WORDS[s]}</span>}
    </span>
  );
}

/** The facts staff asked to see on every item: UM, Stock on Hand, Unit Price and Retail. */
export function ItemFacts({ p }: { p: Product }) {
  return (
    <dl className="tfacts">
      <div>
        <dt>UM</dt>
        <dd>{p.unit}</dd>
      </div>
      <div>
        <dt>Unit Price</dt>
        <dd>{peso(p.costCents)}</dd>
      </div>
      <div>
        <dt>Retail Price</dt>
        <dd className="tfacts__retail">{peso(p.priceCents)}</dd>
      </div>
      {p.levels.creditCents > 0 && (
        <div>
          <dt>Credit Price</dt>
          <dd>{peso(p.levels.creditCents)}</dd>
        </div>
      )}
    </dl>
  );
}

/** Search box and the item list, 50 at a time, more as you scroll (RULES §10). */
/** `count` = only the items not counted yet (NaN), for To do. */
export function useItems(search: string, source: "all" | "count" = "all") {
  const [items, setItems] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<AppError | null>(null);
  const [more, setMore] = useState(false);
  const req = useRef(0);

  const load = useCallback(async (text: string, from: number) => {
    const id = ++req.current;
    if (from > 0) setMore(true);
    try {
      const page = source === "count" ? await tabletApi.toCount(text.trim(), from) : await tabletApi.products(text.trim(), from);
      if (id !== req.current) return;
      setItems((old) => (from === 0 ? page.items : [...(old ?? []), ...page.items]));
      setTotal(page.total);
      setError(null);
    } catch (e) {
      if (id === req.current) setError(e as AppError);
    } finally {
      if (id === req.current) setMore(false);
    }
  }, [source]);

  useEffect(() => {
    const t = setTimeout(() => void load(search, 0), 200);
    return () => clearTimeout(t);
  }, [search, load]);

  /** Put one item back as the PC now has it (after a count or a sale). */
  const replace = useCallback((p: Product) => setItems((old) => old?.map((x) => (x.id === p.id ? p : x)) ?? old), []);

  return {
    items,
    total,
    error,
    more,
    reload: () => void load(search, 0),
    next: () => {
      if (!more && items && items.length < total) void load(search, items.length);
    },
    replace,
  };
}

/** Loads the next page when the end of the list comes into view; a button for browsers without it. */
export function MoreOnScroll({ shown, total, busy, onMore }: { shown: number; total: number; busy: boolean; onMore: () => void }) {
  const end = useRef<HTMLDivElement | null>(null);
  const left = shown < total;
  useEffect(() => {
    const el = end.current;
    if (!el || !left || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && onMore(), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [left, onMore]);
  if (!left) return shown > 0 ? <p className="tmuted tcenter">All {total.toLocaleString("en-PH")} shown</p> : null;
  return (
    <div ref={end} className="tcenter">
      <button type="button" className="tbtn tbtn--ghost" disabled={busy} onClick={onMore}>
        {busy ? "Loading…" : `Show more (${(total - shown).toLocaleString("en-PH")} left)`}
      </button>
    </div>
  );
}

/** A search box with a clear button, big enough for thumbs. */
export function SearchBox({ value, onChange, label, placeholder = "Search item code or description" }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  return (
    <div className="tsearch">
      <input type="search" inputMode="search" enterKeyHint="search" placeholder={placeholder} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" className="tsearch__clear" aria-label="Clear search" onClick={() => onChange("")}>
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );
}

export function ListState({ items, error, onRetry, empty }: { items: Product[] | null; error: AppError | null; onRetry: () => void; empty: ReactNode }) {
  if (error) return <ErrorBanner error={error} onRetry={onRetry} />;
  if (items === null) return <p className="tmuted tcenter">Loading items…</p>;
  if (items.length === 0) return <p className="tmuted tcenter">{empty}</p>;
  return null;
}

/** "Are you sure?" before something that throws work away (Clear). No keeps everything as it was. */
export function ConfirmClear({ what, onYes, onNo }: { what: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="Clear" onClick={onNo}>
      <div className="tpanel tdialog" onClick={(e) => e.stopPropagation()}>
        <h2>Are you sure?</h2>
        <p>{what}</p>
        <div className="tactions">
          <button type="button" className="tbtn tbtn--ghost" autoFocus onClick={onNo}>
            No, keep it
          </button>
          <button type="button" className="tbtn tbtn--primary tbtn--wide tbtn--danger-fill" onClick={onYes}>
            Yes, clear
          </button>
        </div>
      </div>
    </div>
  );
}
