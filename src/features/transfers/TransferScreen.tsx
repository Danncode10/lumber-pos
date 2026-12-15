import { useCallback, useEffect, useRef, useState } from "react";
import { partiesApi, productsApi, transfersApi, type PartyRow, type Product, type TransferDirection } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED_HINT, qty as showQty, stockText, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { AddItem, useNoItem } from "../products/AddItem";
import { Modal } from "../../components/Modal";

const PAGE = 50;

type Line = { key: number; product: Product; qty: number };

/** Their titles and INV TYPE for each direction. */
export const TRANSFER_WORDS: Record<TransferDirection, { title: string; invType: string }> = {
  in: { title: "Display / Deliveries Entry - For Retail", invType: "DELIVER" },
  out: { title: "Stock Transfer Qty-out", invType: "STK TRA" },
};

/** Their Qty box: Description, Qty; Accept / Cancel. */
function QtyBox({ product, out, onAccept, onCancel }: { product: Product; out: boolean; onAccept: (qty: number) => void; onCancel: () => void }) {
  const [value, setValue] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const accept = () => {
    const q = Number(value);
    if (!Number.isFinite(q) || q <= 0) return setError("Type a Qty more than 0.");
    if (out && product.stockCounted && q > product.stock + 1e-9) return setError(`Only ${showQty(product.stock)} ${product.unit} of ${product.name} is in stock.`);
    onAccept(Math.round(q * 1000) / 1000);
  };
  return (
    <Modal title="Qty" onClose={onCancel}>
      <p>
        <strong>{product.name}</strong>
        <br />
        <span className="muted">
          {product.sku} · {product.unit} · Stock on Hand {stockText(product)}
        </span>
      </p>
      <label htmlFor="tr-qty">Qty</label>
      <input
        id="tr-qty"
        className="input num"
        inputMode="decimal"
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") accept();
        }}
      />
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog__actions">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn--primary" onClick={accept}>
          Accept
        </button>
      </div>
    </Modal>
  );
}

/**
 * Transaction → Stock Transfer - Delivery Item In (their "Display / Deliveries Entry - For Retail") and Item Out
 * ("Stock Transfer Qty-out"): the item list on top (Description, Code, Um, Stock); click one → Qty → it goes to the
 * details; Date, INV TYPE, Inv. Ref. No., REF. NO (given), Reason, Supplier; REFRESH, REMOVE DETAIL, SAVE, CLOSE, and
 * Edit/Delete Stock Transfer.
 */
