import { useState, type FormEvent } from "react";
import { productsApi, type Product, type StockReason } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { qty } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { ErrorBanner } from "../../components/ErrorBanner";

type Props = { product: Product; onSaved: (p: Product) => void; onClose: () => void };

/** Receive a delivery (adds) or record a physical count (sets). Both are logged. */
export function StockDialog({ product, onSaved, onClose }: Props) {
  const [reason, setReason] = useState<StockReason>("receive");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const n = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(n) && (reason === "count" ? n >= 0 : n > 0);
  const after = reason === "receive" ? product.stock + (valid ? n : 0) : valid ? n : product.stock;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await productsApi.changeStock(product.id, reason, n, note));
    } catch (err) {
      setError(err as AppError);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Stock: ${product.name}`} onClose={onClose} locked={busy}>
      <form className="form" onSubmit={submit}>
        <div className="segmented" role="radiogroup" aria-label="Stock change">
          {(["receive", "count"] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={reason === r}
              className={`segmented__item${reason === r ? " is-on" : ""}`}
              onClick={() => setReason(r)}
            >
              {r === "receive" ? "Receive delivery" : "Physical count"}
            </button>
          ))}
        </div>
        <div className="field">
          <label htmlFor="s-qty">{reason === "receive" ? `Quantity received (${product.unit})` : `Actual count (${product.unit})`}</label>
          <input id="s-qty" className="input input--lg" inputMode="decimal" value={amount} autoFocus onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="s-note">Note (e.g. delivery receipt no.)</label>
          <input id="s-note" className="input" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="form__hint" role="status">
          Now {qty(product.stock)} {product.unit} → after {qty(after)} {product.unit}
        </p>
        {error && <ErrorBanner error={error} />}
        <div className="dialog__actions">
          <span />
          <div className="dialog__buttons">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={!valid || busy}>
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
