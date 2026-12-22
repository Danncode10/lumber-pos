import { useCallback, useEffect, useRef, useState } from "react";
import { partiesApi, productsApi, transfersApi, type PartyRow, type Product, type TransferDirection } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED_HINT, qty as showQty, stockText, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { RowEdit } from "../../components/RowEdit";
import { WorkSay } from "../../components/Work";
import { AddItem, useNoItem } from "../products/AddItem";
import { EditTransferScreen } from "./EditTransferScreen";

const PAGE = 50;

type Line = { key: number; product: Product; qty: number };

/** Their titles and INV TYPE for each direction. */
export const TRANSFER_WORDS: Record<TransferDirection, { title: string; invType: string }> = {
  in: { title: "Display / Deliveries Entry - For Retail", invType: "DELIVER" },
  out: { title: "Stock Transfer Qty-out", invType: "STK TRA" },
};

/** Qty box for one item moved in or out; with `line`, one already added: change its Qty or delete it. */
function QtyBox({ product, out, line, onAccept, onDelete, onCancel }: { product: Product; out: boolean; line?: Line; onAccept: (qty: number) => void; onDelete?: () => void; onCancel: () => void }) {
  const [value, setValue] = useState(String(line?.qty ?? 1));
  const [error, setError] = useState<string | null>(null);
  const accept = () => {
    const q = Number(value);
    if (!Number.isFinite(q) || q <= 0) return setError("Type a Qty more than 0.");
    if (out && product.stockCounted && q > product.stock + 1e-9) return setError(`Only ${showQty(product.stock)} ${product.unit} of ${product.name} is in stock.`);
    onAccept(Math.round(q * 1000) / 1000);
  };
  return (
    <Modal title={product.name} onClose={onCancel}>
      <form
        className="lineedit"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          accept();
        }}
      >
        <p className="muted lineedit__all">
          {product.sku} · {product.unit} · Stock on Hand {stockText(product)}
        </p>
        <div className="lineedit__all">
          <Field id="tr-qty" label={`Qty to move ${out ? "out" : "in"}`}>
            <input id="tr-qty" className="input num" inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
        </div>
        {error && (
          <p className="field__error lineedit__all" role="alert">
            {error}
          </p>
        )}
        <div className="dialog__actions lineedit__all">
          {line && (
            <button type="button" className="btn btn--danger-quiet dialog__remove" onClick={onDelete}>
              Delete Item
            </button>
          )}
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary">
            {line ? "Update" : "Accept"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Transaction → Stock Transfer - Delivery Item In / Item Out (modern look): find items on the left (like Purchase
 * Entry); on the right, Date, Inv. Ref. No., Supplier, Reason, the items list and Save.
 */
export function TransferScreen({
  direction,
  mayEdit = true,
  onClose,
  onDirty,
}: {
  direction: TransferDirection;
  mayEdit?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const [mode, setMode] = useState<"new" | "saved">("new");
  const words = TRANSFER_WORDS[direction];
  const noItem = useNoItem();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [adding, setAdding] = useState<Product | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  /** A line already added, open in its Edit / Delete window. */
  const [changing, setChanging] = useState<Line | null>(null);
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
    setChanging(null);
    setDate(today());
    setInvRef("");
    setReason("");
    setSupplier("");
    setError(null);
    setAsk(null);
    loadRef();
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

  const leaveToEdit = () => {
    setAsk(null);
    reset();
    onDirty?.(false);
    setMode("saved");
  };

  const modeBar = mayEdit ? (
    <div className="segmented" role="tablist" aria-label={words.title}>
      <button type="button" role="tab" aria-selected={mode === "new"} className={`segmented__item${mode === "new" ? " is-on" : ""}`} onClick={() => setMode("new")}>
        New transfer
      </button>
      <button type="button" role="tab" aria-selected={mode === "saved"} className={`segmented__item${mode === "saved" ? " is-on" : ""}`} onClick={() => (mode === "new" && dirty ? setAsk("edit") : setMode("saved"))}>
        Edit/Delete saved
      </button>
    </div>
  ) : null;

  if (mode === "saved") {
    return <EditTransferScreen direction={direction} onExit={onClose} onDirty={onDirty} topBar={modeBar} />;
  }

  return (
    <section className="page--desk" aria-labelledby="transfer-title">
      <h1 id="transfer-title" className="sr-only">
        {words.title}
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk">
          <div className="work__pane">
            {modeBar}
            <div className="work__find">
              <label htmlFor="tr-search" className="label">
                Find
              </label>
              <input id="tr-search" className="input" type="search" placeholder="Item name or code…" value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
              <AddItem
                name={query}
                onAdded={(p) => {
                  setQuery(p.name);
                  setAdding(p);
                }}
              />
            </div>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label="Stock list">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Code</th>
                    <th>Um</th>
                    <th className="num">Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {items === null && !loadError && (
                    <tr>
                      <td colSpan={4} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {items?.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted">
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
                      <td className="work__name strong">{p.name}</td>
                      <td>{p.sku}</td>
                      <td>{p.unit}</td>
                      <td className={`num${p.stockCounted ? "" : " is-nan"}`} title={p.stockCounted ? undefined : NOT_COUNTED_HINT}>
                        {stockText(p)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {loadError && <ErrorBanner error={loadError} onRetry={load} />}
            <Pager offset={offset} limit={PAGE} total={total} onPage={setOffset} label="Item pages" />
          </div>

          <div className="work__pane">
            <div className="work__head">
              <h2>{words.title}</h2>
              <span className="work__state">
                {words.invType} · {refNo || "—"}
              </span>
            </div>
            <p className="muted pay__note">
              {direction === "in"
                ? "Moves items INTO stock without a supplier bill (stock goes UP, no payment owed)."
                : "Moves items OUT of stock (display, repacked, damaged, internal use — stock goes DOWN)."}
            </p>

            <div className="work__three">
              <Field id="tr-date" label="Date">
                <input id="tr-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
              </Field>
              <Field id="tr-invref" label="Inv. Ref. No." hint="Optional paper no.">
                <input id="tr-invref" className="input" maxLength={20} value={invRef} onChange={(e) => setInvRef(e.target.value)} />
              </Field>
              <Field id="tr-supplier" label="Supplier" hint="Optional">
                <input id="tr-supplier" className="input" list="tr-suppliers" maxLength={120} value={supplier} onChange={(e) => setSupplier(e.target.value)} />
              </Field>
              <datalist id="tr-suppliers">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>
            <Field id="tr-reason" label="Reason">
              <input id="tr-reason" className="input" maxLength={200} placeholder={direction === "in" ? "Moved from warehouse, repacked…" : "For display, damaged, shop use…"} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>

            <div className="work__subbar">
              <h3>Items to move {direction === "in" ? "in" : "out"}</h3>
              {lines.length > 0 && <span className="muted pay__note">Click an item to edit or delete it</span>}
            </div>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label="Transfer details">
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
                        Click an item on the left (or press Enter on it) to add it.
                      </td>
                    </tr>
                  )}
                  {lines.map((l) => (
                    <tr key={l.key} tabIndex={0} title="Click to edit or delete it" onClick={() => !busy && setChanging(l)} onKeyDown={(e) => e.key === "Enter" && !busy && setChanging(l)}>
                      <td className="work__name strong rowedit__cell">
                        {l.product.name}
                        <RowEdit name={l.product.name} disabled={busy} />
                      </td>
                      <td>{l.product.sku}</td>
                      <td className="num strong">
                        {showQty(l.qty)} {l.product.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <WorkSay error={error} done={saved} />
            <div className="desk__end">
              <div className="work__bar">
                <button type="button" className="btn btn--primary" disabled={busy} onClick={trySave}>
                  {busy ? "Saving…" : "Save"}
                </button>
                {dirty && (
                  <button type="button" className="btn" disabled={busy} onClick={() => setAsk("refresh")}>
                    Refresh
                  </button>
                )}
                <button type="button" className="btn btn--ghost work__close" disabled={busy} onClick={() => (dirty ? setAsk("close") : onClose())}>
                  Close
                </button>
              </div>
            </div>
          </div>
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
      {changing && (
        <QtyBox
          product={changing.product}
          out={direction === "out"}
          line={changing}
          onCancel={() => setChanging(null)}
          onDelete={() => {
            setLines((ls) => ls.filter((l) => l.key !== changing.key));
            setChanging(null);
          }}
          onAccept={(q) => {
            setLines((ls) => ls.map((l) => (l.key === changing.key ? { ...l, qty: q } : l)));
            setChanging(null);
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
