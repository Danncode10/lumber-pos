import { useState } from "react";
import { paymentsApi, type Charge, type PayMode } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { peso, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { BankSelect } from "./BankSelect";

const noon = (date: string) => new Date(`${date}T12:00:00`).getTime();

/**
 * "The customer paid": one CHARGE invoice, with the whole balance already typed. A smaller amount leaves the rest owed.
 * It saves a normal payment (Payment ▸ Customer), so the AR Ledger and Avail. Balance follow.
 */
export function MarkPaidDialog({ charge, onClose, onSaved }: { charge: Charge; onClose: () => void; onSaved: (message: string) => void }) {
  const [amount, setAmount] = useState((charge.balanceCents / 100).toFixed(2));
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState<PayMode>("Cash");
  const [bank, setBank] = useState("");
  const [checkNo, setCheckNo] = useState("");
  const [checkDate, setCheckDate] = useState(today());
  const [orNo, setOrNo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const cents = toCents(amount);
  const left = cents === null ? null : charge.balanceCents - cents;
  const wrong = cents === null || cents <= 0 ? "Type how much they paid." : left !== null && left < 0 ? `They only owe ${peso(charge.balanceCents)}.` : null;

  const save = async () => {
    if (busy || wrong || cents === null || charge.customerId === null) return;
    setBusy(true);
    setError(null);
    try {
      await paymentsApi.save({
        party: "customer",
        partyId: charge.customerId,
        paidAt: date === today() ? null : Math.min(noon(date), Date.now()),
        mode,
        bank: mode === "Check" ? bank : "",
        checkNo: mode === "Check" ? checkNo : "",
        checkDate: mode === "Check" ? noon(checkDate) : null,
        orNo,
        amountCents: cents,
        invoices: [charge.id],
      });
      onSaved(left ? `${charge.customer} paid ${peso(cents)} for ${charge.invRef}. Still owed: ${peso(left)}.` : `${charge.invRef} of ${charge.customer} is paid.`);
    } catch (e) {
      setError(e as AppError);
      setBusy(false);
    }
  };

  return (
    <Modal title="Mark as paid" onClose={onClose} locked={busy}>
      <form
        className="markpaid"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p>
          <strong>{charge.customer}</strong> owes <strong>{peso(charge.balanceCents)}</strong> on invoice {charge.invRef}.
        </p>
        <Field id="mp-amount" label="Amount paid" error={wrong} hint={left ? `Still owed after this: ${peso(left)}` : "This pays all of it."}>
          <input id="mp-amount" className="input num" inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} aria-describedby={noteId("mp-amount")} aria-invalid={wrong !== null} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field id="mp-date" label="Date of Payment">
          <input id="mp-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
        </Field>
        <div className="segmented" role="radiogroup" aria-label="Mode of Payment">
          {(["Cash", "Check"] as const).map((m) => (
            <label key={m} className={`segmented__item segmented__item--radio${mode === m ? " is-on" : ""}`}>
              <input type="radio" name="mp-mode" checked={mode === m} onChange={() => setMode(m)} />
              {m}
            </label>
          ))}
        </div>
        {mode === "Check" && (
          <>
            <Field id="mp-bank" label="Bank">
              <BankSelect id="mp-bank" party="customer" value={bank} disabled={false} mayAdd onPick={setBank} />
            </Field>
            <Field id="mp-checkno" label="Check Number">
              <input id="mp-checkno" className="input" maxLength={30} value={checkNo} onChange={(e) => setCheckNo(e.target.value)} />
            </Field>
            <Field id="mp-checkdate" label="Check Date">
              <input id="mp-checkdate" className="input" type="date" value={checkDate} onChange={(e) => setCheckDate(e.target.value || today())} />
            </Field>
          </>
        )}
        <Field id="mp-or" label="OR Number (if you gave a receipt)">
          <input id="mp-or" className="input" maxLength={20} value={orNo} onChange={(e) => setOrNo(e.target.value)} />
        </Field>
        {error && <ErrorBanner error={error} />}
        <div className="dialog__actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy || wrong !== null}>
            {busy ? "Saving…" : left ? "Save part payment" : "Mark as paid"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
