import { useEffect, useState } from "react";
import type { Discount, PriceLevel, Product } from "../../lib/api";
import { NOT_COUNTED_HINT, toCents } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { PriceHistoryDialog } from "../products/PriceHistoryDialog";
import { amount } from "./format";
import { lineMath, parseDisc, parseQty } from "./lineMath";

/** "Select Price" in the old Qty box, in its order. Whole Sale is hidden there too. */
export const PRICE_CHOICES: { level: PriceLevel; label: string; cents: (p: Product) => number }[] = [
  { level: "retail", label: "Retail Price", cents: (p) => p.priceCents },
  { level: "terms30", label: "Terms 30 Days", cents: (p) => p.levels.creditCents },
  { level: "terms60", label: "Terms 60 Days", cents: (p) => p.levels.priceACents },
];

export const priceOf = (p: Product, level: PriceLevel) =>
  level === "wholesale" ? p.levels.priceBCents : (PRICE_CHOICES.find((c) => c.level === level)?.cents(p) ?? p.priceCents);

/**
 * Override chosen in the Qty box: the price to charge, why, and the "below cost" tick. `newRetail`:
 * the price is the item's new Retail Price (saved into Product Entry on SAVE; no reason needed).
 */
export type QtyOverride = { cents: number; reason: string; belowCostOk: boolean; newRetail: boolean; newCostCents: number | null };

type Props = {
  product: Product;
  /** Adjust Retail Price: the line's current quantity, price choice, override and discount. */
  start?: { qty: number; level: PriceLevel; override?: QtyOverride | null; discount?: Discount };
  /** False with an earlier Date: a new Retail Price is set on today's invoices only. */
  allowNewRetail?: boolean;
  /** `discount`: the Disc box; `belowCostOk`: the encoder ticked "sell below the Unit Price (cost)". */
  onAccept: (qty: number, level: PriceLevel, override: QtyOverride | null, more: { discount: Discount; belowCostOk: boolean }) => void;
  onCancel: () => void;
};

const money = (cents: number) => (cents / 100).toFixed(2);
const discText = (d: Discount | undefined) => (!d || d.kind === "none" ? "" : d.kind === "percent" ? `${d.value}%` : money(d.value));

/**
 * The old Qty box (Container2): Description, Qty, Select Price, Price, Total, Accept / Cancel.
 * Override (in theirs only for a supervisor): typing in Price (or picking Override) charges another
 * price, with a reason; below the
 * Unit Price (cost) asks for a tick. The database checks it all again on SAVE.
 */
