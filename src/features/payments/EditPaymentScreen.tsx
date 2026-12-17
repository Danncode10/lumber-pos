import { useCallback, useEffect, useState } from "react";
import { paidApi, type Party, type PaidRow, type PayMode } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { WorkSay } from "../../components/Work";
import { amount } from "../billing/format";
import { BankSelect } from "./BankSelect";

const PAGE = 50;

const plain = (cents: number) => amount(cents).replace("₱", "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH");
function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** The day picked, keeping the saved time when the day didn't change. */
const msOf = (value: string, before: number | null) =>
  before !== null && value === ymd(before) ? before : Math.min(new Date(`${value}T12:00:00`).getTime(), Date.now());

type Form = { date: string; mode: PayMode; bank: string; checkNo: string; checkDate: string; orNo: string; amount: string };

function formOf(r: PaidRow): Form {
  return {
    date: ymd(r.paidAt),
    mode: r.mode === "Check" ? "Check" : "Cash",
    bank: r.bank,
    checkNo: r.checkNo,
    checkDate: r.checkDate ? ymd(r.checkDate) : ymd(r.paidAt),
    orNo: r.orNo,
    amount: (r.amountCents / 100).toFixed(2),
  };
}

/**
 * Transaction → Edit/Delete Payment ▸ Customer / Supplier (modern look): find a saved payment by name, invoice, OR or
 * check number; click a row to change its amount, date, Cash/Check, bank or OR Number, or delete it so the invoice goes
 * back to unpaid.
 */
