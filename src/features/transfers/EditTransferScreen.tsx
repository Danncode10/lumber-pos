import { useCallback, useEffect, useState, type ReactNode } from "react";
import { transfersApi, type Transfer, type TransferDirection, type TransferItem, type TransferRow } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { qty as showQty, today } from "../../lib/format";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { RowEdit } from "../../components/RowEdit";
import { WorkSay } from "../../components/Work";

const PAGE = 50;
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH");
function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Head = { date: string; invRef: string; reason: string; supplier: string };
type Ask = "update" | "deleteItem" | "deleteAll" | "header" | "exit";

/**
 * Saved Stock Transfers (two-pane desk): pick a saved transfer from the searchable list on the left (newest first)
 * or type a Ref no (DLR… / STK…) and press Enter; on the right, click an item to change its Qty or delete it,
 * edit Date / Inv No / Reason / Supplier, or Delete All.
 */
export function EditTransferScreen({
  direction,
  onExit,
  onDirty,
  topBar,
}: {
  direction?: TransferDirection | undefined;
  onExit: () => void;
  onDirty?: ((dirty: boolean) => void) | undefined;
  topBar?: ReactNode;
}) {
  const [no, setNo] = useState("");
  const [rows, setRows] = useState<TransferRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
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

  const loadList = useCallback(async () => {
    try {
      const page = await transfersApi.list(direction ?? null, no, offset, PAGE);
      setRows(page.items);
      setTotal(page.total);
    } catch (e) {
      setError(e as AppError);
      setRows([]);
    }
  }, [direction, no, offset]);
  useEffect(() => setOffset(0), [no, direction]);
  useEffect(() => {
    const timer = setTimeout(() => void loadList(), no ? 160 : 0);
    return () => clearTimeout(timer);
  }, [loadList, no]);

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

  const openRef = (ref: string) => {
    if (dirty) return setError({ kind: "invalid", message: "Press Update Header or Cancel Header first." });
    void run(async () => {
      setDone(null);
      show(await transfersApi.find(ref));
    });
  };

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
    <section className="page--desk" aria-labelledby="edtr-title">
      <h1 id="edtr-title" className="sr-only">
        Edit Delete Stock Transfer
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk work__body--pay">
          <div className="work__pane">
            {topBar}
            <form
              className="work__find"
              onSubmit={(e) => {
                e.preventDefault();
                if (no.trim() && !busy && !dirty) openRef(no);
              }}
            >
              <label htmlFor="et-no" className="label">
                Find
              </label>
              <input
                id="et-no"
                className="input"
                type="search"
                placeholder="REF. NO (DLR… / STK…), Inv No, item or reason…"
                value={no}
                autoFocus
                disabled={dirty}
                onChange={(e) => setNo(e.target.value)}
              />
            </form>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label="Saved transfers">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>REF. NO</th>
                    {!direction && <th>In / Out</th>}
                    <th>Inv No</th>
                    <th>Reason / Supplier</th>
                    <th className="num">Items</th>
                  </tr>
                </thead>
                <tbody>
                  {rows === null && (
                    <tr>
                      <td colSpan={direction ? 5 : 6} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {rows?.length === 0 && (
                    <tr>
                      <td colSpan={direction ? 5 : 6} className="muted">
                        {no ? `No saved transfer matches "${no}".` : "No saved transfers yet."}
                      </td>
                    </tr>
                  )}
                  {rows?.map((row) => (
                    <tr
                      key={row.id}
                      tabIndex={0}
                      className={t?.id === row.id ? "is-pick" : undefined}
                      aria-selected={t?.id === row.id}
                      onClick={() => openRef(row.refNo)}
                      onKeyDown={(e) => e.key === "Enter" && openRef(row.refNo)}
                    >
                      <td>{day(row.at)}</td>
                      <td className="strong">{row.refNo}</td>
                      {!direction && <td>{row.direction === "in" ? "Item In" : "Item Out"}</td>}
                      <td>{row.invRef || "—"}</td>
                      <td className="work__name">{row.reason || row.supplier || "—"}</td>
                      <td className="num">{row.itemCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager offset={offset} limit={PAGE} total={total} onPage={setOffset} label="Saved transfer pages" />
          </div>

          <div className="work__pane">
            {!t ? (
              <>
                <div className="work__head">
                  <h2>Edit/Delete Stock Transfer</h2>
                </div>
                <p className="muted pay__note">
                  Click any saved transfer on the left to fix a wrong Qty, edit its header, or delete it (Stock on Hand adjusts automatically).
                </p>
              </>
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
                          <td className="work__name strong rowedit__cell">
                            {l.name}
                            <RowEdit name={l.name} disabled={busy} />
                          </td>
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

            <div className="desk__end">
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
                  await loadList();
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
                  await loadList();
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
                  await loadList();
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
                  await loadList();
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
