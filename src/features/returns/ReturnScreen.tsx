import { useCallback, useEffect, useRef, useState } from "react";
import { papersApi, type Paper, type PaperKind } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { qty as showQty, toCents, today } from "../../lib/format";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { RowEdit } from "../../components/RowEdit";
import { WorkSay } from "../../components/Work";
import { amount } from "../billing/format";
import type { ReturnAdapter, Source, SourceLine } from "./adapters";
import { EditReturnScreen } from "./EditReturnScreen";

const PAGE = 50;
const plain = (cents: number) => amount(cents).replace("₱", "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH");
const left = (l: SourceLine) => Math.round((l.qty - l.backQty) * 1000) / 1000;

type Line = { key: number; src: SourceLine; qty: number; priceCents: number };

/** Qty and Price box for one returned item; with `line`, one already added: change it or delete it. */
function QtyBox({ src, room, canBack, line, onAccept, onDelete, onCancel }: { src: SourceLine; room: number; canBack: string; line?: Line; onAccept: (qty: number, priceCents: number) => void; onDelete?: () => void; onCancel: () => void }) {
  const [value, setValue] = useState(String(line?.qty ?? room));
  const [price, setPrice] = useState(((line?.priceCents ?? src.priceCents) / 100).toFixed(2));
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
      <form
        className="lineedit"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          accept();
        }}
      >
        <p className="muted lineedit__all">
          {src.sku} · {src.unit} · up to {showQty(room)} {src.unit} can {canBack}
        </p>
        <Field id="ret-qty" label="Qty">
          <input id="ret-qty" className="input num" inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Field id="ret-price" label="Price">
          <input id="ret-price" className="input num" inputMode="decimal" onFocus={(e) => e.target.select()} value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <div className="field">
          <span className="label">Total</span>
          <output className="field__text num strong" aria-label="Total">
            {total !== null && total >= 0 ? plain(total) : "—"}
          </output>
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
 * Transaction → Sales Return / Purchase Return (modern look): find and click the saved invoice or delivery on the left
 * (by number, name or item — no memorizing Inv. Ref. No.), click returned items on the right, type Reason and Save.
 */
