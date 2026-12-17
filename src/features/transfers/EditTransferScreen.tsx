import { useState } from "react";
import { transfersApi, type Transfer, type TransferItem } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { qty as showQty, today } from "../../lib/format";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { WorkSay } from "../../components/Work";

function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Head = { date: string; invRef: string; reason: string; supplier: string };
type Ask = "update" | "deleteItem" | "deleteAll" | "header" | "exit";

/**
 * Transaction → Edit /Delete Stock Transfer (modern look): find by Ref no (DLR… / STK…) or Inv No; click an item to
 * change its Qty or delete it in a small box; change Date, Inv No, Reason or Supplier at the top.
 */
export function EditTransferScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [no, setNo] = useState("");
  const [t, setT] = useState<Transfer | null>(null);
  const [picked, setPicked] = useState<TransferItem | null>(null);
  const [qty, setQty] = useState("");
  const [editingLine, setEditingLine] = useState(false);
  const [lineError, setLineError] = useState<string | null>(null);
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
    setLineError(null);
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
      setPicked(null);
      setEditingLine(false);
    } finally {
      setBusy(false);
    }
  };

  const find = () =>
    run(async () => {
      setDone(null);
      show(await transfersApi.find(no));
    });

  const editLine = (v: string) => {
    setQty(v);
    setEditingLine(true);
    setLineError(null);
    setDone(null);
    mark(true);
  };
  const editHead = (patch: Partial<Head>) => {
    if (!t) return;
    setHead({ ...(head ?? { date: ymd(t.at), invRef: t.invRef, reason: t.reason, supplier: t.supplier }), ...patch });
    setDone(null);
    mark(true);
  };

  const askUpdate = () => {
    const q = Number(qty);
    if (!editingLine) return setLineError("Change the Qty first.");
    if (!Number.isFinite(q) || q <= 0) return setLineError("Type a Qty more than 0.");
    setLineError(null);
    setAsk("update");
  };

  const closeLine = () => {
    setPicked(null);
    setEditingLine(false);
    setLineError(null);
    mark(head !== null);
  };

  const out = t?.direction === "out";

  return (
    <section className="page page--wide" aria-labelledby="edtr-title">
      <header className="page__head">
        <h1 id="edtr-title">Edit Delete Stock Transfer</h1>
      </header>
      <div className="work">
        <div className="work__pane">
          <form
            className="work__find"
            onSubmit={(e) => {
              e.preventDefault();
              if (no.trim() && !busy && !dirty) void find();
            }}
          >
            <label htmlFor="et-no" className="label">
              Ref no / Inv No
            </label>
            <input
              id="et-no"
              className="input"
              placeholder="STK12, DLR12 or Inv No"
              value={no}
              autoFocus
              disabled={dirty}
              onChange={(e) => setNo(e.target.value)}
            />
            <button type="submit" className="btn btn--primary" disabled={busy || dirty || !no.trim()}>
              Find
            </button>
          </form>

          {!t ? (
            <p className="muted">Type the Ref no (STK… or DLR…) or the Inv No and press Find.</p>
          ) : (
            <>
              <div className="work__head">
                <h2>
                  {t.refNo} · {t.invType}
                </h2>
                <span className={`work__state${head ? " is-changing" : ""}`}>
                  {head ? "Not updated yet" : out ? "Stock Out" : "Stock In"}
                </span>
              </div>
              <div className="work__four">
                <Field id="et-date" label="Date">
                  <input id="et-date" className="input" type="date" max={today()} disabled={busy} value={head ? head.date : ymd(t.at)} onChange={(e) => editHead({ date: e.target.value || today() })} />
                </Field>
                <Field id="et-invno" label="Inv No">
                  <input id="et-invno" className="input" maxLength={20} disabled={busy} value={head ? head.invRef : t.invRef} onChange={(e) => editHead({ invRef: e.target.value })} />
                </Field>
                <Field id="et-supplier" label="Supplier">
                  <input id="et-supplier" className="input" maxLength={120} disabled={busy} value={head ? head.supplier : t.supplier} onChange={(e) => editHead({ supplier: e.target.value })} />
                </Field>
                <Field id="et-reason" label="Reason">
                  <input id="et-reason" className="input" maxLength={200} disabled={busy} value={head ? head.reason : t.reason} onChange={(e) => editHead({ reason: e.target.value })} />
                </Field>
              </div>
              {head && (
                <div className="work__bar">
                  <button type="button" className="btn btn--primary" disabled={busy} onClick={() => setAsk("header")}>
                    Update Header
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => {
                      setHead(null);
                      mark(false);
                    }}
                  >
                    Cancel Header
                  </button>
                </div>
              )}

              <div className="work__list work__list--dense">
                <table className="table table--click" aria-label="Transfer items">
                  <thead>
                    <tr>
                      <th>Stock Code</th>
                      <th>Description</th>
                      <th>Um</th>
                      <th className="num">Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.lines.map((l) => (
                      <tr
                        key={l.id}
                        tabIndex={0}
                        title="Click to change or delete it"
                        onClick={() => {
                          if (head) return setError({ kind: "invalid", message: "Press Update Header or Cancel Header first." });
                          setError(null);
                          setLineError(null);
                          setPicked(l);
                          setQty(String(l.qty));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !head) {
                            setPicked(l);
                            setQty(String(l.qty));
                          }
                        }}
                      >
                        <td>{l.sku}</td>
                        <td className="work__name strong">{l.name}</td>
                        <td>{l.unit}</td>
                        <td className="num strong">{showQty(l.qty)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted work__count">Click an item to change its Qty or delete it.</p>
            </>
          )}
        </div>

        <div className="work__foot">
          <WorkSay error={error} done={done} />
          <div className="work__bar">
            {t && !head && (
              <button type="button" className="btn btn--danger-quiet" disabled={busy} onClick={() => setAsk("deleteAll")}>
                Delete All
              </button>
            )}
            <button type="button" className="btn btn--ghost work__close" onClick={() => (dirty ? setAsk("exit") : onExit())}>
              Exit
            </button>
          </div>
        </div>
      </div>

      {picked && !ask && !busy && (
        <Modal title={picked.name} onClose={closeLine}>
          <form
            className="lineedit"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              askUpdate();
            }}
          >
            <p className="muted lineedit__all">
              {picked.sku} · {picked.unit}
            </p>
            <div className="lineedit__all">
              <Field id={out ? "et-out" : "et-in"} label={out ? "Qty Out" : "Qty In"}>
                <input id={out ? "et-out" : "et-in"} className="input num" inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} value={qty} onChange={(e) => editLine(e.target.value)} />
              </Field>
            </div>
            {lineError && (
              <p className="field__error lineedit__all" role="alert">
                {lineError}
              </p>
            )}
            <div className="dialog__actions lineedit__all">
              <button type="button" className="btn btn--danger-quiet dialog__remove" onClick={() => setAsk("deleteItem")}>
                Delete Item
              </button>
              <button type="button" className="btn" onClick={closeLine}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary">
                Update
              </button>
            </div>
          </form>
        </Modal>
      )}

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