export function TransferScreen({
  direction,
  onClose,
  onEdit,
  onDirty,
}: {
  direction: TransferDirection;
  onClose: () => void;
  onEdit: () => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const words = TRANSFER_WORDS[direction];
  const noItem = useNoItem();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [adding, setAdding] = useState<Product | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [pickedLine, setPickedLine] = useState<number | null>(null);
  const [date, setDate] = useState(today());
  const [invRef, setInvRef] = useState("");
  const [refNo, setRefNo] = useState("");
  const [reason, setReason] = useState("");
  const [supplier, setSupplier] = useState("");
  const [suppliers, setSuppliers] = useState<PartyRow[]>([]);
  const [ask, setAsk] = useState<"save" | "refresh" | "close" | "edit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const keyRef = useRef(1);

  const dirty = lines.length > 0 || invRef.trim() !== "" || reason.trim() !== "";
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const load = useCallback(async () => {
    try {
      const page = await productsApi.list({ query, offset, limit: PAGE });
      setItems(page.items);
      setTotal(page.total);
      setLoadError(null);
    } catch (e) {
      setLoadError(e as AppError);
    }
  }, [query, offset]);
  useEffect(() => setOffset(0), [query]);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [load]);

  const loadRef = useCallback(() => {
    transfersApi
      .nextRef(direction)
      .then(setRefNo)
      .catch(() => setRefNo(""));
  }, [direction]);
  useEffect(() => loadRef(), [loadRef]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      partiesApi
        .list("supplier", supplier, 0, 30)
        .then((p) => setSuppliers(p.items))
        .catch(() => setSuppliers([]));
    }, 150);
    return () => window.clearTimeout(t);
  }, [supplier]);

  const reset = () => {
    setLines([]);
    setPickedLine(null);
    setDate(today());
    setInvRef("");
    setReason("");
    setSupplier("");
    setError(null);
    setAsk(null);
    loadRef();
  };

  const leaveToEdit = () => {
    onDirty?.(false);
    onEdit();
  };

  const trySave = () => {
    if (lines.length === 0) return setError({ kind: "invalid", message: "Add the items first: click one in the list and type its Qty." });
    setError(null);
    setAsk("save");
  };

  const save = async () => {
    setAsk(null);
    setBusy(true);
    try {
      const t = await transfersApi.save({
        direction,
        at: date === today() ? null : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now()),
        invRef,
        reason,
        supplier,
        lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
      });
      reset();
      setSaved(`Successfully Save: REF. NO ${t.refNo}, ${t.lines.length} ${t.lines.length === 1 ? "item" : "items"} ${direction === "in" ? "added to" : "taken out of"} stock.`);
      await load();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="billing" aria-labelledby="transfer-title">
      <h1 id="transfer-title" className="sr-only">
        {words.title}
      </h1>
      <div className="billing__items" aria-label="Stock list">
        <table className="billgrid" aria-label="Stock list">
          <thead>
            <tr>
              <th className="billgrid__desc">Description</th>
              <th>Code</th>
              <th>Um</th>
              <th className="num">Stock</th>
            </tr>
          </thead>
          <tbody>
            {items === null && !loadError && (
              <tr>
                <td colSpan={4} className="billgrid__plain">
                  Loading…
                </td>
              </tr>
            )}
            {items?.length === 0 && (
              <tr>
                <td colSpan={4} className="billgrid__plain">
                  {noItem(query)}
                </td>
              </tr>
            )}
            {items?.map((p) => (
              <tr
                key={p.id}
                tabIndex={0}
                onClick={() => setAdding(p)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setAdding(p);
                }}
              >
                <td className="billgrid__desc">{p.name}</td>
                <td>{p.sku}</td>
                <td>{p.unit}</td>
                <td className={`num${p.stockCounted ? "" : " is-nan"}`} title={p.stockCounted ? undefined : NOT_COUNTED_HINT}>
                  {stockText(p)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loadError && <ErrorBanner error={loadError} onRetry={load} />}
        {total > PAGE && (
          <p className="billing__more muted">
            {offset + 1}–{Math.min(offset + PAGE, total)} of {total.toLocaleString("en-PH")}{" "}
            <button type="button" className="btn btn--link" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
              ‹ Previous
            </button>{" "}
            <button type="button" className="btn btn--link" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
              Next ›
            </button>
          </p>
        )}
      </div>

      <div className="billing__bottom purchase__bottom">
        <div className="purchase__form">
          <label htmlFor="tr-search">Search Stock Description</label>
          <div className="row">
            <input id="tr-search" className="input" value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
            <AddItem
              name={query}
              onAdded={(p) => {
                setQuery(p.name);
                setAdding(p);
              }}
            />
          </div>
          <div className="purchase__fields">
            <label htmlFor="tr-date">Date</label>
            <input id="tr-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
            <label htmlFor="tr-invtype">INV TYPE</label>
            <input id="tr-invtype" className="input" readOnly tabIndex={-1} value={words.invType} />
            <label htmlFor="tr-invref">Inv. Ref. No.</label>
            <input id="tr-invref" className="input" maxLength={20} value={invRef} onChange={(e) => setInvRef(e.target.value)} />
            <label htmlFor="tr-refno">REF. NO</label>
            <input id="tr-refno" className="input" readOnly tabIndex={-1} value={refNo} />
          </div>
          <label htmlFor="tr-supplier">Supplier</label>
          <input id="tr-supplier" className="input" list="tr-suppliers" maxLength={120} value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          <datalist id="tr-suppliers">
            {suppliers.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
          <label htmlFor="tr-reason">Reason</label>
          <textarea id="tr-reason" className="input" rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="button" className="btn btn--link" onClick={() => (dirty ? setAsk("edit") : leaveToEdit())}>
            Edit/Delete Stock Transfer
          </button>
        </div>

        <div className="purchase__lines">
          <table className="table table--dense" aria-label="Transfer details">
            <thead>
              <tr>
                <th>Description</th>
                <th>Code</th>
                <th className="num">Qty</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 && (
                <tr>
                  <td colSpan={3} className="muted">
                    Click an item in the list (or press Enter on it) to add it.
                  </td>
                </tr>
              )}
              {lines.map((l) => (
                <tr key={l.key} className={pickedLine === l.key ? "is-pick" : undefined} aria-selected={pickedLine === l.key} onClick={() => setPickedLine(l.key)}>
                  <td>{l.product.name}</td>
                  <td>{l.product.sku}</td>
                  <td className="num">
                    {showQty(l.qty)} {l.product.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="purchase__msgs">
          {error && <ErrorBanner error={error} />}
          {saved && (
            <p className="banner banner--ok" role="status">
              {saved}
            </p>
          )}
        </div>
        <div className="entry__buttons purchase__buttons">
          <button type="button" className="btn" disabled={busy} onClick={() => (dirty ? setAsk("refresh") : reset())}>
            REFRESH
          </button>
          <button
            type="button"
            className="btn"
            disabled={pickedLine === null || busy}
            onClick={() => {
              setLines((ls) => ls.filter((l) => l.key !== pickedLine));
              setPickedLine(null);
            }}
          >
            REMOVE DETAIL
          </button>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={trySave}>
            {busy ? "Saving…" : "SAVE"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => (dirty ? setAsk("close") : onClose())}>
            CLOSE
          </button>
        </div>
      </div>

      {adding && (
        <QtyBox
          product={adding}
          out={direction === "out"}
          onCancel={() => setAdding(null)}
          onAccept={(q) => {
            setLines((ls) => [...ls, { key: keyRef.current++, product: adding, qty: q }]);
            setAdding(null);
            setSaved(null);
          }}
        />
      )}
      {ask === "save" && (
        <Modal title={words.title} onClose={() => setAsk(null)}>
          <p>Are you sure all detail are correct and final?</p>
          <p className="muted">
            {refNo} · {lines.length} {lines.length === 1 ? "item" : "items"} {direction === "in" ? "into" : "out of"} stock
            {reason.trim() && ` · ${reason.trim()}`}
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--primary" onClick={() => void save()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {(ask === "refresh" || ask === "close" || ask === "edit") && (
        <Modal title="Lose this transfer?" onClose={() => setAsk(null)}>
          <p>The items and boxes not saved yet will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={() => (ask === "refresh" ? reset() : ask === "close" ? onClose() : leaveToEdit())}>
              {ask === "refresh" ? "Start over" : "Leave without saving"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
