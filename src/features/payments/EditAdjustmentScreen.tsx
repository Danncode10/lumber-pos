import { useCallback, useEffect, useState } from "react";
import { adjustmentsApi, type AdjKind, type Adjustment, type Party } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { WorkSay } from "../../components/Work";
import { amount } from "../billing/format";

const PAGE = 50;
const plain = (cents: number) => amount(cents).replace("₱", "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH");
function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const TYPE: Record<AdjKind, string> = { plus: "Plus (owes more)", minus: "Less (owes less)" };

type Form = { date: string; refNo: string; description: string; money: string; kind: AdjKind };
const formOf = (a: Adjustment): Form => ({ date: ymd(a.at), refNo: a.refNo, description: a.description, money: (a.amountCents / 100).toFixed(2), kind: a.kind });

/**
 * Transaction → Payment Adjustment ▸ Customer / Supplier ▸ Edit/Delete (modern look): find a saved adjustment, click a
 * row to edit its Date, Ref Inv No., Description, Amount or Less/Plus type, or delete it.
 */
export function EditAdjustmentScreen({ party, onExit, onDirty }: { party: Party; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const who = party === "customer" ? "Customer" : "Supplier";
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Adjustment[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [listError, setListError] = useState<AppError | null>(null);
  const [picked, setPicked] = useState<Adjustment | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState<"update" | "delete" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => onDirty?.(editing), [editing, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const load = useCallback(async () => {
    try {
      const page = await adjustmentsApi.list(party, query, offset, PAGE);
      setRows(page.items);
      setTotal(page.total);
      setListError(null);
    } catch (e) {
      setListError(e as AppError);
    }
  }, [party, query, offset]);
  useEffect(() => setOffset(0), [query]);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [load]);

  const pick = (a: Adjustment) => {
    if (editing) return setError({ kind: "invalid", message: "Press Update to keep the change, or Cancel, before going to another one." });
    setPicked(a);
    setForm(formOf(a));
    setError(null);
    setDone(null);
  };
  const set = (patch: Partial<Form>) => {
    setForm((f) => (f ? { ...f, ...patch } : f));
    setEditing(true);
    setDone(null);
    setError(null);
  };

  const tryUpdate = () => {
    if (!form) return;
    const cents = toCents(form.money);
    if (!form.refNo.trim()) return setError({ kind: "invalid", message: "Type the Ref Inv No." });
    if (cents === null || cents <= 0) return setError({ kind: "invalid", message: "Type the Adjust amount." });
    setError(null);
    setAsk("update");
  };

  const update = async () => {
    setAsk(null);
    if (!form || !picked) return;
    setBusy(true);
    try {
      const after = await adjustmentsApi.update(picked.id, {
        party,
        partyId: picked.partyId,
        kind: form.kind,
        at: form.date === ymd(picked.at) ? picked.at : Math.min(new Date(`${form.date}T12:00:00`).getTime(), Date.now()),
        refNo: form.refNo,
        description: form.description,
        amountCents: toCents(form.money) ?? 0,
      });
      setEditing(false);
      setPicked(after);
      setForm(formOf(after));
      setDone("Successfully Update");
      await load();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setAsk(null);
    if (!picked) return;
    setBusy(true);
    try {
      await adjustmentsApi.delete(party, picked.id);
      setPicked(null);
      setForm(null);
      setDone("Successfully Deleted");
      await load();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page--desk" aria-labelledby="edadj-title">
      <h1 id="edadj-title" className="sr-only">
        Edit / Delete Adjust Payment Less / Plus for {who}
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--stack">
          <div className="work__pane">
            <div className="work__find">
              <label htmlFor="edadj-find" className="label">
                Search
              </label>
              <input id="edadj-find" className="input" type="search" placeholder={`${who}, Inv. no or Description`} value={query} disabled={editing} onChange={(e) => setQuery(e.target.value)} autoFocus />
              <Pager offset={offset} limit={PAGE} total={total} onPage={setOffset} label="Adjustment pages" />
            </div>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label={`${who} adjustments`}>
                <thead>
                  <tr>
                    <th>Trandate</th>
                    <th>Inv. no</th>
                    <th>{who}</th>
                    <th className="num">Amount</th>
                    <th>Reason</th>
                    <th>Adjust Type</th>
                  </tr>
                </thead>
                <tbody>
                  {rows === null && !listError && (
                    <tr>
                      <td colSpan={6} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {rows?.length === 0 && (
                    <tr>
                      <td colSpan={6} className="muted">
                        {query ? `No adjustment matches "${query}".` : "No adjustments yet (Adjustment + or Adjustment -)."}
                      </td>
                    </tr>
                  )}
                  {rows?.map((a) => (
                    <tr
                      key={a.id}
                      tabIndex={0}
                      className={picked?.id === a.id ? "is-pick" : undefined}
                      aria-selected={picked?.id === a.id}
                      onClick={() => pick(a)}
                      onKeyDown={(e) => e.key === "Enter" && pick(a)}
                    >
                      <td>{day(a.at)}</td>
                      <td className="strong">{a.refNo}</td>
                      <td className="work__name">{a.partyName}</td>
                      <td className="num strong">{plain(a.amountCents)}</td>
                      <td>{a.description}</td>
                      <td>{TYPE[a.kind]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {listError && <ErrorBanner error={listError} onRetry={load} />}
          </div>

          <div className="work__pane">
            {!picked || !form ? (
              <p className="muted">Click an adjustment in the list above to fix or delete it.</p>
            ) : (
              <>
                <div className="work__head">
                  <h2>
                    {picked.partyName} · Inv No. {picked.refNo}
                  </h2>
                  <span className={`work__state${editing ? " is-changing" : ""}`}>{editing ? "Not updated yet" : "Saved adjustment"}</span>
                </div>
                <div className="work__four">
                  <Field id="edadj-date" label="Date">
                    <input id="edadj-date" className="input" type="date" max={today()} disabled={busy} value={form.date} onChange={(e) => set({ date: e.target.value || today() })} />
                  </Field>
                  <Field id="edadj-ref" label="Ref Inv No.">
                    <input id="edadj-ref" className="input" maxLength={20} disabled={busy} value={form.refNo} onChange={(e) => set({ refNo: e.target.value })} />
                  </Field>
                  <Field id="edadj-amount" label="Adjust">
                    <input id="edadj-amount" className="input num" inputMode="decimal" disabled={busy} value={form.money} onChange={(e) => set({ money: e.target.value })} />
                  </Field>
                  <div className="field">
                    <span id="edadj-type" className="label">
                      Adjust Type
                    </span>
                    <div className="segmented" role="radiogroup" aria-labelledby="edadj-type">
                      {(
                        [
                          ["minus", "Less"],
                          ["plus", "Plus"],
                        ] as const
                      ).map(([k, label]) => (
                        <label key={k} className={`segmented__item segmented__item--radio${form.kind === k ? " is-on" : ""}`}>
                          <input type="radio" name="edadj-type" disabled={busy} checked={form.kind === k} onChange={() => set({ kind: k })} />
                          {label}
                        </label>
                      ))}
                    </div>
                    <p className="field__hint">{form.kind === "plus" ? "Adds to balance" : "Takes off balance"}</p>
                  </div>
                </div>
                <Field id="edadj-desc" label="Reason (Description)">
                  <input id="edadj-desc" className="input" maxLength={120} disabled={busy} value={form.description} onChange={(e) => set({ description: e.target.value })} />
                </Field>
              </>
            )}
            <WorkSay error={error} done={done} />
            <div className="work__bar">
              {editing && (
                <>
                  <button type="button" className="btn btn--primary" disabled={busy} onClick={tryUpdate}>
                    Update
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => {
                      setEditing(false);
                      setForm(picked ? formOf(picked) : null);
                      setError(null);
                    }}
                  >
                    Cancel
                  </button>
                </>
              )}
              {picked && !editing && (
                <button type="button" className="btn btn--danger-quiet" disabled={busy} onClick={() => setAsk("delete")}>
                  Delete
                </button>
              )}
              <button type="button" className="btn btn--ghost work__close" onClick={() => (editing ? setAsk("exit") : onExit())}>
                Exit
              </button>
            </div>
          </div>
        </div>
      </div>

      {ask === "update" && (
        <Modal title="Update Adjustment" onClose={() => setAsk(null)}>
          <p>Are you sure you want to Update this Entry?</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--primary" onClick={() => void update()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {ask === "delete" && picked && (
        <Modal title="Delete Adjustment" onClose={() => setAsk(null)}>
          <p>Are you sure you want to Delete this Entry?</p>
          <p className="muted">
            {TYPE[picked.kind]} {amount(picked.amountCents)}, Inv No. {picked.refNo} ({picked.partyName}).
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--danger" onClick={() => void remove()}>
              Yes, delete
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
