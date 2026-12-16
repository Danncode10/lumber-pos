import { useState, type FormEvent } from "react";
import { productsApi, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED, qty } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { ErrorBanner } from "../../components/ErrorBanner";

type Props = { product: Product; onSaved: (p: Product) => void; onClose: () => void };

/** Add stock that arrived (a delivery). To correct the number after counting, use Edit. Both are logged. */
export function StockDialog({ product, onSaved, onClose }: Props) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const n = Number(amount.replace(/,/g, ""));
  const valid = amount.trim() !== "" && Number.isFinite(n) && n > 0;
  // NaN (not counted yet) counts as 0 when stock comes in.
  const after = (product.stockCounted ? product.stock : 0) + (valid ? n : 0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await productsApi.changeStock(product.id, "receive", n, note));
    } catch (err) {
      setError(err as AppError);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Add stock: ${product.name}`} onClose={onClose} locked={busy}>
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="s-qty">How many arrived ({product.unit})</label>
          <input id="s-qty" className="input input--lg" inputMode="decimal" value={amount} autoFocus onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="s-note">Note (optional, e.g. delivery receipt no.)</label>
          <input id="s-note" className="input" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="form__hint" role="status">
          {product.stockCounted ? (
            <>
              Now {qty(product.stock)} {product.unit} → after {qty(after)} {product.unit}
            </>
          ) : (
            <>
              Now {NOT_COUNTED} (not counted yet, so it starts from 0) → after {qty(after)} {product.unit}
            </>
          )}
        </p>
        <p className="form__hint">
          This only adds to the stock. To also record what you paid, use Transaction → Purchase Entry instead (it adds the stock too). If the number is wrong after counting, use Edit.
        </p>
        {error && <ErrorBanner error={error} />}
        <div className="dialog__actions">
          <span />
          <div className="dialog__buttons">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={!valid || busy}>
              {busy ? "Saving…" : "Add stock"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
