import { useState } from "react";
import type { AppError } from "../../lib/errors";
import { qty as showQty, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";
import type { ReturnAdapter, Saved, SavedLine } from "./adapters";

const plain = (cents: number) => amount(cents).replace("₱", "");
function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Ask = "update" | "deleteItem" | "deleteAll" | "header" | "exit";

/**
 * Transaction → Edit Delete Sales Return / Purchase Return (their `edsrtrn1` / `edprtrn1`): Ref. Invoice Number (the
 * REF. NO or the invoice's Inv. Ref. No.) → the items (Code, Description, UM, Qty, S-Price, Amount); click one →
 * Qty / U-Price typed over → Update; Delete Item; Delete All; Date and Reason typed over → Update Header. Stock and the balance
 * follow.
 */
export function EditReturnScreen({ adapter, onExit, onDirty }: { adapter: ReturnAdapter; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [no, setNo] = useState("");
  const [r, setR] = useState<Saved | null>(null);
  const [picked, setPicked] = useState<SavedLine | null>(null);
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [editingLine, setEditingLine] = useState(false);
  const [head, setHead] = useState<{ date: string; reason: string } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const dirty = editingLine || head !== null;

  const show = (next: Saved | null) => {
    setR(next);
    setPicked(null);
    setQty("");
    setPrice("");
    setEditingLine(false);
    setHead(null);
    onDirty?.(false);
  };

  const run = async (work: () => Promise<void>) => {
    setAsk(null);
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const find = () =>
    run(async () => {
      setDone(null);
      show(await adapter.find(no));
    });

  /** Typing in the picked item's boxes, or in the header, starts the change: no Edit first. One at a time. */
  const editLine = (set: (v: string) => void, v: string) => {
    set(v);
    setEditingLine(true);
    setDone(null);
    onDirty?.(true);
  };
  const editHead = (patch: Partial<{ date: string; reason: string }>) => {
    if (!r) return;
    setHead({ ...(head ?? { date: ymd(r.at), reason: r.reason }), ...patch });
    setDone(null);
    onDirty?.(true);
  };
  const lineShut = !picked || head !== null || busy;
  const headShut = !r || editingLine || busy;

  const askUpdate = () => {
    const q = Number(qty);
    const cents = toCents(price);
    if (!Number.isFinite(q) || q <= 0) return setError({ kind: "invalid", message: "Type a Qty more than 0." });
    if (cents === null || cents < 0) return setError({ kind: "invalid", message: "Type a Price of 0 or more." });
    setError(null);
    setAsk("update");
  };

  const newAmount = (() => {
    const q = Number(qty);
    const cents = toCents(price);
    return Number.isFinite(q) && cents !== null ? Math.round(q * cents) : null;
  })();

  return (
    <section className="page page--wide entry" aria-labelledby="edret-title">
      <h1 id="edret-title" className="entry__title">
        {adapter.editTitle}
      </h1>
      <div className="row">
        <label htmlFor="er-no" className="strong">
          Ref. Invoice Number
        </label>
        <input
          id="er-no"
          className="input entry__code"
          placeholder="REF. NO or Inv. Ref. No."
          value={no}
          autoFocus
          disabled={dirty}
          onChange={(e) => setNo(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && no.trim() && void find()}
        />
        <button type="button" className="btn" onClick={() => void find()} disabled={busy || dirty || !no.trim()}>
          Find
        </button>
        {r && (
          <span className="muted">
            {r.refNo} · INV REF NO {r.invRef} · {r.party} · Total {amount(r.totalCents)}
          </span>
        )}
      </div>
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}
      {error && <ErrorBanner error={error} />}

      <div className="table-wrap entry__grid--short">
        <table className="table table--dense" aria-label="Returned items">
          <thead>
            <tr>
              <th>Code</th>
              <th>Description</th>
              <th>UM</th>
              <th className="num">Qty</th>
              <th className="num">S-Price</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {!r && (
              <tr>
                <td colSpan={6} className="muted">
                  Type the REF. NO or the {adapter.doc}'s Inv. Ref. No. and press Find.
                </td>
              </tr>
            )}
            {r?.lines.map((l) => (
              <tr
                key={l.id}
                className={picked?.id === l.id ? "is-pick" : undefined}
                aria-selected={picked?.id === l.id}
                onClick={() => {
                  if (dirty) return setError({ kind: "invalid", message: "Press Update to keep the change, or Cancel, before going to another one." });
                  setError(null);
                  setPicked(l);
                  setQty(String(l.qty));
                  setPrice((l.priceCents / 100).toFixed(2));
                }}
              >
                <td>{l.sku}</td>
                <td>{l.name}</td>
                <td>{l.unit}</td>
                <td className="num">{showQty(l.qty)}</td>
                <td className="num">{plain(l.priceCents)}</td>
                <td className="num">{plain(l.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="edtr__item">
        <label htmlFor="er-desc">Description</label>
        <label htmlFor="er-qty">Qty</label>
        <label htmlFor="er-price">U-Price</label>
        <label htmlFor="er-amount">Amount</label>
        <span />
        <input id="er-desc" className="input" readOnly value={picked?.name ?? ""} />
        <input id="er-qty" className="input num" inputMode="decimal" disabled={lineShut} value={picked ? qty : ""} onChange={(e) => editLine(setQty, e.target.value)} />
        <input id="er-price" className="input num" inputMode="decimal" disabled={lineShut} value={picked ? price : ""} onChange={(e) => editLine(setPrice, e.target.value)} />
        <input id="er-amount" className="input num" readOnly tabIndex={-1} value={picked && newAmount !== null && newAmount >= 0 ? plain(newAmount) : ""} />
      </div>
      <div className="entry__buttons">
        <button type="button" className="btn btn--primary" disabled={!editingLine || busy} onClick={askUpdate}>
          Update
        </button>
        <button type="button" className="btn btn--danger" disabled={!picked || dirty || busy} onClick={() => setAsk("deleteItem")}>
          Delete Item
        </button>
        <button type="button" className="btn btn--danger" disabled={!r || dirty || busy} onClick={() => setAsk("deleteAll")}>
          Delete All
        </button>
        <button
          type="button"
          className="btn"
          disabled={!editingLine || busy}
          onClick={() => {
            setEditingLine(false);
            if (picked) {
              setQty(String(picked.qty));
              setPrice((picked.priceCents / 100).toFixed(2));
            }
            setError(null);
            onDirty?.(false);
          }}
        >
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => (dirty ? setAsk("exit") : onExit())}>
          Exit
        </button>
      </div>

      <div className="edtr__head">
        <label htmlFor="er-date">Date</label>
        <label htmlFor="er-reason">Reason</label>
        <span />
        <span />
        <input id="er-date" className="input" type="date" max={today()} disabled={headShut} value={head ? head.date : r ? ymd(r.at) : ""} onChange={(e) => editHead({ date: e.target.value || today() })} />
        <input id="er-reason" className="input" maxLength={200} disabled={headShut} value={head ? head.reason : (r?.reason ?? "")} onChange={(e) => editHead({ reason: e.target.value })} />
      </div>
      <div className="entry__buttons">
        <button type="button" className="btn btn--primary" disabled={!head || busy} onClick={() => setAsk("header")}>
          Update Header
        </button>
        <button
          type="button"
          className="btn"
          disabled={!head || busy}
          onClick={() => {
            setHead(null);
            onDirty?.(false);
          }}
        >
          Cancel Header
        </button>
      </div>

      {ask === "update" && picked && (
        <Modal title="Update item" onClose={() => setAsk(null)}>
          <p>Are you sure, all detail are correct and final?</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button
              className="btn btn--primary"
              onClick={() =>
                void run(async () => {
                  show(await adapter.line(picked.id, Number(qty), toCents(price) ?? 0));
                  setDone("Successfully Updated");
                })
              }
            >
              Yes
            </button>
          </div>
        </Modal>
      )}
      {ask === "deleteItem" && picked && (
        <Modal title="Delete Item" onClose={() => setAsk(null)}>
          <p>Are you sure, you want to delete this item?</p>
          <p className="muted">
            {picked.name}: {showQty(picked.qty)} {picked.unit}, {amount(picked.amountCents)}.
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button
              className="btn btn--danger"
              onClick={() =>
                void run(async () => {
                  const left = await adapter.deleteLine(picked.id);
                  show(left);
                  setDone(left ? "Successfully Deleted" : `Successfully Deleted: ${r?.refNo} had no more items, so it is gone.`);
                })
              }
            >
              Yes, delete
            </button>
          </div>
        </Modal>
      )}
      {ask === "deleteAll" && r && (
        <Modal title="Delete All" onClose={() => setAsk(null)}>
          <p>Are you sure, you want to delete all item?</p>
          <p className="muted">
            {r.refNo}: {r.lines.length} {r.lines.length === 1 ? "item" : "items"}, {amount(r.totalCents)}.
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button
              className="btn btn--danger"
              onClick={() =>
                void run(async () => {
                  await adapter.deleteAll(r.id);
                  show(null);
                  setDone(`Successfully Deleted: ${r.refNo}.`);
                })
              }
            >
              Yes, delete all
            </button>
          </div>
        </Modal>
      )}
      {ask === "header" && r && head && (
        <Modal title="Update header" onClose={() => setAsk(null)}>
          <p>Are you sure, all detail are correct and final?</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button
              className="btn btn--primary"
              onClick={() =>
                void run(async () => {
                  show(await adapter.header(r.id, head.date === ymd(r.at) ? r.at : Math.min(new Date(`${head.date}T12:00:00`).getTime(), Date.now()), head.reason));
                  setDone("Successfully Updated");
                })
              }
            >
              Yes
            </button>
          </div>
        </Modal>
      )}
      {ask === "exit" && (
        <Modal title="Exit without updating?" onClose={() => setAsk(null)}>
          <p>The changes not updated yet will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={onExit}>
              Exit without updating
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