export function EditPaymentScreen({ party, onExit, onDirty }: { party: Party; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const who = party === "customer" ? "Customer" : "Supplier";
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<PaidRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [listError, setListError] = useState<AppError | null>(null);
  const [picked, setPicked] = useState<PaidRow | null>(null);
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
      const page = await paidApi.list(party, query, offset, PAGE);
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

  const pick = (r: PaidRow) => {
    if (editing) return setError({ kind: "invalid", message: "Press Update to keep the change, or Cancel, before going to another one." });
    setPicked(r);
    setForm(formOf(r));
    setError(null);
    setDone(null);
  };

  const cancel = () => {
    setEditing(false);
    setForm(picked ? formOf(picked) : null);
    setError(null);
  };

  /** Typing in a picked one's boxes starts the change: no Edit first. */
  const set = (patch: Partial<Form>) => {
    setForm((f) => (f ? { ...f, ...patch } : f));
    setEditing(true);
    setDone(null);
    setError(null);
  };

  const tryUpdate = () => {
    if (!form || !picked) return;
    const cents = toCents(form.amount);
    const invalid = (message: string) => setError({ kind: "invalid", message });
    if (cents === null || cents <= 0) return invalid("Type the Amount.");
    if (cents > picked.maxCents) return invalid(`The Amount ${amount(cents)} is more than INV REF NO ${picked.invRef}'s balance (${amount(picked.maxCents)}).`);
    if (form.mode === "Check" && !form.bank) return invalid("Choose the Bank of the check.");
    if (form.mode === "Check" && !form.checkNo.trim()) return invalid("Type the Check Number.");
    setError(null);
    setAsk("update");
  };

  const update = async () => {
    setAsk(null);
    if (!form || !picked) return;
    setBusy(true);
    try {
      const after = await paidApi.update(party, {
        lineId: picked.lineId,
        paidAt: msOf(form.date, picked.paidAt),
        mode: form.mode,
        bank: form.mode === "Check" ? form.bank : "",
        checkNo: form.mode === "Check" ? form.checkNo : "",
        checkDate: form.mode === "Check" ? msOf(form.checkDate, picked.checkDate) : null,
        orNo: form.orNo,
        amountCents: toCents(form.amount) ?? 0,
      });
      setEditing(false);
      setPicked(after);
      setForm(formOf(after));
      setDone("Successfully Updated");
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
      await paidApi.delete(party, picked.lineId);
      setPicked(null);
      setForm(null);
      setDone(`Successfully Deleted: INV REF NO ${picked.invRef} has its ${amount(picked.amountCents)} to pay again.`);
      await load();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const check = form?.mode === "Check";

  return (
    <section className="page--desk" aria-labelledby="edpay-title">
      <h1 id="edpay-title" className="sr-only">
        Edit / Delete {who} Payment
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--stack">
          <div className="work__pane">
            <div className="work__find">
              <label htmlFor="edpay-find" className="label">
                Search
              </label>
              <input id="edpay-find" className="input" type="search" placeholder={`${who}, Inv. no, OR or Check No.`} value={query} disabled={editing} onChange={(e) => setQuery(e.target.value)} autoFocus />
              <Pager offset={offset} limit={PAGE} total={total} onPage={setOffset} label="Payment pages" />
            </div>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label={`${who} payments`}>
                <thead>
                  <tr>
                    <th>Trandate</th>
                    <th>Inv. no</th>
                    <th>{who}</th>
                    <th className="num">Amount</th>
                    <th>M O P</th>
                    <th>Bank Name</th>
                    <th>Check No.</th>
                    <th>Check Date</th>
                    <th>Orno</th>
                    <th>Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {rows === null && !listError && (
                    <tr>
                      <td colSpan={10} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {rows?.length === 0 && (
                    <tr>
                      <td colSpan={10} className="muted">
                        {query ? `No payment matches "${query}".` : `No payments yet (Transaction → Payment ▸ ${who}).`}
                      </td>
                    </tr>
                  )}
                  {rows?.map((r) => (
                    <tr
                      key={r.lineId}
                      tabIndex={0}
                      className={picked?.lineId === r.lineId ? "is-pick" : undefined}
                      aria-selected={picked?.lineId === r.lineId}
                      onClick={() => pick(r)}
                      onKeyDown={(e) => e.key === "Enter" && pick(r)}
                    >
                      <td>{day(r.paidAt)}</td>
                      <td className="strong">{r.invRef}</td>
                      <td className="work__name">{r.partyName}</td>
                      <td className="num strong">{plain(r.amountCents)}</td>
                      <td>{r.mode}</td>
                      <td>{r.bank}</td>
                      <td>{r.checkNo}</td>
                      <td>{r.checkDate ? day(r.checkDate) : ""}</td>
                      <td>{r.orNo}</td>
                      <td>{r.remarks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {listError && <ErrorBanner error={listError} onRetry={load} />}
          </div>

          <div className="work__pane">
            {!picked || !form ? (
              <p className="muted">Click a payment in the list above to fix or delete it.</p>
            ) : (
              <>
                <div className="work__head">
                  <h2>
                    Inv. {picked.invRef} · {picked.partyName}
                  </h2>
                  <span className={`work__state${editing ? " is-changing" : ""}`}>
                    {editing ? "Not updated yet" : `Payment ID ${picked.paymentId}`}
                  </span>
                </div>
                <p className="muted pay__note">
                  Trandate, Mode, Bank, Check and O.R. No. change every invoice of Payment ID {picked.paymentId}.
                </p>
                <div className="work__four">
                  <Field id="edpay-date" label="Trandate">
                    <input id="edpay-date" className="input" type="date" max={today()} disabled={busy} value={form.date} onChange={(e) => set({ date: e.target.value || today() })} />
                  </Field>
                  <Field id="edpay-amount" label="Amount" hint={`Max ${amount(picked.maxCents)}`}>
                    <input id="edpay-amount" className="input num" inputMode="decimal" disabled={busy} value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
                  </Field>
                  <div className="field">
                    <span id="edpay-mode" className="label">
                      Mode of Payment
                    </span>
                    <div className="segmented" role="radiogroup" aria-labelledby="edpay-mode">
                      {(["Cash", "Check"] as const).map((m) => (
                        <label key={m} className={`segmented__item segmented__item--radio${form.mode === m ? " is-on" : ""}`}>
                          <input type="radio" name="edpay-mode" disabled={busy} checked={form.mode === m} onChange={() => set({ mode: m })} />
                          {m}
                        </label>
                      ))}
                    </div>
                  </div>
                  <Field id="edpay-or" label="O.R. No.">
                    <input id="edpay-or" className="input" maxLength={20} disabled={busy} value={form.orNo} onChange={(e) => set({ orNo: e.target.value })} />
                  </Field>
                </div>
                <div className="work__three">
                  <Field id="edpay-bank" label="Bank Name">
                    <BankSelect id="edpay-bank" party={party} value={check ? form.bank : ""} disabled={busy || !check} offText="Check only" mayAdd onPick={(bank) => set({ bank })} />
                  </Field>
                  <Field id="edpay-checkno" label="Check number">
                    <input id="edpay-checkno" className="input" maxLength={30} disabled={busy || !check} placeholder={check ? "" : "Check only"} value={check ? form.checkNo : ""} onChange={(e) => set({ checkNo: e.target.value })} />
                  </Field>
                  <Field id="edpay-checkdate" label="Check Date" hint={check && form.checkDate > form.date ? "PDC (post-dated)" : undefined}>
                    <input id="edpay-checkdate" className="input" type="date" disabled={busy || !check} value={check ? form.checkDate : ""} onChange={(e) => set({ checkDate: e.target.value || today() })} />
                  </Field>
                </div>
              </>
            )}
            <WorkSay error={error} done={done} />
            <div className="work__bar">
              {editing && (
                <>
                  <button type="button" className="btn btn--primary" disabled={busy} onClick={tryUpdate}>
                    {busy ? "Updating…" : "Update"}
                  </button>
                  <button type="button" className="btn" disabled={busy} onClick={cancel}>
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
        <Modal title={`Update ${who} Payment Entry`} onClose={() => setAsk(null)}>
          <p>Are you sure you want to Update this {who} Payment Entry?</p>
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
        <Modal title={`Delete ${who} Payment Entry`} onClose={() => setAsk(null)}>
          <p>Are you sure you want to Delete this {who} Payment Entry?</p>
          <p className="muted">
            {amount(picked.amountCents)} on INV REF NO {picked.invRef} ({picked.partyName}) goes back to unpaid.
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
