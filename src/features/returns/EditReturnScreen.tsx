import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { AppError } from "../../lib/errors";
import { qty as showQty, toCents, today } from "../../lib/format";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { RowEdit } from "../../components/RowEdit";
import { WorkSay } from "../../components/Work";
import { amount } from "../billing/format";
import type { ReturnAdapter, Saved, SavedLine, SavedRow } from "./adapters";

const PAGE = 50;
const plain = (cents: number) => amount(cents).replace("₱", "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH");
function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Ask = "update" | "deleteItem" | "deleteAll" | "header" | "exit";

/**
 * Saved Sales Returns / Purchase Returns (two-pane desk): pick a saved return from the searchable list on the left
 * (newest first) or type a REF. NO and press Enter; on the right, click an item to fix its Qty / U-Price or delete
 * it, edit Date or Reason, or Delete All to undo the return.
 */
export function EditReturnScreen({
  adapter,
  onExit,
  onDirty,
  topBar,
}: {
  adapter: ReturnAdapter;
  onExit: () => void;
  onDirty?: ((dirty: boolean) => void) | undefined;
  topBar?: ReactNode;
}) {
  const [no, setNo] = useState("");
  const [rows, setRows] = useState<SavedRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [r, setR] = useState<Saved | null>(null);
  const [picked, setPicked] = useState<SavedLine | null>(null);
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [editingLine, setEditingLine] = useState(false);
  const [lineError, setLineError] = useState<string | null>(null);
  const [head, setHead] = useState<{ date: string; reason: string } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const dirty = editingLine || head !== null;

  const loadList = useCallback(async () => {
    try {
      const page = await adapter.list(no, offset, PAGE);
      setRows(page.items);
      setTotal(page.total);
    } catch (e) {
      setError(e as AppError);
      setRows([]);
    }
  }, [adapter, no, offset]);
  useEffect(() => setOffset(0), [no]);
  useEffect(() => {
    const t = setTimeout(() => void loadList(), no ? 160 : 0);
    return () => clearTimeout(t);
  }, [loadList, no]);

  const show = (next: Saved | null) => {
    setR(next);
    setPicked(null);
    setQty("");
    setPrice("");
    setEditingLine(false);
    setLineError(null);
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
      show(await adapter.find(ref));
    });
  };

  const editLine = (set: (v: string) => void, v: string) => {
    set(v);
    setEditingLine(true);
    setLineError(null);
    setDone(null);
    onDirty?.(true);
  };
  const editHead = (patch: Partial<{ date: string; reason: string }>) => {
    if (!r) return;
    setHead({ ...(head ?? { date: ymd(r.at), reason: r.reason }), ...patch });
    setDone(null);
    onDirty?.(true);
  };

  const askUpdate = () => {
    const q = Number(qty);
    const cents = toCents(price);
    if (!editingLine) return setLineError("Change the Qty or U-Price first.");
    if (!Number.isFinite(q) || q <= 0) return setLineError("Type a Qty more than 0.");
    if (cents === null || cents < 0) return setLineError("Type a Price of 0 or more.");
    setLineError(null);
    setAsk("update");
  };

  const newAmount = (() => {
    const q = Number(qty);
    const cents = toCents(price);
    return Number.isFinite(q) && cents !== null ? Math.round(q * cents) : null;
  })();

  const closeLine = () => {
    setPicked(null);
    setEditingLine(false);
    setLineError(null);
    onDirty?.(head !== null);
  };

  return (
    <section className="page--desk" aria-labelledby="edret-title">
      <h1 id="edret-title" className="sr-only">
        {adapter.editTitle}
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
              <label htmlFor="er-no" className="label">
                Find
              </label>
              <input
                id="er-no"
                className="input"
                type="search"
                placeholder={`REF. NO, Inv. Ref., ${adapter.partyLabel.toLowerCase()}, item or reason…`}
                value={no}
                autoFocus
                disabled={dirty}
                onChange={(e) => setNo(e.target.value)}
              />
            </form>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label={`Saved ${adapter.title.toLowerCase()}s`}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>REF. NO</th>
                    <th>Inv. Ref.</th>
                    <th>{adapter.partyLabel}</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows === null && (
                    <tr>
                      <td colSpan={5} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {rows?.length === 0 && (
                    <tr>
                      <td colSpan={5} className="muted">
                        {no ? `No saved return matches "${no}".` : `No saved ${adapter.title.toLowerCase()}s yet.`}
                      </td>
                    </tr>
                  )}
                  {rows?.map((row) => (
                    <tr
                      key={row.id}
                      tabIndex={0}
                      className={r?.id === row.id ? "is-pick" : undefined}
                      aria-selected={r?.id === row.id}
                      onClick={() => openRef(row.refNo)}
                      onKeyDown={(e) => e.key === "Enter" && openRef(row.refNo)}
                    >
                      <td>{day(row.at)}</td>
                      <td className="strong">{row.refNo}</td>
                      <td>{row.invRef}</td>
                      <td className="work__name">{row.party || "Walk-in"}</td>
                      <td className="num strong">{plain(row.totalCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager offset={offset} limit={PAGE} total={total} onPage={setOffset} label="Saved return pages" />
          </div>

          <div className="work__pane">
            {!r ? (
              <>
                <div className="work__head">
                  <h2>Edit/Delete {adapter.title}</h2>
                </div>
                <p className="muted pay__note">
                  Click any saved return on the left to fix a wrong Qty or price, edit its date/reason, or delete it (stock and balance adjust automatically).
                </p>
              </>
            ) : (
              <>
                <div className="work__head">
                  <h2>
                    {r.refNo} · Inv. {r.invRef} · {r.party}
                  </h2>
                  <span className={`work__state${head ? " is-changing" : ""}`}>{head ? "Not updated yet" : `Total ${amount(r.totalCents)}`}</span>
                </div>
                <div className="work__three">
                  <Field id="er-date" label="Date">
                    <input id="er-date" className="input" type="date" max={today()} disabled={busy} value={head ? head.date : ymd(r.at)} onChange={(e) => editHead({ date: e.target.value || today() })} />
                  </Field>
                  <div className="work__span2">
                    <Field id="er-reason" label="Reason">
                      <input id="er-reason" className="input" maxLength={200} disabled={busy} value={head ? head.reason : r.reason} onChange={(e) => editHead({ reason: e.target.value })} />
                    </Field>
                  </div>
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
                        onDirty?.(false);
                      }}
                    >
                      Cancel Header
                    </button>
                  </div>
                )}

                <div className="work__list work__list--dense">
                  <table className="table table--click" aria-label="Returned items">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Description</th>
                        <th className="num">Qty</th>
                        <th className="num">S-Price</th>
                        <th className="num">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.lines.map((l) => (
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
                            setPrice((l.priceCents / 100).toFixed(2));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !head) {
                              setPicked(l);
                              setQty(String(l.qty));
                              setPrice((l.priceCents / 100).toFixed(2));
                            }
                          }}
                        >
                          <td>{l.sku}</td>
                          <td className="work__name strong rowedit__cell">
                            {l.name}
                            <RowEdit name={l.name} disabled={busy} />
                          </td>
                          <td className="num">
                            {showQty(l.qty)} {l.unit}
                          </td>
                          <td className="num">{plain(l.priceCents)}</td>
                          <td className="num strong">{plain(l.amountCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted work__count">Click an item to change its Qty or price, or delete it.</p>
              </>
            )}

            <div className="desk__end">
              <WorkSay error={error} done={done} />
              <div className="work__bar">
                {r && !head && (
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
            <Field id="er-qty" label="Qty">
              <input id="er-qty" className="input num" inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} value={qty} onChange={(e) => editLine(setQty, e.target.value)} />
            </Field>
            <Field id="er-price" label="U-Price">
              <input id="er-price" className="input num" inputMode="decimal" onFocus={(e) => e.target.select()} value={price} onChange={(e) => editLine(setPrice, e.target.value)} />
            </Field>
            <div className="field">
              <span className="label">Amount</span>
              <output className="field__text num strong" aria-label="Amount">
                {newAmount !== null && newAmount >= 0 ? plain(newAmount) : "—"}
              </output>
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
                  await loadList();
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
                  await loadList();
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
