import { useCallback, useEffect, useRef, useState } from "react";
import type { AppError } from "../../lib/errors";
import { setupListsApi, vouchersApi } from "../../lib/api";
import { toCents, today } from "../../lib/format";
import { AddSelect } from "../../components/AddSelect";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { WorkSay, type Tip } from "../../components/Work";
import { amount } from "../billing/format";

const MAX_PARTICULARS = 254;
type Mode = "Cash" | "Check";
type Form = { date: string; refNo: string; expenseFor: string; receivedBy: string; amount: string; mode: Mode; checkNo: string; checkDate: string; bank: string; particulars: string };
type Box = "v-ref" | "v-for" | "v-by" | "v-amount" | "v-checkno";
const blank = (): Form => ({ date: today(), refNo: "", expenseFor: "", receivedBy: "", amount: "", mode: "Cash", checkNo: "", checkDate: today(), bank: "", particulars: "" });
const ms = (ymd: string) => Math.min(new Date(`${ymd}T12:00:00`).getTime(), Date.now());

/**
 * Transaction → Expense Entry (their **Voucher**, `cshvoucher1`): Transaction Date, Ref. no., Expense for, Received by,
 * Amount, M O P (Check: Check no., Check Date, Bank), Particulars (max 254) → Save ("Save this Voucher?" →
 * "Successfully Save"). The boxes are open right away (no New first) and empty after Save; what an expense is for can be
 * added in its own box. Cancel clears, Exit closes. The voucher is saved as an expense.
 */
