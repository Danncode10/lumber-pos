import { useState } from "react";
import type { PriceLevel, Product } from "../../lib/api";
import { Modal } from "../../components/Modal";
import { amount } from "./format";

/** "Select Price" in the old Qty box, in its order. Whole Sale is hidden there too; Override needs a supervisor log on. */
export const PRICE_CHOICES: { level: PriceLevel; label: string; cents: (p: Product) => number }[] = [
  { level: "retail", label: "Retail Price", cents: (p) => p.priceCents },
  { level: "terms30", label: "Terms 30 Days", cents: (p) => p.levels.creditCents },
  { level: "terms60", label: "Terms 60 Days", cents: (p) => p.levels.priceACents },
];

export const priceOf = (p: Product, level: PriceLevel) =>
  level === "wholesale" ? p.levels.priceBCents : (PRICE_CHOICES.find((c) => c.level === level)?.cents(p) ?? p.priceCents);

type Props = {
  product: Product;
  /** Adjust Retail Price: the line's current quantity and price. */
  start?: { qty: number; level: PriceLevel };
  onAccept: (qty: number, level: PriceLevel) => void;
  onCancel: () => void;
};

/** The old Qty box (Container2): Description, Qty, Select Price, Price (locked), Total, Accept / Cancel. */
export function QtyBox({ product, start, onAccept, onCancel }: Props) {
  const [qtyText, setQtyText] = useState(start ? String(start.qty) : "");
  const [level, setLevel] = useState<PriceLevel>(start?.level ?? "retail");
  const [error, setError] = useState<string | null>(null);

  const q = Number(qtyText);
  const price = priceOf(product, level);
  const total = Number.isFinite(q) && q > 0 ? Math.round(price * q) : 0;

  const accept = () => {
    if (!Number.isFinite(q) || q <= 0) return setError("Type the Qty.");
    if (price <= 0) return setError("This price is not set. Choose another or set it in Product Entry.");
    onAccept(q, level);
  };

  return (
    <Modal title={product.name} onClose={onCancel}>
      <form
        className="qtybox"
        onSubmit={(e) => {
          e.preventDefault();
          accept();
        }}
      >
        <div className="qtybox__left">
          <div className="field">
            <label htmlFor="qb-qty">Qty</label>
            <input
              id="qb-qty"
              className="input num"
              inputMode="decimal"
              autoFocus
              value={qtyText}
              onChange={(e) => {
                setQtyText(e.target.value);
                setError(null);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="qb-price">Price</label>
            <input id="qb-price" className="input num" value={amount(price)} disabled />
          </div>
          <div className="field">
            <label htmlFor="qb-total">Total</label>
            <input id="qb-total" className="input num" value={amount(total)} disabled />
          </div>
        </div>
        <fieldset className="qtybox__prices">
          <legend>Select Price</legend>
          {PRICE_CHOICES.map((c) => (
            <label key={c.level} className="qtybox__choice">
              <input type="radio" name="qb-level" checked={level === c.level} onChange={() => setLevel(c.level)} />
              <span>{c.label}</span>
              <span className="num">{amount(c.cents(product))}</span>
            </label>
          ))}
          <label className="qtybox__choice is-soon" title="Accept first, then click the line's Uprc in Customer Query Details">
            <input type="radio" name="qb-level" disabled />
            <span>Override</span>
            <span className="muted">click Uprc below</span>
          </label>
        </fieldset>
        {error && (
          <p className="qtybox__error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog__actions qtybox__actions">
          <button type="submit" className="btn btn--primary">
            Accept
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
