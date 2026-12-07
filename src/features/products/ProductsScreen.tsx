import { useCallback, useEffect, useState } from "react";
import { productsApi, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED_HINT, stockText, peso } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Icon } from "../../components/Icon";
import { CategoryIcon } from "../../components/CategoryIcon";
import { Pager } from "../../components/Pager";
import { ProductForm } from "./ProductForm";
import { StockDialog } from "./StockDialog";
import { PriceHistoryDialog } from "./PriceHistoryDialog";

const PAGE = 50;

/** Credit / Price A / Price B / cost: a dash when not set. */
const optionalPeso = (cents: number) => (cents > 0 ? peso(cents) : "—");

/** Product list: search, add/edit (incl. the counted stock), add stock that arrived, hide/show. A new store starts empty: the owner adds their own products. */
/** `startNew`: open with the new product form (Utility → New Item). */
export function ProductsScreen({ startNew = false }: { startNew?: boolean } = {}) {
  const [query, setQuery] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [items, setItems] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<AppError | null>(null);
  const [units, setUnits] = useState<string[]>(["pc"]);
  const [editing, setEditing] = useState<Product | "new" | null>(startNew ? "new" : null);
  const [pricing, setPricing] = useState<Product | null>(null);
  const [stocking, setStocking] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await productsApi.list({ query, includeInactive: showHidden, offset, limit: PAGE });
      setItems(page.items);
      setTotal(page.total);
      setError(null);
    } catch (e) {
      setError(e as AppError);
    }
  }, [query, showHidden, offset]);

  // A new search or filter starts again at page 1.
  useEffect(() => setOffset(0), [query, showHidden]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [load]);

  useEffect(() => {
    productsApi.units().then((u) => setUnits(u.map(([name]) => name))).catch(() => {});
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const emptyCatalog = items?.length === 0 && total === 0 && !query && !showHidden;

  return (
    <section className="page page--wide" aria-labelledby="products-title">
      <header className="page__head">
        <div>
          <h1 id="products-title">Product Entry</h1>
          <p className="muted">{total > 0 ? `${total.toLocaleString("en-PH")} ${total === 1 ? "item" : "items"}${query ? " found" : ""}` : "Stock Maintenance"}</p>
        </div>
        <button className="btn btn--primary" onClick={() => setEditing("new")}>
          New Item
        </button>
      </header>

      <div className="row">
        <label htmlFor="p-search" className="sr-only">
          Search Stock Description
        </label>
        <input
          id="p-search"
          className="input"
          placeholder="Search Stock Description, code, category or Stante…"
          value={query}
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="check">
          <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
          <span>Show hidden</span>
        </label>
      </div>

      {error && <ErrorBanner error={error} onRetry={items === null ? load : undefined} />}
      {items === null && !error && <p className="muted" role="status">Loading…</p>}

      {emptyCatalog && (
        <div className="empty">
          <span className="empty__icon">
            <Icon name="box" />
          </span>
          <p>No products yet.</p>
          <p className="muted">Add the items you sell, with their price and the stock you have now.</p>
          <button className="btn btn--primary" onClick={() => setEditing("new")}>
            Add your first product
          </button>
        </div>
      )}
      {items?.length === 0 && !emptyCatalog && <p className="muted">No product matches.</p>}

      {items && items.length > 0 && (
        <div className="table-wrap">
          <table className="table table--dense">
            <thead>
              <tr>
                <th>Code</th>
                <th>Description</th>
                <th>Um</th>
                <th className="num">Stock on Hand</th>
                <th className="num">Unit Price</th>
                <th className="num">Cash Price</th>
                <th className="num">Credit</th>
                <th className="num">Price A</th>
                <th className="num">Price B</th>
                <th>Stante</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id} className={p.active ? "" : "is-hidden"}>
                  <td className="mono">{p.sku}</td>
                  <td className="desc">
                    {p.name}
                    <small className="block muted">
                      <span className="cat-cell">
                        <CategoryIcon category={p.category} />
                        {p.category}
                      </span>
                      {p.lumber && ` · ${p.lumber.thicknessIn}"×${p.lumber.widthIn}"×${p.lumber.lengthFt}' @ ${peso(p.lumber.rateCents)}/bd ft`}
                      {!p.active && " · hidden"}
                    </small>
                  </td>
                  <td>{p.unit}</td>
                  <td className={`num${p.lowStock && p.active ? " is-low" : ""}${p.stockCounted ? "" : " is-nan"}`} title={p.stockCounted ? undefined : NOT_COUNTED_HINT}>
                    {stockText(p)}
                    {p.lowStock && p.active && <small className="block">Reorder</small>}
                    {!p.stockCounted && <small className="block">Not counted yet</small>}
                  </td>
                  <td className="num muted">{optionalPeso(p.costCents)}</td>
                  <td className="num strong">{peso(p.priceCents)}</td>
                  <td className="num">{optionalPeso(p.levels.creditCents)}</td>
                  <td className="num">{optionalPeso(p.levels.priceACents)}</td>
                  <td className="num">{optionalPeso(p.levels.priceBCents)}</td>
                  <td className="nowrap">{p.location || <span className="muted">—</span>}</td>
                  <td className="actions">
                    <button className="btn btn--ghost" onClick={() => setStocking(p)} disabled={!p.active} aria-label={`Add stock to ${p.name}`}>
                      Add stock
                    </button>
                    <button className="btn btn--ghost" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
                      Edit
                    </button>
                    <button className="btn btn--ghost" onClick={() => setPricing(p)} aria-label={`Price history of ${p.name}`}>
                      Price history
                    </button>
                    <button
                      className="btn btn--ghost"
                      disabled={busy}
                      aria-label={`${p.active ? "Hide" : "Show"} ${p.name}`}
                      onClick={() => void run(() => productsApi.setActive(p.id, !p.active))}
                    >
                      {p.active ? "Hide" : "Show"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager label="Product pages" offset={offset} limit={PAGE} total={total} onPage={setOffset} />

      {editing && (
        <ProductForm
          product={editing === "new" ? null : editing}
          units={units}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
      {pricing && <PriceHistoryDialog product={pricing} onClose={() => setPricing(null)} />}
      {stocking && (
        <StockDialog
          product={stocking}
          onClose={() => setStocking(null)}
          onSaved={() => {
            setStocking(null);
            void load();
          }}
        />
      )}
    </section>
  );
}
