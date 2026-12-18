import { useCallback, useEffect, useState } from "react";
import { categoriesApi, productsApi, type CategoryCount, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED_HINT, stockText, peso } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { useUser } from "../auth/AuthGate";
import { ProductForm } from "./ProductForm";
import { StockDialog } from "./StockDialog";
import { PriceHistoryDialog } from "./PriceHistoryDialog";

const PAGE = 50;

/** A price in the grid: their 2 decimals without the peso sign; blank when not set. */
const cell = (cents: number) => (cents > 0 ? peso(cents).replace("₱", "") : "");

const money = (cents: number) => (cents > 0 ? peso(cents) : "");
const COLUMNS = 8;
/** "Warn when stock is at or below": NaN = not set yet (imported items), 0 = never warns. */
const warnText = (p: Product) => (p.reorderSet ? String(Number(p.reorderLevel.toFixed(3))) : "NaN");
const NOT_SET_HINT = "Warn level not set yet: Edit and type when to warn (0 = never).";

/** One line of the picked item; "Not set" instead of an empty space. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={value ? undefined : "muted"}>{value || "Not set"}</dd>
    </div>
  );
}

type Props = {
  /** Open with the new item form (Utility → New Item). */
  startNew?: boolean;
  onExit?: () => void;
};

/**
 * Setup → Product Entry (their Stock Maintenance), made simple: find the item on the left, click it, and everything
 * about it is on the right with what can be done to it: Edit, Add stock, Price history, Delete. Add New is at the top.
 * Add New and Edit open the item window (it also has the lumber price, VAT, stock count and reorder boxes), where Save
 * and Cancel are. Credit, Price A and Price B are in the panel, not the list: most items have none.
 */
