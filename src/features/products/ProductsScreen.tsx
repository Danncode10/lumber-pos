import { useCallback, useEffect, useState } from "react";
import { productsApi, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED_HINT, stockText, peso } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { ProductForm } from "./ProductForm";
import { StockDialog } from "./StockDialog";
import { PriceHistoryDialog } from "./PriceHistoryDialog";

const PAGE = 50;

/** A price in the grid: their 2 decimals without the peso sign; blank when not set. */
const cell = (cents: number) => (cents > 0 ? peso(cents).replace("₱", "") : "");

type Props = {
  /** Open with the new item form (Utility → New Item). */
  startNew?: boolean;
  onExit?: () => void;
};

/**
 * Setup → Product Entry, in the old Stock Maintenance layout: the picked item's boxes on top (Category,
 * Description, Um, Unit Price, Cash Price, Credit, Price A, Price B, Stante Location, Stock Code), the black grid
 * below, and Add New, Cancel, Save, Edit, Update, Delete, Exit. Add New and Edit open the item form (it also has
 * the lumber price, VAT, stock count and reorder boxes); Save / Update are in it. Ours adds a Find box, Show
 * hidden, Stock on Hand at the end of the grid, Add stock and Price history.
 */
export function ProductsScreen({ startNew = false, onExit }: Props = {}) {
  const [query, setQuery] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [items, setItems] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<AppError | null>(null);
  const [units, setUnits] = useState<string[]>(["pc"]);
  const [picked, setPicked] = useState<Product | null>(null);
  const [editing, setEditing] = useState<Product | "new" | null>(startNew ? "new" : null);
  const [pricing, setPricing] = useState<Product | null>(null);
  const [stocking, setStocking] = useState<Product | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await productsApi.list({ query, includeInactive: showHidden, offset, limit: PAGE });
      setItems(page.items);
      setTotal(page.total);
      setError(null);
      // Keep the boxes in step with the saved item.
      setPicked((p) => (p ? (page.items.find((i) => i.id === p.id) ?? p) : p));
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
    productsApi
      .units()
      .then((u) => setUnits(u.map(([name]) => name)))
      .catch(() => {});
  }, []);

  /** Delete hides the item (old slips point at it); a hidden item can be brought back. */
  const toggleHidden = async () => {
    setAsking(false);
    if (!picked) return;
    setBusy(true);
    try {
      setPicked(await productsApi.setActive(picked.id, !picked.active));
      await load();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const emptyCatalog = items?.length === 0 && total === 0 && !query && !showHidden;
  const p = picked;

  return (
    <section className="page page--wide entry" aria-labelledby="products-title">
      <h1 id="products-title" className="entry__title">
        Product Entry <span className="muted">· Stock Maintenance</span>
      </h1>

      <div className="stockbox" aria-label="Picked item">
        <label htmlFor="sm-cat">Category</label>
        <label htmlFor="sm-desc">Description</label>
        <label htmlFor="sm-code">Stock Code</label>
        <label htmlFor="sm-um">Um</label>
        <label htmlFor="sm-cost">Unit Price</label>
        <label htmlFor="sm-cash" className="stockbox__cash">
          Cash Price
        </label>
        <label htmlFor="sm-credit">Credit</label>
        <label htmlFor="sm-a">Price A</label>
        <label htmlFor="sm-b">Price B</label>
        <label htmlFor="sm-stante">Stante Location</label>
        <input id="sm-cat" className="input" readOnly value={p?.category ?? ""} />
        <input id="sm-desc" className="input" readOnly value={p?.name ?? ""} />
        <input id="sm-code" className="input" readOnly value={p?.sku ?? ""} />
        <input id="sm-um" className="input" readOnly value={p?.unit ?? ""} />
        <input id="sm-cost" className="input num" readOnly value={p ? cell(p.costCents) : ""} />
        <input id="sm-cash" className="input num" readOnly value={p ? cell(p.priceCents) : ""} />
        <input id="sm-credit" className="input num" readOnly value={p ? cell(p.levels.creditCents) : ""} />
        <input id="sm-a" className="input num" readOnly value={p ? cell(p.levels.priceACents) : ""} />
        <input id="sm-b" className="input num" readOnly value={p ? cell(p.levels.priceBCents) : ""} />
        <input id="sm-stante" className="input" readOnly value={p?.location ?? ""} />
      </div>

      <div className="row entry__search">
        <label htmlFor="p-search" className="muted">
          Find
        </label>
        <input
          id="p-search"
          className="input"
          type="search"
          placeholder="Description, Stock Code, category or Stante…"
          value={query}
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="check">
          <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
          <span>Show hidden</span>
        </label>
        <span className="muted" role="status">
          {total > 0 ? `${total.toLocaleString("en-PH")} ${total === 1 ? "item" : "items"}${query ? " found" : ""}` : ""}
        </span>
      </div>

      {error && <ErrorBanner error={error} onRetry={items === null ? load : undefined} />}

      <div className="entry__grid entry__grid--tall">
        <table className="billgrid" aria-label="Items">
          <thead>
            <tr>
              <th>Stock Code</th>
              <th className="billgrid__desc">Description</th>
              <th>UM</th>
              <th className="num">Unit Price</th>
              <th className="num">Cash Price</th>
              <th className="num">Credit</th>
              <th className="num">Price A</th>
              <th className="num">Price B</th>
              <th>Stante</th>
              <th className="num billgrid__hd-stock">Stock on Hand</th>
            </tr>
          </thead>
          <tbody>
            {items === null && !error && (
              <tr>
                <td colSpan={10} className="billgrid__plain">
                  Loading…
                </td>
              </tr>
            )}
            {emptyCatalog && (
              <tr>
                <td colSpan={10} className="billgrid__plain">
                  No products yet: press Add New to add the items you sell, with their price and the stock you have now.
                </td>
              </tr>
            )}
            {items?.length === 0 && !emptyCatalog && (
              <tr>
                <td colSpan={10} className="billgrid__plain">
                  No product matches.
                </td>
              </tr>
            )}
            {items?.map((i) => (
              <tr
                key={i.id}
                className={[picked?.id === i.id ? "is-pick" : "", i.active ? "" : "is-hidden"].join(" ").trim() || undefined}
                aria-selected={picked?.id === i.id}
                onClick={() => setPicked(i)}
                onDoubleClick={() => setEditing(i)}
              >
                <td>{i.sku}</td>
                <td className="billgrid__desc">
                  {i.name}
                  {!i.active && " (hidden)"}
                </td>
                <td>{i.unit}</td>
                <td className="num">{cell(i.costCents)}</td>
                <td className="num">{cell(i.priceCents)}</td>
                <td className="num">{cell(i.levels.creditCents)}</td>
                <td className="num">{cell(i.levels.priceACents)}</td>
                <td className="num">{cell(i.levels.priceBCents)}</td>
                <td>{i.location}</td>
                <td
                  className={`num${i.lowStock && i.active ? " is-low" : ""}${i.stockCounted ? "" : " is-nan"}`}
                  title={i.stockCounted ? (i.lowStock && i.active ? "Low on stock: reorder" : undefined) : NOT_COUNTED_HINT}
                >
                  {stockText(i)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager label="Product pages" offset={offset} limit={PAGE} total={total} onPage={setOffset} />

      <div className="entry__buttons">
        <button type="button" className="btn" onClick={() => setEditing("new")} disabled={busy}>
          Add New
        </button>
        <button type="button" className="btn" disabled title="In the item window">
          Cancel
        </button>
        <button type="button" className="btn" disabled title="In the item window">
          Save
        </button>
        <button type="button" className="btn" onClick={() => p && setEditing(p)} disabled={!p || busy}>
          Edit
        </button>
        <button type="button" className="btn" disabled title="In the item window">
          Update
        </button>
        <button type="button" className="btn btn--danger" onClick={() => setAsking(true)} disabled={!p || busy}>
          {p && !p.active ? "Bring back" : "Delete"}
        </button>
        <button type="button" className="btn" onClick={onExit} disabled={!onExit}>
          Exit
        </button>
        <span className="entry__extra">
          <button type="button" className="btn" onClick={() => p && setStocking(p)} disabled={!p || !p.active}>
            Add stock
          </button>
          <button type="button" className="btn" onClick={() => p && setPricing(p)} disabled={!p}>
            Price history
          </button>
        </span>
      </div>

      {asking && p && (
        <Modal title={p.active ? "Delete item" : "Bring back item"} onClose={() => setAsking(false)}>
          <p>
            {p.active ? "Are you sure you want to Delete" : "Bring back"} <strong>{p.name}</strong>?
          </p>
          {p.active && <p className="muted">It is hidden from the lists and can't be sold; old invoices still show it. Show hidden → Bring back undoes it.</p>}
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(false)} autoFocus>
              No
            </button>
            <button className={`btn ${p.active ? "btn--danger" : "btn--primary"}`} onClick={() => void toggleHidden()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {editing && (
        <ProductForm
          product={editing === "new" ? null : editing}
          units={units}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            if (saved) setPicked(saved);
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
