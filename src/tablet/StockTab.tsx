import { useCallback, useEffect, useState } from "react";
import type { Product, StockLedger } from "../lib/api";
import type { AppError } from "../lib/errors";
import { qty, stockText } from "../lib/format";
import { ErrorBanner } from "../components/ErrorBanner";
import { Icon } from "../components/Icon";
import { tabletApi } from "./api";
import { ItemForm } from "./ItemForm";
import { ItemFacts, ListState, MoreOnScroll, SearchBox, StockBadge, useItems } from "./items";

/**
 * Stock (owner, 2026-12-18): every level sees Stock on Hand, and a cashier can type a new count right here to keep
 * up with the shop. Tap an item: its facts, the count box, and its Stock Movement of the last 90 days. A count is
 * saved like Product Entry → Edit → Stock on Hand (a stock line and an Activity Log line with old → new).
 */
type Show = "all" | "low" | "count";

/**
 * `todo` = the To do tab (owner, 2026-12-18): what to count (NaN, not counted yet) and what is low on stock, each
 * with how many, so staff see the work at a glance. Otherwise the Stock tab: All items / Low on stock / To count.
 */
export function StockTab({ todo = false, canEditItems = false }: { todo?: boolean; canEditItems?: boolean }) {
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>(todo ? "count" : "all");
  const list = useItems(search, show === "count" ? "count" : "all");
  const [low, setLow] = useState<Product[] | null>(null);
  const [lowTotal, setLowTotal] = useState<number | null>(null);
  const [notCounted, setNotCounted] = useState<number | null>(null);
  const [lowError, setLowError] = useState<AppError | null>(null);
  const [open, setOpen] = useState<Product | null>(null);
  /** The item form: `null` = + New item, a product = Edit item. */
  const [editing, setEditing] = useState<Product | null | undefined>(undefined);

  const loadLow = useCallback(() => {
    setLowError(null);
    tabletApi
      .low()
      .then((l) => (setLow(l.items), setLowTotal(l.total), setNotCounted(l.notCounted)))
      .catch((e: AppError) => setLowError(e));
  }, []);
  useEffect(() => {
    if (todo || show === "low") loadLow();
  }, [todo, show, loadLow]);

  const lowOnly = show === "low";
  const shown = lowOnly ? low : list.items;
  const changed = (p: Product) => {
    list.replace(p);
    setLow((old) => old?.map((x) => (x.id === p.id ? p : x)) ?? old);
    setOpen(p);
    if (todo) loadLow();
  };
  const choices: { id: Show; label: string }[] = todo
    ? [
        { id: "count", label: `Count these${notCounted === null ? "" : ` (${notCounted.toLocaleString("en-PH")})`}` },
        { id: "low", label: `Low on stock${lowTotal === null ? "" : ` (${lowTotal.toLocaleString("en-PH")})`}` },
      ]
    : [
        { id: "all", label: "All items" },
        { id: "low", label: "Low on stock" },
        { id: "count", label: "To count" },
      ];

  return (
    <div className="tstockpage">
      {todo && (
        <div className="ttodo" role="radiogroup" aria-label="To do">
          <button type="button" role="radio" aria-checked={show === "count"} className={`ttodo__card${show === "count" ? " is-on" : ""}`} onClick={() => setShow("count")}>
            <strong>{notCounted === null ? "…" : notCounted.toLocaleString("en-PH")}</strong>
            <span>to count</span>
            <small>Stock on Hand is NaN: count them on the shelf and type the count.</small>
          </button>
          <button type="button" role="radio" aria-checked={show === "low"} className={`ttodo__card ttodo__card--low${show === "low" ? " is-on" : ""}`} onClick={() => setShow("low")}>
            <strong>{lowTotal === null ? "…" : lowTotal.toLocaleString("en-PH")}</strong>
            <span>low on stock</span>
            <small>At or below their warn level: tell the owner what to order.</small>
          </button>
        </div>
      )}
      <div className="tstockpage__bar">
        <SearchBox value={search} onChange={(v) => (setSearch(v), lowOnly && setShow(todo ? "count" : "all"))} label="Search stock" />
        {canEditItems && !todo && (
          <button type="button" className="tbtn tbtn--primary tbtn--icon" onClick={() => setEditing(null)}>
            <Icon name="plus" /> New item
          </button>
        )}
        {!todo && (
          <div className="tseg tseg--small" role="radiogroup" aria-label="Show">
            {choices.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={show === c.id} className={show === c.id ? "is-on" : ""} onClick={() => setShow(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {lowOnly ? (
        <ListState items={low} error={lowError} onRetry={loadLow} empty="Nothing is low on stock." />
      ) : (
        <ListState
          items={list.items}
          error={list.error}
          onRetry={list.reload}
          empty={show === "count" ? (search ? "No item to count matches." : "Every item is counted. Nothing to do here.") : "No item matches. Try fewer letters or the item code."}
        />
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
      {open && editing === undefined && (
        <CountSheet item={open} onSaved={changed} onClose={() => setOpen(null)} onEdit={canEditItems && !open.lumber ? () => setEditing(open) : undefined} />
      )}
      {editing !== undefined && (
        <ItemForm
          item={editing}
          onSaved={(p) => {
            setEditing(undefined);
            if (editing) changed(p);
            else {
              list.reload();
              setOpen(p);
            }
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}

function CountSheet({ item, onSaved, onClose, onEdit }: { item: Product; onSaved: (p: Product) => void; onClose: () => void; onEdit?: (() => void) | undefined }) {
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
          <div className="tactions">
            {onEdit && (
              <button type="button" className="tbtn tbtn--ghost tbtn--icon" onClick={onEdit}>
                <Icon name="pencil" /> Edit item
              </button>
            )}
            <button type="button" className="tbtn tbtn--ghost" onClick={onClose} aria-label="Close">
              Close
            </button>
          </div>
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
            <Icon name="check" size={18} /> {saved}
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
