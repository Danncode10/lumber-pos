import { useCallback, useEffect, useRef, useState } from "react";
import type { AppError } from "../../lib/errors";
import { qty as showQty, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";
import type { ReturnAdapter, Source, SourceLine } from "./adapters";

const plain = (cents: number) => amount(cents).replace("₱", "");
const left = (l: SourceLine) => Math.round((l.qty - l.backQty) * 1000) / 1000;

type Line = { key: number; src: SourceLine; qty: number; priceCents: number };

/** Their Qty box: Description, Qty, Price, Total; Accept / Cancel. */
function QtyBox({ src, room, canBack, onAccept, onCancel }: { src: SourceLine; room: number; canBack: string; onAccept: (qty: number, priceCents: number) => void; onCancel: () => void }) {
  const [value, setValue] = useState(String(room));
  const [price, setPrice] = useState((src.priceCents / 100).toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const q = Number(value);
  const cents = toCents(price);
  const total = Number.isFinite(q) && cents !== null ? Math.round(q * cents) : null;
  const accept = () => {
    if (!Number.isFinite(q) || q <= 0) return setError("Type a Qty more than 0.");
    if (q > room + 1e-9) return setError(`Only ${showQty(room)} ${src.unit} of ${src.name} can ${canBack}.`);
    if (cents === null || cents < 0) return setError("Type a Price of 0 or more.");
    onAccept(Math.round(q * 1000) / 1000, cents);
  };
  return (
    <Modal title={src.name} onClose={onCancel}>
      <div className="retbox">
        <label htmlFor="ret-qty">Qty</label>
        <input id="ret-qty" className="input num" inputMode="decimal" autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && accept()} />
        <label htmlFor="ret-price">Price</label>
        <input id="ret-price" className="input num" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} onKeyDown={(e) => e.key === "Enter" && accept()} />
        <span className="muted">Total</span>
        <output aria-label="Total">{total !== null && total >= 0 ? plain(total) : "—"}</output>
      </div>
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
 * Transaction → Sales Return / Purchase Return (their `sreturn` / `prreturn`): Inv. Ref. No. of the saved invoice
 * (or delivery) → its items; click one → Qty, Price → Accept; Reason, Date; REF. NO given; TOTAL DUE; REFRESH, REMOVE
 * DETAIL, SAVE, CLOSE. Stock and the balance follow on SAVE.
 */
export function ReturnScreen({ adapter, onClose, onEdit, onDirty }: { adapter: ReturnAdapter; onClose: () => void; onEdit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [invRef, setInvRef] = useState("");
  const [src, setSrc] = useState<Source | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [adding, setAdding] = useState<SourceLine | null>(null);
  const [pickedLine, setPickedLine] = useState<number | null>(null);
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState("");
  const [refNo, setRefNo] = useState("");
  const [ask, setAsk] = useState<"save" | "refresh" | "close" | "edit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const keyRef = useRef(1);

  const dirty = lines.length > 0 || reason.trim() !== "";
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const loadRef = useCallback(() => {
    adapter
      .nextRef()
      .then(setRefNo)
      .catch(() => setRefNo(""));
  }, [adapter]);
  useEffect(() => loadRef(), [loadRef]);

  const look = async () => {
    if (!invRef.trim()) return;
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      setSrc(await adapter.source(invRef));
      setLines([]);
    } catch (e) {
      setSrc(null);
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setInvRef("");
    setSrc(null);
    setLines([]);
    setPickedLine(null);
    setDate(today());
    setReason("");
    setError(null);
    setAsk(null);
    loadRef();
  };

  const roomOf = (l: SourceLine) => left(l) - lines.filter((x) => x.src.itemId === l.itemId).reduce((s, x) => s + x.qty, 0);
  const total = lines.reduce((s, l) => s + Math.round(l.qty * l.priceCents), 0);

  const trySave = () => {
    if (!src || lines.length === 0) return setError({ kind: "invalid", message: `Pick the items first: click one in the ${adapter.doc}'s list.` });
    setError(null);
    setAsk("save");
  };

  const save = async () => {
    setAsk(null);
    if (!src) return;
    setBusy(true);
    try {
      const r = await adapter.save({
        invoiceId: src.id,
        at: date === today() ? null : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now()),
        reason,
        lines: lines.map((l) => ({ itemId: l.src.itemId, qty: l.qty, priceCents: l.priceCents })),
      });
      reset();
      setSaved(`Successfully Save: REF. NO ${r.refNo}, ${amount(r.totalCents)} back on INV REF NO ${r.invRef} (${r.party}).`);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const leaveToEdit = () => {
    onDirty?.(false);
    onEdit();
  };

  return (
    <section className="page page--wide entry" aria-labelledby="ret-title">
      <h1 id="ret-title" className="entry__title">
        {adapter.title}
      </h1>
      <div className="ret__head">
        <label htmlFor="ret-inv" className="strong">
          Inv. Ref. No.
        </label>
        <input
          id="ret-inv"
          className="input"
          autoFocus
          value={invRef}
          disabled={lines.length > 0}
          onChange={(e) => setInvRef(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void look()}
          onBlur={() => invRef.trim() && invRef.trim().toUpperCase() !== (src?.invRef ?? "").toUpperCase() && void look()}
        />
        <label htmlFor="ret-party">{adapter.partyLabel}</label>
        <input id="ret-party" className="input" readOnly tabIndex={-1} value={src?.party ?? ""} />
        <label htmlFor="ret-refno">REF. NO</label>
        <input id="ret-refno" className="input" readOnly tabIndex={-1} value={refNo} />
        <label htmlFor="ret-date">Date</label>
        <input id="ret-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
        <label htmlFor="ret-reason">Reason</label>
        <input id="ret-reason" className="input ret__reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>

      <div className="table-wrap entry__grid--short">
        <table className="billgrid" aria-label={adapter.doc === "invoice" ? "Invoice items" : "Delivery items"}>
          <thead>
            <tr>
              <th className="billgrid__desc">Description</th>
              <th>Code</th>
              <th>Um</th>
              <th className="num">Qty {adapter.verb}</th>
              <th className="num">Returned</th>
              <th className="num">Price</th>
            </tr>
          </thead>
          <tbody>
            {!src && (
              <tr>
                <td colSpan={6} className="billgrid__plain">
                  Type the Inv. Ref. No. and press Enter: its items show here.
                </td>
              </tr>
            )}
            {src?.lines.map((l) => {
              const room = roomOf(l);
              return (
                <tr
                  key={l.itemId}
                  tabIndex={0}
                  className={room <= 0 ? "is-hidden" : undefined}
                  onClick={() => (room > 0 ? setAdding(l) : setError({ kind: "invalid", message: `All of ${l.name} already ${adapter.wentBack}.` }))}
                  onKeyDown={(e) => e.key === "Enter" && room > 0 && setAdding(l)}
                >
                  <td className="billgrid__desc">{l.name}</td>
                  <td>{l.sku}</td>
                  <td>{l.unit}</td>
                  <td className="num">{showQty(l.qty)}</td>
                  <td className="num">{l.backQty ? showQty(l.backQty) : ""}</td>
                  <td className="num">{plain(l.priceCents)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="table-wrap entry__grid--short">
        <table className="table table--dense" aria-label="Return details">
          <thead>
            <tr>
              <th>Description</th>
              <th className="num">Qty</th>
              <th className="num">Price</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  Click an item above to add it here.
                </td>
              </tr>
            )}
            {lines.map((l) => (
              <tr key={l.key} className={pickedLine === l.key ? "is-pick" : undefined} aria-selected={pickedLine === l.key} onClick={() => setPickedLine(l.key)}>
                <td>{l.src.name}</td>
                <td className="num">
                  {showQty(l.qty)} {l.src.unit}
                </td>
                <td className="num">{plain(l.priceCents)}</td>
                <td className="num">{plain(Math.round(l.qty * l.priceCents))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="purchase__totals">
        <span className="billing__total-label">TOTAL DUE</span>
        <output className="billing__total" aria-label="TOTAL DUE">
          {plain(total)}
        </output>
      </div>

      {error && <ErrorBanner error={error} />}
      {saved && (
        <p className="banner banner--ok" role="status">
          {saved}
        </p>
      )}
      <div className="entry__buttons">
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
        <button type="button" className="btn btn--link" onClick={() => (dirty ? setAsk("edit") : leaveToEdit())}>
          {adapter.editMenu}
        </button>
      </div>

      {adding && (
        <QtyBox
          src={adding}
          room={roomOf(adding)}
          canBack={adapter.canBack}
          onCancel={() => setAdding(null)}
          onAccept={(q, price) => {
            setLines((ls) => [...ls, { key: keyRef.current++, src: adding, qty: q, priceCents: price }]);
            setAdding(null);
            setSaved(null);
            setError(null);
          }}
        />
      )}
      {ask === "save" && src && (
        <Modal title={adapter.title} onClose={() => setAsk(null)}>
          <p>Are you sure all detail are correct and final?</p>
          <p className="muted">
            {refNo} · INV REF NO {src.invRef} ({src.party}) · {lines.length} {lines.length === 1 ? "item" : "items"} · TOTAL DUE {amount(total)}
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
        <Modal title="Lose this return?" onClose={() => setAsk(null)}>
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
