import { useEffect, useState } from "react";
import type { Product, StockLedger } from "../lib/api";
import type { AppError } from "../lib/errors";
import { qty, stockText } from "../lib/format";
import { ErrorBanner } from "../components/ErrorBanner";
import { tabletApi } from "./api";
import { ItemFacts, ListState, MoreOnScroll, SearchBox, StockBadge, useItems } from "./items";

/**
 * Stock (owner, 2026-12-18): every level sees Stock on Hand, and a cashier can type a new count right here to keep
 * up with the shop. Tap an item: its facts, the count box, and its Stock Movement of the last 90 days. A count is
 * saved like Product Entry → Edit → Stock on Hand (a stock line and an Activity Log line with old → new).
 */
export function StockTab() {
  const [search, setSearch] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const list = useItems(search);
  const [low, setLow] = useState<Product[] | null>(null);
  const [lowError, setLowError] = useState<AppError | null>(null);
  const [open, setOpen] = useState<Product | null>(null);

  const loadLow = () => {
    setLowError(null);
    tabletApi
      .low()
      .then((l) => setLow(l.items))
      .catch((e: AppError) => setLowError(e));
  };
  useEffect(() => {
    if (lowOnly) loadLow();
  }, [lowOnly]);

  const shown = lowOnly ? low : list.items;
  const changed = (p: Product) => {
    list.replace(p);
    setLow((old) => old?.map((x) => (x.id === p.id ? p : x)) ?? old);
    setOpen(p);
  };

  return (
    <div className="tstockpage">
      <div className="tstockpage__bar">
        <SearchBox value={search} onChange={(v) => (setSearch(v), setLowOnly(false))} label="Search stock" />
        <div className="tseg tseg--small" role="radiogroup" aria-label="Show">
          <button type="button" role="radio" aria-checked={!lowOnly} className={!lowOnly ? "is-on" : ""} onClick={() => setLowOnly(false)}>
            All items
          </button>
          <button type="button" role="radio" aria-checked={lowOnly} className={lowOnly ? "is-on" : ""} onClick={() => setLowOnly(true)}>
            Low on stock
          </button>
        </div>
      </div>
      {lowOnly ? (
        <ListState items={low} error={lowError} onRetry={loadLow} empty="Nothing is low on stock." />
      ) : (
        <ListState items={list.items} error={list.error} onRetry={list.reload} empty="No item matches. Try fewer letters or the item code." />
      )}
      <ul className="tlist tlist--grid">
        {shown?.map((p) => (
          <li key={p.id}>
            <button type="button" className="titem titem--stock" onClick={() => setOpen(p)} aria-label={`Stock of ${p.name}`}>
              <span className="titem__main">
                <strong className="titem__name">{p.name}</strong>
                <span className="titem__code">
                  {p.sku}
                  {p.location ? ` · Stante ${p.location}` : ""}
                </span>
                <ItemFacts p={p} />
              </span>
              <span className="titem__side">
                <StockBadge p={p} />
                <span className="titem__add" aria-hidden="true">
                  Count ›
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!lowOnly && list.items && <MoreOnScroll shown={list.items.length} total={list.total} busy={list.more} onMore={list.next} />}
      {open && <CountSheet item={open} onSaved={changed} onClose={() => setOpen(null)} />}
    </div>
  );
}

function CountSheet({ item, onSaved, onClose }: { item: Product; onSaved: (p: Product) => void; onClose: () => void }) {
  const [text, setText] = useState(item.stockCounted ? qty(item.stock) : "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [moves, setMoves] = useState<StockLedger | null>(null);
  const [movesError, setMovesError] = useState<AppError | null>(null);

  const loadMoves = () => {
    setMovesError(null);
    tabletApi
      .moves(item.id)
      .then(setMoves)
      .catch((e: AppError) => setMovesError(e));
  };
  useEffect(loadMoves, [item.id, item.stock]);

  const n = Number(text.replace(/,/g, ""));
  const bad = text.trim() === "" || !Number.isFinite(n) || n < 0;
  const same = item.stockCounted && n === item.stock;
  const step = (d: number) => setText(qty(Math.max(0, (Number.isFinite(n) ? n : 0) + d)));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await tabletApi.count(item.id, n, note.trim());
      setSaved(`Saved: Stock on Hand ${stockText(item)} → ${stockText(p)} ${p.unit}`);
      setNote("");
      onSaved(p);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const rows = moves?.rows.filter((r) => !r.opening).slice(-15).reverse() ?? [];

  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label={`Count ${item.name}`}>
      <div className="tpanel tsheet">
        <div className="tpanel__head">
          <div>
            <h2>{item.name}</h2>
            <span className="titem__code">
              {item.sku}
              {item.location ? ` · Stante ${item.location}` : ""}
            </span>
          </div>
          <button type="button" className="tbtn tbtn--ghost" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>
        <div className="tsheet__now">
          <StockBadge p={item} />
          <ItemFacts p={item} />
        </div>

        <label className="tfield">
          <span>New Stock on Hand (what is on the shelf now)</span>
          <span className="tcount">
            <button type="button" className="tbtn tbtn--round" aria-label="One less" onClick={() => step(-1)}>
              −
            </button>
            <input inputMode="decimal" value={text} onFocus={(e) => e.target.select()} onChange={(e) => (setText(e.target.value), setSaved(null))} placeholder="Type the count" aria-invalid={text !== "" && bad} />
            <span className="tcount__unit">{item.unit}</span>
            <button type="button" className="tbtn tbtn--round" aria-label="One more" onClick={() => step(1)}>
              +
            </button>
          </span>
        </label>
        <label className="tfield">
          <span>Note (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Counted the back shelf" />
        </label>
        {error && <ErrorBanner error={error} />}
        {saved && (
          <p className="tdone" role="status">
            ✓ {saved}
          </p>
        )}
        <div className="tactions">
          <button type="button" className="tbtn tbtn--primary tbtn--wide" disabled={bad || same || busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Save count"}
          </button>
        </div>

        <h3 className="tsheet__title">Stock Movement · last 90 days</h3>
        {movesError ? (
          <ErrorBanner error={movesError} onRetry={loadMoves} />
        ) : moves === null ? (
          <p className="tmuted">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="tmuted">No stock changes in the last 90 days.</p>
        ) : (
          <table className="tlines tlines--moves">
            <thead>
              <tr>
                <th>Date</th>
                <th>What</th>
                <th className="num">In</th>
                <th className="num">Out</th>
                <th className="num">Bal.</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.atMs}-${i}`}>
                  <td>{new Date(r.atMs).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}</td>
                  <td>
                    {r.kind || r.reference}
                    <small>{[r.reference !== r.kind ? r.reference : "", r.party, r.encoder].filter(Boolean).join(" · ")}</small>
                  </td>
                  <td className="num">{r.qtyIn ? qty(r.qtyIn) : ""}</td>
                  <td className="num">{r.qtyOut ? qty(r.qtyOut) : ""}</td>
                  <td className="num">{qty(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
