import { useEffect, useState } from "react";
import { productsApi, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { stockText } from "../../lib/format";

export type PickedItem = { id: number; sku: string; name: string; unit: string };

/**
 * Code, Description and Um of the item being edited, and Change item: find another one by name or code (their "Change
 * Desc"). Code and Um always come with the item, so they can't say one item and move the stock of another.
 */
export function ItemPicker({ item, open, onOpen, onPick }: { item: PickedItem; open: boolean; onOpen: (open: boolean) => void; onPick: (item: PickedItem) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Product[] | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  useEffect(() => {
    if (!open) return;
    let stale = false;
    const timer = window.setTimeout(() => {
      productsApi
        .list({ query, offset: 0, limit: 20 })
        .then((p) => {
          if (stale) return;
          setFound(p.items);
          setError(null);
        })
        .catch((e) => !stale && setError(e as AppError));
    }, 150);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const pick = (p: Product) => onPick({ id: p.id, sku: p.sku, name: p.name, unit: p.unit });

  return (
    <div className="lineedit__all itempick">
      <dl className="itempick__now">
        <div>
          <dt>Code</dt>
          <dd>{item.sku}</dd>
        </div>
        <div className="itempick__name">
          <dt>Description</dt>
          <dd>{item.name}</dd>
        </div>
        <div>
          <dt>Um</dt>
          <dd>{item.unit}</dd>
        </div>
        <button type="button" className="btn" aria-expanded={open} onClick={() => onOpen(!open)}>
          {open ? "Keep this item" : "Change item"}
        </button>
      </dl>
      {open && (
        <>
          <input
            className="input"
            type="search"
            aria-label="Find the right item"
            placeholder="Type the right item's name or code…"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault(); // not Update: Enter takes the only match
              if (found?.length === 1) pick(found[0]!);
            }}
          />
          <ul className="itempick__list" aria-label="Items found">
            {error && (
              <li className="field__error" role="alert">
                {error.message}
              </li>
            )}
            {!error && found === null && <li className="muted">Loading…</li>}
            {!error && found?.length === 0 && <li className="muted">No item matches "{query}".</li>}
            {!error &&
              found?.map((p) => (
                <li key={p.id}>
                  <button type="button" className="itempick__item" onClick={() => pick(p)}>
                    <span className="strong">{p.name}</span>
                    <span className="muted">
                      {p.sku} · {p.unit} · Stock {stockText(p)}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}
    </div>
  );
}