export function ReturnScreen({
  adapter,
  mayEdit = true,
  onClose,
  onDirty,
}: {
  adapter: ReturnAdapter;
  mayEdit?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const [mode, setMode] = useState<"new" | "saved">("new");
  const kind: PaperKind = adapter.doc === "invoice" ? "sale" : "purchase";
  const [invRef, setInvRef] = useState("");
  const [papers, setPapers] = useState<Paper[] | null>(null);
  const [paperTotal, setPaperTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [src, setSrc] = useState<Source | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [adding, setAdding] = useState<SourceLine | null>(null);
  /** A line already added, open in its Edit / Delete window. */
  const [changing, setChanging] = useState<Line | null>(null);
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

  const loadPapers = useCallback(async () => {
    if (!papersApi?.page) return;
    try {
      const page = await papersApi.page(kind, invRef.trim(), offset, PAGE);
      setPapers(page.items);
      setPaperTotal(page.total);
    } catch {
      setPapers([]);
    }
  }, [kind, invRef, offset]);
  useEffect(() => setOffset(0), [invRef]);
  useEffect(() => {
    const t = window.setTimeout(() => void loadPapers(), 120);
    return () => window.clearTimeout(t);
  }, [loadPapers]);

  const look = async (ref = invRef) => {
    if (!ref.trim()) return;
    if (lines.length > 0) {
      setError({ kind: "invalid", message: "Save or Refresh this return before picking another one." });
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const found = await adapter.source(ref);
      setSrc(found);
      setInvRef(found.invRef);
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
    setChanging(null);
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
      void loadPapers();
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
    <div className="segmented" role="tablist" aria-label={adapter.title}>
      <button type="button" role="tab" aria-selected={mode === "new"} className={`segmented__item${mode === "new" ? " is-on" : ""}`} onClick={() => setMode("new")}>
        New return
      </button>
      <button type="button" role="tab" aria-selected={mode === "saved"} className={`segmented__item${mode === "saved" ? " is-on" : ""}`} onClick={() => (mode === "new" && dirty ? setAsk("edit") : setMode("saved"))}>
        Edit/Delete saved
      </button>
    </div>
  ) : null;

  if (mode === "saved") {
    return <EditReturnScreen adapter={adapter} onExit={onClose} onDirty={onDirty} topBar={modeBar} />;
  }

  return (
    <section className="page--desk" aria-labelledby="ret-title">
      <h1 id="ret-title" className="sr-only">
        {adapter.title}
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk work__body--pay">
          <div className="work__pane">
            {modeBar}
            <div className="work__find">
              <label htmlFor="ret-inv" className="label">
                Inv. Ref. No.
              </label>
              <input
                id="ret-inv"
                className="input"
                type="search"
                autoFocus
                placeholder={`Find ${adapter.doc} by number, ${adapter.partyLabel.toLowerCase()} or item…`}
                value={invRef}
                disabled={lines.length > 0}
                onChange={(e) => setInvRef(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void look()}
              />
            </div>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label={adapter.doc === "invoice" ? "Saved invoices" : "Saved deliveries"}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Inv No.</th>
                    <th>{adapter.partyLabel} and item</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {papers === null && (
                    <tr>
                      <td colSpan={4} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {papers?.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted">
                        {invRef.trim() ? "Press Enter to look up that number, or try another search." : `No saved ${adapter.doc === "invoice" ? "invoices" : "deliveries"} yet.`}
                      </td>
                    </tr>
                  )}
                  {papers?.map((p) => (
                    <tr
                      key={p.invRef}
                      tabIndex={0}
                      className={src?.invRef === p.invRef ? "is-pick" : undefined}
                      aria-selected={src?.invRef === p.invRef}
                      onClick={() => void look(p.invRef)}
                      onKeyDown={(e) => e.key === "Enter" && void look(p.invRef)}
                    >
                      <td>{day(p.at)}</td>
                      <td className="strong">{p.invRef}</td>
                      <td className="work__name">
                        <strong>{p.party || "Walk-in"}</strong>
                        {p.item && (
                          <span className="paper__item">
                            {p.item} · {showQty(p.qty)} {p.unit}
                            {p.lines > 1 ? ` + ${p.lines - 1} more` : ""}
                          </span>
                        )}
                      </td>
                      <td className="num">{plain(p.totalCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager offset={offset} limit={PAGE} total={paperTotal} onPage={setOffset} label="Paper pages" />
          </div>

          <div className="work__pane">
            <div className="work__head">
              <h2>{src ? `${adapter.title} · Inv. ${src.invRef}` : adapter.title}</h2>
              <output className="work__state" aria-label="REF. NO">
                {refNo || "—"}
              </output>
            </div>
            <p className="muted pay__note">
              {src
                ? `${adapter.partyLabel}: ${src.party || "Walk-in"} · ${adapter.doc === "invoice" ? "Items come back into stock and lower the customer's balance." : "Items go out of stock and lower what the store owes."}`
                : `Click a ${adapter.doc} on the left (or type its Inv. Ref. No. and press Enter).`}
            </p>

            <div className="work__three">
              <Field id="ret-date" label="Date">
                <input id="ret-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
              </Field>
              <div className="work__span2">
                <Field id="ret-reason" label="Reason">
                  <input id="ret-reason" className="input" maxLength={200} placeholder="Damaged, wrong size, excess…" value={reason} onChange={(e) => setReason(e.target.value)} />
                </Field>
              </div>
            </div>

            <div className="work__subbar">
              <h3>{adapter.doc === "invoice" ? "Invoice items" : "Delivery items"}</h3>
              <span className="muted pay__note">Click an item to return it</span>
            </div>
            <div className="work__list work__list--dense work__list--short">
              <table className="table table--click" aria-label={adapter.doc === "invoice" ? "Invoice items" : "Delivery items"}>
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Code</th>
                    <th className="num">Qty {adapter.verb}</th>
                    <th className="num">Returned</th>
                    <th className="num">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {!src && (
                    <tr>
                      <td colSpan={5} className="muted">
                        Pick a {adapter.doc} on the left to see its items.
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
                        <td className="work__name strong">{l.name}</td>
                        <td>{l.sku}</td>
                        <td className="num">
                          {showQty(l.qty)} {l.unit}
                        </td>
                        <td className="num">{l.backQty ? showQty(l.backQty) : ""}</td>
                        <td className="num">{plain(l.priceCents)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="work__subbar">
              <h3>Items being returned</h3>
              {lines.length > 0 && <span className="muted pay__note">Click an item to edit or delete it</span>}
            </div>
            <div className="work__list work__list--dense work__list--short">
              <table className="table table--click" aria-label="Return details">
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
                    <tr key={l.key} tabIndex={0} title="Click to edit or delete it" onClick={() => !busy && setChanging(l)} onKeyDown={(e) => e.key === "Enter" && !busy && setChanging(l)}>
                      <td className="work__name strong rowedit__cell">
                        {l.src.name}
                        <RowEdit name={l.src.name} disabled={busy} />
                      </td>
                      <td className="num">
                        {showQty(l.qty)} {l.src.unit}
                      </td>
                      <td className="num">{plain(l.priceCents)}</td>
                      <td className="num strong">{plain(Math.round(l.qty * l.priceCents))}</td>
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
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => (dirty ? setAsk("close") : onClose())}>
                  Close
                </button>
              </div>
              <dl className="desk__totals">
                <div className="desk__total-main">
                  <dt id="ret-total-label">TOTAL DUE</dt>
                  <dd>
                    <output aria-label="TOTAL DUE" aria-labelledby="ret-total-label">
                      {plain(total)}
                    </output>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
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
      {changing && (
        <QtyBox
          src={changing.src}
          room={roomOf(changing.src) + changing.qty}
          canBack={adapter.canBack}
          line={changing}
          onCancel={() => setChanging(null)}
          onDelete={() => {
            setLines((ls) => ls.filter((l) => l.key !== changing.key));
            setChanging(null);
          }}
          onAccept={(q, price) => {
            setLines((ls) => ls.map((l) => (l.key === changing.key ? { ...l, qty: q, priceCents: price } : l)));
            setChanging(null);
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