export function VoucherScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [lists, setLists] = useState<{ expense: string[]; banks: string[]; names: string[] } | null>(null);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [ask, setAsk] = useState<"save" | "cancel" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [tip, setTip] = useState<Tip<Box> | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const refBox = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    setLoadError(null);
    Promise.all([setupListsApi.list("expense", "", 0, 500), setupListsApi.list("bank_supplier", "", 0, 200), vouchersApi.receivedNames()])
      .then(([e, b, names]) => setLists({ expense: e.items.map((x) => x.name), banks: b.items.map((x) => x.name), names }))
      .catch((e) => setLoadError(e as AppError));
  }, []);
  useEffect(() => load(), [load]);

  const dirty = JSON.stringify({ ...form, date: "" }) !== JSON.stringify({ ...blank(), date: "" });
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const quiet = () => {
    setError(null);
    setTip(null);
    setSaved(null);
  };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    quiet();
  };
  const cents = toCents(form.amount);
  const check = form.mode === "Check";

  const clear = () => {
    setForm(blank());
    setAsk(null);
    quiet();
    refBox.current?.focus();
  };

  const addExpense = async (name: string) => {
    const row = await setupListsApi.addExpense(name);
    setLists((l) => (l ? { ...l, expense: [...l.expense, row.name].sort((a, b) => a.localeCompare(b)) } : l));
    return row.name;
  };

  const trySave = () => {
    const missing: [Box, string] | null = !form.refNo.trim()
      ? ["v-ref", "Type the Ref. no. of the voucher."]
      : !form.expenseFor
        ? ["v-for", "Choose what the expense is for (Expense for)."]
        : !form.receivedBy.trim()
          ? ["v-by", "Type who received the money (Received by)."]
          : cents === null || cents <= 0
            ? ["v-amount", "Type the Amount (more than ₱0)."]
            : check && !form.checkNo.trim()
              ? ["v-checkno", "Type the Check no."]
              : null;
    quiet();
    if (!missing) return setAsk("save");
    setTip({ at: missing[0], message: missing[1] });
    document.getElementById(missing[0])?.focus();
  };

  const save = async () => {
    setAsk(null);
    if (cents === null) return;
    setBusy(true);
    try {
      const v = await vouchersApi.save({
        at: form.date === today() ? null : ms(form.date),
        refNo: form.refNo,
        expenseFor: form.expenseFor,
        receivedBy: form.receivedBy,
        amountCents: cents,
        mode: form.mode,
        checkNo: check ? form.checkNo : "",
        checkDate: check ? new Date(`${form.checkDate}T12:00:00`).getTime() : null,
        bank: check ? form.bank : "",
        particulars: form.particulars,
      });
      clear();
      setSaved(`Successfully Save: Ref. no. ${v.refNo}, ${v.expenseFor}, ${amount(v.amountCents)} received by ${v.receivedBy}.`);
      setLists((l) => (l && !l.names.some((n) => n.toLowerCase() === v.receivedBy.toLowerCase()) ? { ...l, names: [v.receivedBy, ...l.names] } : l));
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const wrong = (at: Box) => (tip?.at === at ? tip.message : null);

  return (
    <section className="page" aria-labelledby="voucher-title">
      <header className="page__head">
        <h1 id="voucher-title">Voucher</h1>
      </header>
      {loadError && <ErrorBanner error={loadError} onRetry={load} />}

      <div className="work">
        <div className="work__body">
          <div className="work__pane">
            <div className="work__two">
              <Field id="v-ref" label="Ref. no." error={wrong("v-ref")}>
                <input id="v-ref" ref={refBox} className="input" maxLength={60} autoFocus aria-describedby={noteId("v-ref")} aria-invalid={wrong("v-ref") !== null} value={form.refNo} onChange={(e) => set("refNo", e.target.value)} />
              </Field>
              <Field id="v-date" label="Transaction Date">
                <input id="v-date" className="input" type="date" max={today()} value={form.date} onChange={(e) => set("date", e.target.value || today())} />
              </Field>
            </div>
            <Field id="v-for" label="Expense for" error={wrong("v-for")}>
              <AddSelect
                id="v-for"
                value={form.expenseFor}
                options={lists?.expense ?? null}
                what="expense"
                title="Add an expense"
                label="Description"
                hint="What the money is for, like GASOLINE or LIGHT BILL. It stays in the list for next time."
                onPick={(name) => set("expenseFor", name)}
                onAdd={addExpense}
              />
            </Field>
            <Field id="v-by" label="Received by" error={wrong("v-by")}>
              <input id="v-by" className="input" list="v-names" maxLength={60} autoComplete="off" aria-describedby={noteId("v-by")} aria-invalid={wrong("v-by") !== null} value={form.receivedBy} onChange={(e) => set("receivedBy", e.target.value)} />
            </Field>
            <Field id="v-amount" label="Amount" error={wrong("v-amount")}>
              <input id="v-amount" className="input num" inputMode="decimal" aria-describedby={noteId("v-amount")} aria-invalid={wrong("v-amount") !== null} value={form.amount} onChange={(e) => set("amount", e.target.value)} />
            </Field>
          </div>

          <div className="work__pane">
            <div className="field">
              <span id="v-mop" className="label">
                M O P
              </span>
              <div className="segmented" role="radiogroup" aria-labelledby="v-mop">
                {(["Cash", "Check"] as const).map((m) => (
                  <label key={m} className={`segmented__item segmented__item--radio${form.mode === m ? " is-on" : ""}`}>
                    <input type="radio" name="v-mop" checked={form.mode === m} onChange={() => set("mode", m)} />
                    {m}
                  </label>
                ))}
              </div>
            </div>
            {check && (
              <>
                <div className="work__two">
                  <Field id="v-checkno" label="Check no." error={wrong("v-checkno")}>
                    <input id="v-checkno" className="input" maxLength={60} aria-describedby={noteId("v-checkno")} aria-invalid={wrong("v-checkno") !== null} value={form.checkNo} onChange={(e) => set("checkNo", e.target.value)} />
                  </Field>
                  <Field id="v-checkdate" label="Check Date">
                    <input id="v-checkdate" className="input" type="date" value={form.checkDate} onChange={(e) => set("checkDate", e.target.value || today())} />
                  </Field>
                </div>
                <Field id="v-bank" label="Bank" hint="Pick one of our banks, or type it.">
                  <input id="v-bank" className="input" list="v-banks" maxLength={60} autoComplete="off" aria-describedby={noteId("v-bank")} value={form.bank} onChange={(e) => set("bank", e.target.value)} />
                </Field>
              </>
            )}
            <Field id="v-part" label="Particulars" hint={`Note: Maximum of 254 characters only including space (${MAX_PARTICULARS - form.particulars.length} left).`}>
              <textarea id="v-part" className="input voucher__text" rows={4} maxLength={MAX_PARTICULARS} aria-describedby={noteId("v-part")} value={form.particulars} onChange={(e) => set("particulars", e.target.value)} />
            </Field>
            <p className="voucher__total">
              <span className="muted">Amount</span>
              <output aria-label="Amount shown">{amount(cents !== null && cents > 0 ? cents : 0)}</output>
            </p>
          </div>
        </div>

        <div className="work__foot">
          <WorkSay error={error} tip={tip} done={saved} />
          <div className="work__bar">
            <button type="button" className="btn btn--primary" disabled={busy} onClick={trySave}>
              {busy ? "Saving…" : "Save"}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => (dirty ? setAsk("cancel") : clear())}>
              Cancel
            </button>
            <button type="button" className="btn btn--ghost work__close" disabled={busy} onClick={() => (dirty ? setAsk("exit") : onExit())}>
              Exit
            </button>
          </div>
        </div>
      </div>
      <datalist id="v-names">
        {lists?.names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <datalist id="v-banks">
        {lists?.banks.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>

      {ask === "save" && (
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
            <button className="btn btn--danger" onClick={() => (ask === "cancel" ? clear() : onExit())}>
              {ask === "cancel" ? "Clear it" : "Leave without saving"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
