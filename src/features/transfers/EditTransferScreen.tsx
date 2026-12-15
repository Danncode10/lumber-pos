import { useState } from "react";
import { transfersApi, type Transfer, type TransferItem } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { qty as showQty, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";

function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Head = { date: string; invRef: string; reason: string; supplier: string };
type Ask = "update" | "deleteItem" | "deleteAll" | "header" | "exit";

/**
 * Transaction → Edit /Delete Stock Transfer (their `edstrns1`): find a transfer by Ref no (DLR12 / STK12) or Inv No;
 * its items (Stock Code, Description, Um, Qty); the picked item's Code, Description, UM, Qty In / Qty Out; type over →
 * Update, Delete Item, Delete All; the header (Date, Inv No, Ref no, Inv Type, Reason, Supplier) can be edited too.
 * Stock follows every change.
 */
export function EditTransferScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [no, setNo] = useState("");
  const [t, setT] = useState<Transfer | null>(null);
  const [picked, setPicked] = useState<TransferItem | null>(null);
  const [qty, setQty] = useState("");
  const [editingLine, setEditingLine] = useState(false);
  const [head, setHead] = useState<Head | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const dirty = editingLine || head !== null;
  const mark = (d: boolean) => onDirty?.(d);

  const show = (next: Transfer | null) => {
    setT(next);
    setPicked(null);
    setQty("");
    setEditingLine(false);
    setHead(null);
    mark(false);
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
      show(await transfersApi.find(no));
    });

  /** Typing in the picked item's boxes, or in the header, starts the change: no Edit first. One at a time. */
  const editLine = (set: (v: string) => void, v: string) => {
    set(v);
    setEditingLine(true);
    setDone(null);
    mark(true);
  };
  const editHead = (patch: Partial<Head>) => {
    if (!t) return;
    setHead({ ...(head ?? { date: ymd(t.at), invRef: t.invRef, reason: t.reason, supplier: t.supplier }), ...patch });
    setDone(null);
    mark(true);
  };
  const lineShut = !picked || head !== null || busy;
  const headShut = !t || editingLine || busy;

  const askUpdate = () => {
    const q = Number(qty);
    if (!Number.isFinite(q) || q <= 0) return setError({ kind: "invalid", message: "Type a Qty more than 0." });
    setError(null);
    setAsk("update");
  };

  const out = t?.direction === "out";

  return (
    <section className="page page--wide entry" aria-labelledby="edtr-title">
      <h1 id="edtr-title" className="entry__title">
        Edit Delete Stock Transfer
      </h1>
      <div className="row">
        <label htmlFor="et-no" className="strong">
          Ref no / Inv No
        </label>
        <input
          id="et-no"
          className="input entry__code"
          placeholder="STK12, DLR12 or Inv No"
          value={no}
          autoFocus
          disabled={dirty}
          onChange={(e) => setNo(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && no.trim()) void find();
          }}
        />
        <button type="button" className="btn" onClick={() => void find()} disabled={busy || dirty || !no.trim()}>
          Find
        </button>
      </div>
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}
      {error && <ErrorBanner error={error} />}

      <div className="table-wrap entry__grid--short">
        <table className="table table--dense" aria-label="Transfer items">
          <thead>
            <tr>
              <th>Stock Code</th>
              <th>Description</th>
              <th>Um</th>
              <th className="num">Qty</th>
            </tr>
          </thead>
          <tbody>
            {!t && (
              <tr>
                <td colSpan={4} className="muted">
                  Type the Ref no (STK… or DLR…) or the Inv No and press Find.
                </td>
              </tr>
            )}
            {t?.lines.map((l) => (
              <tr
                key={l.id}
                className={picked?.id === l.id ? "is-pick" : undefined}
                aria-selected={picked?.id === l.id}
                onClick={() => {
                  if (dirty) return setError({ kind: "invalid", message: "Press Update to keep the change, or Cancel, before going to another one." });
                  setError(null);
                  setPicked(l);
                  setQty(String(l.qty));
                }}
              >
                <td>{l.sku}</td>
                <td>{l.name}</td>
                <td>{l.unit}</td>
                <td className="num">{showQty(l.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="edtr__item">
        <label htmlFor="et-code">Code</label>
        <label htmlFor="et-desc">Description</label>
        <label htmlFor="et-um">UM</label>
        <label htmlFor="et-in">Qty In</label>
        <label htmlFor="et-out">Qty Out</label>
        <input id="et-code" className="input" readOnly value={picked?.sku ?? ""} />
        <input id="et-desc" className="input" readOnly value={picked?.name ?? ""} />
        <input id="et-um" className="input" readOnly value={picked?.unit ?? ""} />
        <input id="et-in" className="input num" inputMode="decimal" disabled={lineShut || out} value={picked && !out ? qty : ""} onChange={(e) => editLine(setQty, e.target.value)} />
        <input id="et-out" className="input num" inputMode="decimal" disabled={lineShut || !out} value={picked && out ? qty : ""} onChange={(e) => editLine(setQty, e.target.value)} />
      </div>
      <div className="entry__buttons">
        <button type="button" className="btn btn--primary" disabled={!editingLine || busy} onClick={askUpdate}>
          Update
        </button>
        <button type="button" className="btn btn--danger" disabled={!picked || dirty || busy} onClick={() => setAsk("deleteItem")}>
          Delete Item
        </button>
        <button type="button" className="btn btn--danger" disabled={!t || dirty || busy} onClick={() => setAsk("deleteAll")}>
          Delete All
        </button>
        <button
          type="button"
          className="btn"
          disabled={!editingLine || busy}
          onClick={() => {
            setEditingLine(false);
            setQty(picked ? String(picked.qty) : "");
            setError(null);
            mark(false);
          }}
        >
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => (dirty ? setAsk("exit") : onExit())}>
          Exit
        </button>
      </div>

      <div className="edtr__head">
        <label htmlFor="et-date">Date</label>
        <label htmlFor="et-invno">Inv No</label>
        <label htmlFor="et-ref">Ref no</label>
        <label htmlFor="et-type">Inv Type</label>
        <input id="et-date" className="input" type="date" max={today()} disabled={headShut} value={head ? head.date : t ? ymd(t.at) : ""} onChange={(e) => editHead({ date: e.target.value || today() })} />
        <input id="et-invno" className="input" maxLength={20} disabled={headShut} value={head ? head.invRef : (t?.invRef ?? "")} onChange={(e) => editHead({ invRef: e.target.value })} />
        <input id="et-ref" className="input" readOnly tabIndex={-1} value={t?.refNo ?? ""} />
        <input id="et-type" className="input" readOnly tabIndex={-1} value={t?.invType ?? ""} />
        <label htmlFor="et-reason">Reason</label>
        <label htmlFor="et-supplier">Supplier</label>
        <span />
        <span />
        <input id="et-reason" className="input" maxLength={200} disabled={headShut} value={head ? head.reason : (t?.reason ?? "")} onChange={(e) => editHead({ reason: e.target.value })} />
        <input id="et-supplier" className="input" maxLength={120} disabled={headShut} value={head ? head.supplier : (t?.supplier ?? "")} onChange={(e) => editHead({ supplier: e.target.value })} />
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
            mark(false);
          }}
        >
          Cancel Header
        </button>
      </div>

      {ask === "update" && picked && (
        <Modal title="Update item" onClose={() => setAsk(null)}>
          <p>Are you sure you want to Update this item?</p>
          <p className="muted">
            {picked.name}: {showQty(picked.qty)} → {showQty(Number(qty))} {picked.unit}. Stock follows.
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button
              className="btn btn--primary"
              onClick={() =>
                void run(async () => {
                  show(await transfersApi.line(picked.id, Number(qty)));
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
          <p>Delete {picked.name} from this transfer?</p>
          <p className="muted">
            {showQty(picked.qty)} {picked.unit} {out ? "go back into" : "come out of"} stock.
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button
              className="btn btn--danger"
              onClick={() =>
                void run(async () => {
                  const left = await transfersApi.deleteLine(picked.id);
                  show(left);
                  setDone(left ? "Successfully Deleted" : `Successfully Deleted: ${t?.refNo} had no more items, so it is gone.`);
                })
              }
            >
              Yes, delete
            </button>
          </div>
        </Modal>
      )}
      {ask === "deleteAll" && t && (
        <Modal title="Delete All" onClose={() => setAsk(null)}>
          <p>Delete all of {t.refNo}?</p>
          <p className="muted">
            Its {t.lines.length} {t.lines.length === 1 ? "item" : "items"} {out ? "go back into" : "come out of"} stock.
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button
              className="btn btn--danger"
              onClick={() =>
                void run(async () => {
                  await transfersApi.deleteAll(t.id);
                  show(null);
                  setDone(`Successfully Deleted: ${t.refNo}.`);
                })
              }
            >
              Yes, delete all
            </button>
          </div>
        </Modal>
      )}
      {ask === "header" && t && head && (
        <Modal title="Update header" onClose={() => setAsk(null)}>
          <p>Are you sure you want to Update {t.refNo}?</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button
              className="btn btn--primary"
              onClick={() =>
                void run(async () => {
                  show(
                    await transfersApi.header({
                      transferId: t.id,
                      at: head.date === ymd(t.at) ? t.at : Math.min(new Date(`${head.date}T12:00:00`).getTime(), Date.now()),
                      invRef: head.invRef,
                      reason: head.reason,
                      supplier: head.supplier,
                    }),
                  );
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
