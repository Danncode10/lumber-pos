import { useState } from "react";
import { expensesApi, type ViewRow } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";

/**
 * Print Daily Expense → Edit (their Expense Details: Amount Received, Cash Return, Actual Expense): type what the
 * employee brought back of the Cash Out; Update saves it, and the Actual Exp and Total Expense follow.
 * The row's cells: Date, Ref. no., Description Expense, Cash Out, Cash Return, Actual Exp, Name of Employee, Particulars.
 */
export function CashReturnDialog({ row, onClose, onSaved }: { row: ViewRow; onClose: () => void; onSaved: () => void }) {
  const cashOut = Number(row.cells[3] ?? 0);
  const [text, setText] = useState(((Number(row.cells[4] ?? 0) || 0) / 100).toFixed(2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const cents = toCents(text);
  const bad = cents === null || cents > cashOut;

  const save = async () => {
    if (bad || row.link == null) return;
    setBusy(true);
    try {
      await expensesApi.cashReturn(row.link, cents);
      onSaved();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Expense Details" onClose={onClose} locked={busy}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p>
          <strong>{String(row.cells[2] ?? "")}</strong> {row.cells[6] ? `· ${String(row.cells[6])}` : ""}
        </p>
        <p>
          Amount Received <output aria-label="Amount Received">{amount(cashOut)}</output>
        </p>
        <label className="field">
          <span className="label">Cash Return</span>
          <input className="input" inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-invalid={bad} />
        </label>
        {bad && <p className="field-error" role="alert">The Cash Return must be from ₱0.00 to {amount(cashOut)}.</p>}
        <p>
          Actual Expense <output aria-label="Actual Expense">{bad ? "–" : amount(cashOut - (cents ?? 0))}</output>
        </p>
        {error && <ErrorBanner error={error} />}
        <div className="row">
          <button type="submit" className="btn btn--primary" disabled={bad || busy}>
            {busy ? "Saving…" : "Update"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