export function QtyBox({ product, start, allowNewRetail = true, onAccept, onCancel }: Props) {
  const [qtyText, setQtyText] = useState(start ? String(start.qty) : "");
  const [level, setLevel] = useState<PriceLevel>(start?.level ?? "retail");
  const [override, setOverride] = useState(Boolean(start?.override));
  const [priceText, setPriceText] = useState(money(start?.override?.cents ?? priceOf(product, start?.level ?? "retail")));
  const [reason, setReason] = useState(start?.override?.reason ?? "");
  const [belowOk, setBelowOk] = useState(start?.override?.belowCostOk ?? false);
  const [discInput, setDiscInput] = useState(discText(start?.discount));
  const [costText, setCostText] = useState(money(start?.override?.newCostCents ?? product.costCents));
  const [newRetail, setNewRetail] = useState(allowNewRetail && (start?.override?.newRetail ?? false));
  /** Price history open on top (what was typed here stays). */
  const [history, setHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [qtyText, level, override, priceText, reason, belowOk, newRetail, discInput, costText]);

  const q = parseQty(qtyText);
  // A new Retail Price replaces the Retail Price, so it is compared with (and saved as) that price.
  const listCents = priceOf(product, override && newRetail ? "retail" : level);
  const typed = toCents(priceText);
  const price = override ? (typed ?? 0) : listCents;
  const changed = override && typed !== null && typed !== listCents;
  const disc = parseDisc(discInput);
  // With a New Retail Price the Unit Price (cost) can change too; the line is costed at it.
  const typedCost = toCents(costText);
  const newCost = override && newRetail && typedCost !== null && typedCost !== product.costCents ? typedCost : null;
  const math = lineMath(price, q ?? 0, disc ?? undefined, newCost ?? product.costCents, changed);

  const accept = () => {
    if (q === null) return setError("Type the Qty.");
    if (disc === null) return setError("Disc: pesos (e.g. 50) or a whole percent (e.g. 5%).");
    if (math.off > math.gross) return setError("The discount is more than the line.");
    const more = { discount: disc, belowCostOk: math.belowCost && belowOk };
    if (override) {
      if (typed === null || typed <= 0) return setError("Type the price to charge (above 0).");
      if (newRetail && (typedCost === null || typedCost <= 0)) return setError("Type the Unit Price (cost) above 0.");
      if (changed && !newRetail && !reason.trim()) return setError("Say why the price was changed (e.g. suki, damaged, bulk).");
      if (math.belowCost && !belowOk) return setError("This sells below the Unit Price (cost). Tick the box to confirm.");
      return onAccept(
        q,
        newRetail ? "retail" : level,
        changed ? { cents: typed, reason: newRetail ? "" : reason.trim(), belowCostOk: math.belowCost && belowOk, newRetail, newCostCents: newRetail ? newCost : null } : null,
        more,
      );
    }
    if (listCents <= 0) return setError("This price is not set. Choose another, use Override, or set it in Product Entry.");
    if (math.belowCost && !belowOk) return setError("This sells below the Unit Price (cost). Tick the box to confirm.");
    onAccept(q, level, null, more);
  };

  if (history) return <PriceHistoryDialog product={product} onClose={() => setHistory(false)} />;

  return (
    <Modal
      title={product.name}
      onClose={onCancel}
      headerAction={
        <button type="button" className="btn btn--ghost" onClick={() => setHistory(true)} title="Every price change, with a graph, and the prices it was sold at">
          Price history
        </button>
      }
    >
      <form
        className="qtybox"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          accept();
        }}
      >
        <div className="qtybox__left">
          {!product.stockCounted && (
            <p className="banner banner--warn qtybox__nan" role="note">
              Stock on Hand is NaN. {NOT_COUNTED_HINT} You can still sell it.
            </p>
          )}
          <div className="field">
            <label htmlFor="qb-qty">Qty</label>
            <input
              id="qb-qty"
              className="input num"
              inputMode="decimal"
              autoFocus
              value={qtyText}
              onChange={(e) => setQtyText(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="qb-price">Price</label>
            <input
              id="qb-price"
              className="input num"
              inputMode="decimal"
              value={override ? priceText : amount(listCents)}
              title="Type another price to charge: Override is chosen for you"
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                // Typing a price here picks Override (owner's request); the radio buttons put a list price back.
                setPriceText(e.target.value);
                setOverride(true);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="qb-disc">Disc</label>
            <input
              id="qb-disc"
              className="input num"
              inputMode="decimal"
              placeholder="50 or 5%"
              title="Discount on this line: pesos (50) or percent (5%)"
              value={discInput}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setDiscInput(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="qb-total">Total</label>
            <input id="qb-total" className="input num" value={amount(Math.max(0, math.net))} disabled />
          </div>
        </div>
        <fieldset className="qtybox__prices">
          <legend>Select Price</legend>
          {PRICE_CHOICES.map((c) => (
            <label key={c.level} className="qtybox__choice">
              <input
                type="radio"
                name="qb-level"
                checked={!override && level === c.level}
                onChange={() => {
                  setLevel(c.level);
                  setOverride(false);
                }}
              />
              <span>{c.label}</span>
              <span className="num">{amount(c.cents(product))}</span>
            </label>
          ))}
          <label className="qtybox__choice">
            <input
              type="radio"
              name="qb-level"
              checked={override}
              onChange={() => {
                setOverride(true);
                setPriceText(money(listCents));
                window.setTimeout(() => document.getElementById("qb-price")?.focus(), 0);
              }}
            />
            <span>Override</span>
            <span className="muted">type the price</span>
          </label>
          {changed && allowNewRetail && (
            <div className="qtybox__kind" role="radiogroup" aria-label="What is this price?">
              <label className="check">
                <input type="radio" name="qb-kind" checked={!newRetail} onChange={() => setNewRetail(false)} />
                <span>Only this invoice (special price, discount)</span>
              </label>
              <label className="check">
                <input type="radio" name="qb-kind" checked={newRetail} onChange={() => setNewRetail(true)} />
                <span>New Retail Price of this item</span>
              </label>
              {newRetail && (
                <label className="dialog__field qtybox__reason">
                  New Unit Price (cost)
                  <input className="input num" inputMode="decimal" value={costText} onFocus={(e) => e.target.select()} onChange={(e) => setCostText(e.target.value)} />
                </label>
              )}
              {newRetail && <small>Saved in Product Entry and Price history when you SAVE. Old sales keep their price.</small>}
            </div>
          )}
          {changed && !newRetail && (
            <label className="dialog__field qtybox__reason">
              Reason for the new price
              <input className="input" value={reason} maxLength={80} placeholder="suki, damaged, bulk order…" onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
        </fieldset>
        {math.belowCost && (
          <label className="check pricebox__below qtybox__below">
            <input type="checkbox" checked={belowOk} onChange={(e) => setBelowOk(e.target.checked)} />
            <span>
              Yes, sell below the Unit Price (cost): {amount(math.net)} for {amount(math.costTotal)} worth of stock
            </span>
          </label>
        )}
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
