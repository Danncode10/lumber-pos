import { useState, type FormEvent } from "react";
import type { Payment, PaymentMethod } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { PAYMENT_LABELS, peso, toCents } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { ErrorBanner } from "../../components/ErrorBanner";

type Props = {
  totalCents: number;
  onCancel: () => void;
  /** Completes the sale. Throws an AppError if Rust refuses it (shown here, dialog stays open). */
  onPay: (payment: Payment) => Promise<void>;
};

const METHODS: PaymentMethod[] = ["Cash", "GCash", "Maya", "Card", "BankTransfer"];

/** Quick cash buttons: exact, next ₱100, ₱500, ₱1,000 (only those at or above the total). */
export function quickCash(totalCents: number): number[] {
  const up = (step: number) => Math.ceil(totalCents / step) * step;
  return [...new Set([totalCents, up(10_000), up(50_000), up(100_000)])].filter((v) => v >= totalCents);
}

export function PaymentDialog({ totalCents, onCancel, onPay }: Props) {
  const [method, setMethod] = useState<PaymentMethod>("Cash");
  const [cashText, setCashText] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const cash = toCents(cashText);
  const isCash = method === "Cash";
  const change = isCash && cash !== null ? cash - totalCents : null;
  const needsRef = method === "GCash" || method === "Maya" || method === "BankTransfer";
  const valid = isCash ? cash !== null && cash >= totalCents : !needsRef || reference.trim() !== "";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onPay({ method, tenderedCents: isCash ? (cash ?? 0) : totalCents, reference });
    } catch (err) {
      setError(err as AppError);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Charge ${peso(totalCents)}`} onClose={onCancel} locked={busy}>
      <form className="pay" onSubmit={submit}>
        <div className="segmented" role="radiogroup" aria-label="Payment method">
          {METHODS.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={method === m}
              className={`segmented__item${method === m ? " is-on" : ""}`}
              onClick={() => setMethod(m)}
            >
              {PAYMENT_LABELS[m]}
            </button>
          ))}
        </div>

        {isCash ? (
          <>
            <div className="field">
              <label htmlFor="cash">Cash received</label>
              <input
                id="cash"
                className="input input--lg"
                inputMode="decimal"
                placeholder="0.00"
                value={cashText}
                autoFocus
                onChange={(e) => setCashText(e.target.value)}
              />
            </div>
            <div className="row row--wrap">
              {quickCash(totalCents).map((v) => (
                <button key={v} type="button" className="btn" onClick={() => setCashText((v / 100).toFixed(2))}>
                  {v === totalCents ? "Exact" : peso(v)}
                </button>
              ))}
            </div>
            <p className={`pay__change${change !== null && change < 0 ? " is-short" : ""}`} role="status">
              {change === null ? "Enter the cash received" : change < 0 ? `Short by ${peso(-change)}` : `Change ${peso(change)}`}
            </p>
          </>
        ) : (
          <div className="field">
            <label htmlFor="ref">Reference number{needsRef ? "" : " (optional)"}</label>
            <input id="ref" className="input input--lg" value={reference} maxLength={60} autoFocus onChange={(e) => setReference(e.target.value)} />
          </div>
        )}

        {error && <ErrorBanner error={error} />}

        <div className="dialog__actions">
          <span />
          <div className="dialog__buttons">
            <button type="button" className="btn" onClick={onCancel} disabled={busy}>
              Back
            </button>
            <button type="submit" className="btn btn--primary" disabled={!valid || busy}>
              {busy ? "Saving…" : "Complete sale"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
