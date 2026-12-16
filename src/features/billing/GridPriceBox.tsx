import { useState } from "react";
import { pricesApi, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { amount } from "./format";

export type GridPriceField = "cost" | "cash" | "credit" | "priceA";

/** The grid's column names for each price. */
export const GRID_PRICE_LABEL: Record<GridPriceField, string> = { cost: "Unit Price", cash: "Retail Price", credit: "Credit Price", priceA: "Terms 60 Days" };

export const gridPriceOf = (p: Product, f: GridPriceField) => (f === "cost" ? p.costCents : f === "cash" ? p.priceCents : f === "credit" ? p.levels.creditCents : p.levels.priceACents);

type Props = {
  product: Product;
  field: GridPriceField;
  /** What the price is called where the pencil was (the Qty box: Terms 30 Days). */
  label?: string;
  /** Told the saved price so the grid (and lines of this item) show it. */
  onSaved: (cents: number) => void;
  onCancel: () => void;
};

/**
 * The pencil on a price in Customer Sales Entry's list (owner, 2026-12-06): change the item's Unit,
 * Retail or Credit Price right there. Nothing changes until "Save price", so a stray click is harmless;
 * the box says that it saves to Product Entry and Price history at once.
 */
export function GridPriceBox({ product, field, label: called, onSaved, onCancel }: Props) {
  const label = called ?? GRID_PRICE_LABEL[field];
  const now = gridPriceOf(product, field);
  const [text, setText] = useState((now / 100).toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const cents = toCents(text);
    if (cents === null || cents < 0 || (field === "cash" && cents === 0)) return setError("Type a price above 0.");
    if (cents === now) return onCancel();
    setBusy(true);
    try {
      await pricesApi.set(product.id, field, cents);
      onSaved(cents);
    } catch (e) {
      setError((e as AppError).message);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Change ${label}`} onClose={onCancel} locked={busy}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="dialog__text">
          <strong>{product.name}</strong> · {label} now <strong>{amount(now)}</strong>
        </p>
        <label className="dialog__field">
          New {label}
          <input className="input num" inputMode="decimal" autoFocus value={text} onFocus={(e) => e.target.select()} onChange={(e) => { setText(e.target.value); setError(null); }} />
        </label>
        <p className="dialog__text muted">Save price changes it in Product Entry and Price history right away. Old sales keep their price.</p>
        {error && (
          <p className="qtybox__error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog__actions">
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? "Saving…" : "Save price"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