export function ProductsScreen({ startNew = false, onExit }: Props = {}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [categories, setCategories] = useState<CategoryCount[]>([]);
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
  /** "Delete forever" (the admin, a hidden item): the question, why it was refused, and the note after it. */
  const [erasing, setErasing] = useState(false);
  const [eraseError, setEraseError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const level = useUser()?.level;
  const mayErase = level === undefined || level === "admin";
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await productsApi.list({ query, category: category || null, includeInactive: showHidden, offset, limit: PAGE });
      setItems(page.items);
      setTotal(page.total);
      setError(null);
      // Keep the boxes in step with the saved item.
      setPicked((p) => (p ? (page.items.find((i) => i.id === p.id) ?? p) : p));
    } catch (e) {
      setError(e as AppError);
    }
  }, [query, category, showHidden, offset]);

  // A new search or filter starts again at page 1.
  useEffect(() => setOffset(0), [query, category, showHidden]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [load]);

  useEffect(() => {
    productsApi
      .units()
      .then((u) => setUnits(u.map(([name]) => name)))
      .catch(() => {});
    // Only for the Category filter: without it the list still works.
    categoriesApi
      .inUse()
      .then(setCategories)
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

  const eraseForever = async () => {
    if (!picked) return;
    setBusy(true);
    setEraseError(null);
    try {
      const gone = await productsApi.deleteForever(picked.id);
      setErasing(false);
      setPicked(null);
      setDone(`${gone.name} was deleted forever.`);
      await load();
    } catch (e) {
      setEraseError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const emptyCatalog = items?.length === 0 && total === 0 && !query && !category && !showHidden;
  const p = picked;

  return (
    <section className="page page--wide" aria-labelledby="products-title">
      <header className="page__head">
        <h1 id="products-title">Product Entry</h1>
        {done && !picked && (
          <p className="page__done" role="status">
            {done}
          </p>
        )}
        <div className="row">
          <button type="button" className="btn btn--primary" onClick={() => setEditing("new")} disabled={busy}>
            Add New
          </button>
          {onExit && (
            <button type="button" className="btn btn--ghost" onClick={onExit}>
              Exit
            </button>
          )}
        </div>
      </header>

      <div className="work">
        <div className="work__body work__body--side">
          <div className="work__pane">
            <div className="work__find">
              <label htmlFor="p-search" className="label">
                Find
              </label>
              <input
                id="p-search"
                className="input"
                type="search"
                placeholder="Description, Stock Code or Stante"
                value={query}
                autoFocus
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && items?.[0] && setPicked(items[0])}
              />
              <select className="input" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.count.toLocaleString("en-PH")})
                  </option>
                ))}
              </select>
              <label className="check">
                <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
                <span>Show hidden</span>
              </label>
            </div>

            {error && <ErrorBanner error={error} onRetry={items === null ? load : undefined} />}

            <div className="work__list work__list--full">
              <table className="table table--click" aria-label="Items">
                <thead>
                  <tr>
                    <th>Stock Code</th>
                    <th>Description</th>
                    <th>UM</th>
                    <th className="num">Unit Price</th>
                    <th className="num">Cash Price</th>
                    <th>Stante</th>
                    <th className="num">Stock on Hand</th>
                    <th className="num" title="Warn when stock is at or below">Warn at</th>
                  </tr>
                </thead>
                <tbody>
                  {items === null && !error && (
                    <tr>
                      <td colSpan={COLUMNS} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {emptyCatalog && (
                    <tr>
                      <td colSpan={COLUMNS} className="muted">
                        No products yet: press Add New to add the items you sell, with their price and the stock you have now.
                      </td>
                    </tr>
                  )}
                  {items?.length === 0 && !emptyCatalog && (
                    <tr>
                      <td colSpan={COLUMNS} className="muted">
                        No product matches.
                      </td>
                    </tr>
                  )}
                  {items?.map((i) => (
                    <tr
                      key={i.id}
                      className={[picked?.id === i.id ? "is-pick" : "", i.active ? "" : "is-hidden"].join(" ").trim() || undefined}
                      aria-selected={picked?.id === i.id}
                      tabIndex={0}
                      onClick={() => setPicked(i)}
                      onDoubleClick={() => setEditing(i)}
                      onKeyDown={(e) => e.key === "Enter" && setPicked(i)}
                    >
                      <td className="nowrap">{i.sku}</td>
                      <td className="strong">
                        {i.name}
                        {!i.active && " (hidden)"}
                      </td>
                      <td>{i.unit}</td>
                      <td className="num">{cell(i.costCents)}</td>
                      <td className="num strong">{cell(i.priceCents)}</td>
                      <td className="nowrap">{i.location}</td>
                      <td
                        className={`num${i.lowStock && i.active ? " is-low" : ""}${i.stockCounted ? "" : " is-nan"}`}
                        title={i.stockCounted ? (i.lowStock && i.active ? "Low on stock: reorder" : undefined) : NOT_COUNTED_HINT}
                      >
                        {stockText(i)}
                      </td>
                      <td className={`num${i.reorderSet ? "" : " is-nan"}`} title={i.reorderSet ? undefined : NOT_SET_HINT}>
                        {warnText(i)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {total > PAGE ? (
              <Pager label="Product pages" offset={offset} limit={PAGE} total={total} onPage={setOffset} />
            ) : (
              total > 0 && (
                <p className="muted work__count" role="status">
                  {total} {total === 1 ? "item" : "items"}
                </p>
              )
            )}
          </div>

          <aside className="work__pane" aria-label="Picked item">
            {!p ? (
              <p className="muted">Click an item in the list to see its prices and stock, and to change it.</p>
            ) : (
              <>
                <div>
                  <h2 className="item__name">{p.name}</h2>
                  <p className="muted item__sub">
                    {p.sku} · {p.category}
                    {!p.active && " · hidden"}
                  </p>
                </div>
                <dl className="item__big">
                  <div>
                    <dt>Cash Price</dt>
                    <dd>{p.priceCents > 0 ? peso(p.priceCents) : "Not set"}</dd>
                  </div>
                  <div>
                    <dt>Stock on Hand</dt>
                    <dd className={p.stockCounted ? (p.lowStock && p.active ? "is-low" : undefined) : "is-nan"}>
                      {stockText(p)} {p.stockCounted && p.unit}
                    </dd>
                  </div>
                  <div>
                    <dt>Warn at</dt>
                    <dd className={p.reorderSet ? undefined : "is-nan"}>
                      {warnText(p)} {p.reorderSet && p.unit}
                    </dd>
                  </div>
                </dl>
                {!p.stockCounted && <p className="muted item__note">NaN = not counted yet. Count it in the shop, then Edit and type the number.</p>}
                {p.stockCounted && p.lowStock && p.active && <p className="muted item__note">Low on stock: reorder.</p>}
                {!p.reorderSet && <p className="muted item__note">Warn at NaN = not set yet. Edit and type when to warn (0 = never).</p>}
                <div className="item__actions">
                  <button type="button" className="btn btn--primary" onClick={() => setEditing(p)} disabled={busy}>
                    Edit
                  </button>
                  {p.active && (
                    <button type="button" className="btn" onClick={() => setStocking(p)} disabled={busy}>
                      Add stock
                    </button>
                  )}
                  <button type="button" className="btn" onClick={() => setPricing(p)} disabled={busy}>
                    Price history
                  </button>
                  <button type="button" className={`btn${p.active ? " btn--danger-quiet" : ""}`} onClick={() => setAsking(true)} disabled={busy}>
                    {p.active ? "Delete" : "Bring back"}
                  </button>
                  {!p.active && mayErase && (
                    <button
                      type="button"
                      className="btn btn--danger-quiet"
                      onClick={() => {
                        setEraseError(null);
                        setErasing(true);
                      }}
                      disabled={busy}
                    >
                      Delete forever
                    </button>
                  )}
                </div>
                <dl className="item__facts">
                  <Fact label="Unit Price" value={money(p.costCents)} />
                  <Fact label="Credit" value={money(p.levels.creditCents)} />
                  <Fact label="Price A" value={money(p.levels.priceACents)} />
                  <Fact label="Price B" value={money(p.levels.priceBCents)} />
                  <Fact label="Um" value={p.unit} />
                  <Fact label="Stante Location" value={p.location} />
                </dl>
              </>
            )}
          </aside>
        </div>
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
      {erasing && p && (
        <Modal title="Delete forever" onClose={() => setErasing(false)} locked={busy}>
          {eraseError ? (
            <>
              <ErrorBanner error={eraseError} />
              <div className="dialog__actions">
                <span />
                <button className="btn" onClick={() => setErasing(false)} autoFocus>
                  OK
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                Delete <strong>{p.name}</strong> ({p.sku}) forever?
              </p>
              <p className="muted">It can't be brought back.</p>
              <div className="dialog__actions">
                <button className="btn" onClick={() => setErasing(false)} disabled={busy} autoFocus>
                  No
                </button>
                <button className="btn btn--danger" onClick={() => void eraseForever()} disabled={busy}>
                  {busy ? "Deleting…" : "Yes, delete forever"}
                </button>
              </div>
            </>
          )}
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
