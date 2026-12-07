import { useCallback, useEffect, useState } from "react";
import { paidApi, setupListsApi, type Party, type PaidRow, type PayMode } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";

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
 * Transaction → Edit/Delete Payment ▸ Customer / Supplier, like the old `edpymnt1` / `edpymnts`: every invoice paid
 * in a grid (Trandate, Inv. no, Customer, Amount, M O P, Bank Name, Check No., Check Date, Orno, Remarks) with a
 * Search box; click one → its boxes below; Edit → Update, or Delete; Cancel, Exit.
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
  const [banks, setBanks] = useState<string[]>([]);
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
  useEffect(() => {
    setupListsApi
      .list(party === "customer" ? "bank_customer" : "bank_supplier", "", 0, 200)
      .then((p) => setBanks(p.items.map((b) => b.name)))
      .catch(() => setBanks([]));
  }, [party]);

  const pick = (r: PaidRow) => {
    if (editing) return;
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

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const tryUpdate = () => {
    if (!form || !picked) return;
    const cents = toCents(form.amount);
    const invalid = (message: string) => setError({ kind: "invalid", message });
    if (cents === null || cents <= 0) return invalid("Type the Amount.");
    if (cents > picked.maxCents) return invalid(`The Amount ${amount(cents)} is more than INV REF NO ${picked.invRef}'s balance (${amount(picked.maxCents)}).`);
    if (form.mode === "Check" && !form.bank) return invalid("Choose the Bank of the check.");
    if (form.mode === "Check" && !form.checkNo.trim()) return invalid("Type the Check Number.");
    if (party === "customer" && !form.orNo.trim()) return invalid("Type the OR Number (the receipt given to the customer).");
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

  const off = !editing || busy;
  const check = form?.mode === "Check";

  return (
    <section className="entry" aria-labelledby="edpay-title">
      <h1 id="edpay-title" className="entry__title">
        Edit / Delete {who} Payment
      </h1>
      <div className="edpay__search">
        <label htmlFor="edpay-find">Search</label>
        <input id="edpay-find" className="input" placeholder={`${who}, Inv. no, OR or Check No.`} value={query} disabled={editing} onChange={(e) => setQuery(e.target.value)} autoFocus />
      </div>
      <div className="edpay__grid">
        <table className="billgrid" aria-label={`${who} payments`}>
          <thead>
            <tr>
              <th>Trandate</th>
              <th>Inv. no</th>
              <th className="billgrid__desc">{who}</th>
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
                <td colSpan={10} className="billgrid__plain">
                  Loading…
                </td>
              </tr>
            )}
            {rows?.length === 0 && (
              <tr>
                <td colSpan={10} className="billgrid__plain">
                  {query ? `No payment matches "${query}".` : `No payments yet (Transaction → Payment ▸ ${who}).`}
                </td>
              </tr>
            )}
            {rows?.map((r) => (
              <tr key={r.lineId} className={picked?.lineId === r.lineId ? "is-pick" : undefined} aria-selected={picked?.lineId === r.lineId} onClick={() => pick(r)}>
                <td>{day(r.paidAt)}</td>
                <td>{r.invRef}</td>
                <td className="billgrid__desc">{r.partyName}</td>
                <td className="num">{plain(r.amountCents)}</td>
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
      {total > PAGE && (
        <p className="billing__more muted">
          {offset + 1}–{Math.min(offset + PAGE, total)} of {total.toLocaleString("en-PH")}{" "}
          <button type="button" className="btn btn--link" disabled={offset === 0 || editing} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
            ‹ Newer
          </button>{" "}
          <button type="button" className="btn btn--link" disabled={offset + PAGE >= total || editing} onClick={() => setOffset(offset + PAGE)}>
            Older ›
          </button>
        </p>
      )}

      <div className="edpay__boxes">
        <label htmlFor="edpay-date">Trandate</label>
        <label htmlFor="edpay-inv">Inv. No.</label>
        <label htmlFor="edpay-name">{who}'s Name</label>
        <label htmlFor="edpay-amount">Amount</label>
        <input id="edpay-date" className="input" type="date" max={today()} disabled={off} value={form?.date ?? ""} onChange={(e) => set({ date: e.target.value || today() })} />
        <input id="edpay-inv" className="input" readOnly tabIndex={-1} value={picked?.invRef ?? ""} />
        <input id="edpay-name" className="input" readOnly tabIndex={-1} value={picked?.partyName ?? ""} />
        <input id="edpay-amount" className="input num" inputMode="decimal" disabled={off} value={form?.amount ?? ""} onChange={(e) => set({ amount: e.target.value })} />
        <label htmlFor="edpay-mode">Mode of Payment</label>
        <label htmlFor="edpay-bank">Bank Name</label>
        <label htmlFor="edpay-checkno">Check number</label>
        <label htmlFor="edpay-checkdate">Check Date</label>
        <select id="edpay-mode" className="input" disabled={off} value={form?.mode ?? ""} onChange={(e) => set({ mode: e.target.value as PayMode })}>
          {!form && <option value="" />}
          <option value="Cash">Cash</option>
          <option value="Check">Check</option>
        </select>
        <select id="edpay-bank" className="input" disabled={off || !check} value={check ? form?.bank ?? "" : ""} onChange={(e) => set({ bank: e.target.value })}>
          <option value="" />
          {[...new Set([...(form?.bank ? [form.bank] : []), ...banks])].map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <input id="edpay-checkno" className="input" maxLength={30} disabled={off || !check} value={check ? form?.checkNo ?? "" : ""} onChange={(e) => set({ checkNo: e.target.value })} />
        <input id="edpay-checkdate" className="input" type="date" disabled={off || !check} value={check ? form?.checkDate ?? "" : ""} onChange={(e) => set({ checkDate: e.target.value || today() })} />
        <label htmlFor="edpay-or">O.R. No.</label>
        <span className="edpay__wide muted">{picked && editing ? `Trandate, Mode, Bank, Check and O.R. No. change every invoice of Payment ID ${picked.paymentId}.` : ""}</span>
        <input id="edpay-or" className="input" maxLength={20} disabled={off} value={form?.orNo ?? ""} onChange={(e) => set({ orNo: e.target.value })} />
      </div>

      {error && <ErrorBanner error={error} />}
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}
      <div className="entry__buttons">
        <button type="button" className="btn" disabled={!picked || editing || busy} onClick={() => { setEditing(true); setDone(null); }}>
          Edit
        </button>
        <button type="button" className="btn" disabled={!editing || busy} onClick={cancel}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" disabled={!editing || busy} onClick={tryUpdate}>
          {busy && editing ? "Updating…" : "Update"}
        </button>
        <button type="button" className="btn btn--danger" disabled={!picked || editing || busy} onClick={() => setAsk("delete")}>
          Delete
        </button>
        <button type="button" className="btn" onClick={() => (editing ? setAsk("exit") : onExit())}>
          Exit
        </button>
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
