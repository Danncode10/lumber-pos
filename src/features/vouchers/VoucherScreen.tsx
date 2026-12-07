import { useCallback, useEffect, useState } from "react";
import type { AppError } from "../../lib/errors";
import { setupListsApi, vouchersApi, type ListRow } from "../../lib/api";
import { toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";

const MAX_PARTICULARS = 254;
type Mode = "Cash" | "Check";
type Form = { date: string; refNo: string; expenseFor: string; receivedBy: string; amount: string; mode: Mode; checkNo: string; checkDate: string; bank: string; particulars: string };
const blank = (): Form => ({ date: today(), refNo: "", expenseFor: "", receivedBy: "", amount: "", mode: "Cash", checkNo: "", checkDate: today(), bank: "", particulars: "" });
const ms = (ymd: string) => Math.min(new Date(`${ymd}T12:00:00`).getTime(), Date.now());

/**
 * Transaction → Expense Entry (their **Voucher**, `cshvoucher1`): New → Transaction Date, Ref. no., Expense for,
 * Received by, Amount, M O P (Check: Check no., Check Date, Bank), Particulars (max 254) → Save ("Save this
 * Voucher?" → "Successfully Save"). Cancel clears, Exit closes. The voucher is saved as an expense.
 */
export function VoucherScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [lists, setLists] = useState<{ expense: ListRow[]; banks: ListRow[]; names: string[] } | null>(null);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [ask, setAsk] = useState<"save" | "cancel" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoadError(null);
    Promise.all([setupListsApi.list("expense", "", 0, 500), setupListsApi.list("bank_supplier", "", 0, 200), vouchersApi.receivedNames()])
      .then(([e, b, names]) => setLists({ expense: e.items, banks: b.items, names }))
      .catch((e) => setLoadError(e as AppError));
  }, []);
  useEffect(() => load(), [load]);

  const dirty = form !== null && JSON.stringify({ ...form, date: "" }) !== JSON.stringify({ ...blank(), date: "" });
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const cents = form ? toCents(form.amount) : null;

  const start = () => {
    setForm(blank());
    setError(null);
    setSaved(null);
  };
  const stop = () => {
    setForm(null);
    setAsk(null);
    setError(null);
  };

  const trySave = () => {
    if (!form) return;
    const missing = !form.refNo.trim()
      ? "Type the Ref. no. of the voucher."
      : !form.expenseFor
        ? "Choose what the expense is for (Expense for)."
        : !form.receivedBy.trim()
          ? "Type who received the money (Received by)."
          : cents === null || cents <= 0
            ? "Type the Amount (more than ₱0)."
            : form.mode === "Check" && !form.checkNo.trim()
              ? "Type the Check no."
              : null;
    if (missing) return setError({ kind: "invalid", message: missing });
    setError(null);
    setAsk("save");
  };

  const save = async () => {
    setAsk(null);
    if (!form || cents === null) return;
    setBusy(true);
    try {
      const v = await vouchersApi.save({
        at: form.date === today() ? null : ms(form.date),
        refNo: form.refNo,
        expenseFor: form.expenseFor,
        receivedBy: form.receivedBy,
        amountCents: cents,
        mode: form.mode,
        checkNo: form.mode === "Check" ? form.checkNo : "",
        checkDate: form.mode === "Check" ? new Date(`${form.checkDate}T12:00:00`).getTime() : null,
        bank: form.mode === "Check" ? form.bank : "",
        particulars: form.particulars,
      });
      setForm(null);
      setSaved(`Successfully Save: Ref. no. ${v.refNo}, ${v.expenseFor}, ${amount(v.amountCents)} received by ${v.receivedBy}.`);
      setLists((l) => (l && !l.names.some((n) => n.toLowerCase() === v.receivedBy.toLowerCase()) ? { ...l, names: [v.receivedBy, ...l.names] } : l));
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const off = form === null || busy;
  const check = form?.mode === "Check";

  return (
    <section className="page entry" aria-labelledby="voucher-title">
      <h1 id="voucher-title" className="entry__title">
        Voucher
      </h1>
      {loadError && <ErrorBanner error={loadError} onRetry={load} />}
      {!lists && !loadError && <p className="muted">Loading the Expense Description list…</p>}
      {lists && lists.expense.length === 0 && (
        <p className="banner" role="status">
          The Expense Description list is empty: add what expenses are for first (Setup ▸ Expense Description).
        </p>
      )}

      <div className="voucher__grid">
        <label htmlFor="v-date">Transaction Date</label>
        <input id="v-date" className="input" type="date" max={today()} disabled={off} value={form?.date ?? ""} onChange={(e) => set("date", e.target.value || today())} />
        <label htmlFor="v-ref">Ref. no.</label>
        <input id="v-ref" className="input" maxLength={60} disabled={off} value={form?.refNo ?? ""} onChange={(e) => set("refNo", e.target.value)} />

        <label htmlFor="v-for">Expense for</label>
        <select id="v-for" className="input" disabled={off || !lists?.expense.length} value={form?.expenseFor ?? ""} onChange={(e) => set("expenseFor", e.target.value)}>
          <option value="">—</option>
          {lists?.expense.map((x) => (
            <option key={x.id} value={x.name}>
              {x.name}
            </option>
          ))}
        </select>
        <label htmlFor="v-mop">M O P</label>
        <select id="v-mop" className="input" disabled={off} value={form?.mode ?? "Cash"} onChange={(e) => set("mode", e.target.value as Mode)}>
          <option value="Cash">Cash</option>
          <option value="Check">Check</option>
        </select>

        <label htmlFor="v-by">Received by</label>
        <input id="v-by" className="input" list="v-names" maxLength={60} disabled={off} value={form?.receivedBy ?? ""} onChange={(e) => set("receivedBy", e.target.value)} />
        <label htmlFor="v-checkno">Check no.</label>
        <input id="v-checkno" className="input" maxLength={60} disabled={off || !check} value={check ? form.checkNo : ""} onChange={(e) => set("checkNo", e.target.value)} />

        <label htmlFor="v-amount">Amount</label>
        <input id="v-amount" className="input num" inputMode="decimal" disabled={off} value={form?.amount ?? ""} onChange={(e) => set("amount", e.target.value)} />
        <label htmlFor="v-checkdate">Check Date</label>
        <input id="v-checkdate" className="input" type="date" disabled={off || !check} value={check ? form.checkDate : ""} onChange={(e) => set("checkDate", e.target.value || today())} />

        <span />
        <span />
        <label htmlFor="v-bank">Bank</label>
        <input id="v-bank" className="input" list="v-banks" maxLength={60} disabled={off || !check} value={check ? form.bank : ""} onChange={(e) => set("bank", e.target.value)} />
      </div>
      <datalist id="v-names">
        {lists?.names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <datalist id="v-banks">
        {lists?.banks.map((b) => (
          <option key={b.id} value={b.name} />
        ))}
      </datalist>

      <div className="voucher__particulars">
        <label htmlFor="v-part">Particulars</label>
        <output aria-label="Amount shown">{cents !== null && cents > 0 ? amount(cents).replace("₱", "") : "0.00"}</output>
      </div>
      <textarea id="v-part" className="input voucher__text" rows={6} maxLength={MAX_PARTICULARS} disabled={off} value={form?.particulars ?? ""} onChange={(e) => set("particulars", e.target.value)} />
      <p className="muted">
        Note: Maximum of 254 characters only including space{form ? ` (${MAX_PARTICULARS - form.particulars.length} left)` : ""}.
      </p>

      {error && <ErrorBanner error={error} />}
      {saved && (
        <p className="banner banner--ok" role="status">
          {saved}
        </p>
      )}
      <div className="entry__buttons">
        <button type="button" className="btn" disabled={form !== null || busy} onClick={start}>
          New
        </button>
        <button type="button" className="btn" disabled={off} onClick={() => (dirty ? setAsk("cancel") : stop())}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" disabled={off} onClick={trySave}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => (dirty ? setAsk("exit") : onExit())}>
          Exit
        </button>
      </div>

      {ask === "save" && form && (
        <Modal title="Add Voucher Entry" onClose={() => setAsk(null)}>
          <p>Save this Voucher?</p>
          <p className="muted">
            Ref. no. {form.refNo.trim()} · {form.expenseFor} · {cents !== null ? amount(cents) : ""} · {form.mode}
            {check ? ` #${form.checkNo.trim()}` : ""} · received by {form.receivedBy.trim()}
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
      {(ask === "cancel" || ask === "exit") && (
        <Modal title="Lose this voucher?" onClose={() => setAsk(null)}>
          <p>What you typed will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={() => (ask === "cancel" ? stop() : onExit())}>
              {ask === "cancel" ? "Clear it" : "Leave without saving"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
