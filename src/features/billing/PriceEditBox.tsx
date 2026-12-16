import { useEffect, useState, type FormEvent } from "react";
import type { Discount, LineAdjust, Product } from "../../lib/api";
import { qty as showQty, toCents } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { amount } from "./format";
import { lineMath, parseDisc } from "./lineMath";

type Props = {
  product: Product;
  qty: number;
  /** The line's price from the database (the chosen price level). */
  listCents: number;
  start: LineAdjust | undefined;
  /** The line is at Retail Price, so a typed price may become the item's new Retail Price. */
  canNewRetail?: boolean;
  /** Which box gets the cursor: the line's Uprc or its Discount was clicked, or a typed price needs its reason. */
  focus?: "price" | "disc" | "reason";
  onAccept: (adjust: LineAdjust | undefined) => void;
  onCancel: () => void;
};

const money = (cents: number) => (cents / 100).toFixed(2);

/**
 * Customer Query Details → click a line's Uprc or Discount (owner's request): charge another price
 * (Override, with a reason) and / or take a discount off the line (pesos or %). Below the Unit Price
 * (cost) asks for a tick first. The backend checks it all again on SAVE.
 */
export function PriceEditBox({ product, qty, listCents, start, canNewRetail = false, focus = "price", onAccept, onCancel }: Props) {
  const [priceText, setPriceText] = useState(money(start?.overrideCents ?? listCents));
  const [discKind, setDiscKind] = useState<"amount" | "percent">(start?.discount?.kind === "percent" ? "percent" : "amount");
  const [discText, setDiscText] = useState(() => {
    const d = start?.discount;
    if (!d || d.kind === "none") return "";
    return d.kind === "percent" ? String(d.value) : money(d.value);
  });
  const [reason, setReason] = useState(start?.reason ?? "");
  const [belowOk, setBelowOk] = useState(start?.belowCostOk ?? false);
  const [newRetail, setNewRetail] = useState(canNewRetail && (start?.newRetailPrice ?? false));
  const [error, setError] = useState<string | null>(null);
  // A message is about what was typed: it goes away as soon as anything changes.
  useEffect(() => setError(null), [priceText, discText, discKind, reason, belowOk, newRetail]);

  const unit = toCents(priceText);
  const overridden = unit !== null && unit !== listCents;
  const discount: Discount | null = parseDisc(discText, discKind === "percent");
  const { gross, off, net, costTotal, belowCost } = lineMath(unit ?? 0, qty, discount ?? undefined, product.costCents, overridden);

  const accept = (e: FormEvent) => {
    e.preventDefault();
    if (unit === null || unit <= 0) return setError("Type the Uprc (a price above 0).");
    if (!discount) return setError(discKind === "percent" ? "Discount: a whole percent from 1 to 100." : "Discount: type an amount in pesos.");
    if (off > gross) return setError("The discount is more than the line.");
    if (overridden && !newRetail && !reason.trim()) return setError("Say why the price was changed (e.g. suki, damaged, bulk).");
    if (belowCost && !belowOk) return setError("This sells below the Unit Price (cost). Tick the box to confirm.");
    const changed = overridden || discount.kind !== "none";
    onAccept(
      changed
        ? {
            overrideCents: overridden ? unit : null,
            discount,
            reason: overridden && !newRetail ? reason.trim() : "",
            belowCostOk: belowCost && belowOk,
            ...(overridden && newRetail ? { newRetailPrice: true } : {}),
          }
        : undefined,
    );
  };

  return (
    <Modal title="Change price" onClose={onCancel}>
      <form className="pricebox" onSubmit={accept} noValidate>
        <p className="pricebox__desc">
          <strong>{product.name}</strong>
          <span className="muted">
            {" "}
            · Qty {showQty(qty)} · List price {amount(listCents)}
            {product.costCents > 0 && ` · Unit Price (cost) ${amount(product.costCents)}`}
          </span>
        </p>
        <label className="dialog__field">
          Uprc (price to charge)
          <input className="input num" inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} autoFocus={focus === "price"} onFocus={(e) => e.target.select()} />
        </label>
        {overridden && canNewRetail && (
          <div className="qtybox__kind" role="radiogroup" aria-label="What is this price?">
            <label className="check">
              <input type="radio" name="pb-what" checked={!newRetail} onChange={() => setNewRetail(false)} />
              <span>Only this invoice (special price, discount)</span>
            </label>
            <label className="check">
              <input type="radio" name="pb-what" checked={newRetail} onChange={() => setNewRetail(true)} />
              <span>New Retail Price of this item</span>
            </label>
            {newRetail && <small>Saved in Product Entry and Price history when you SAVE. Old sales keep their price.</small>}
          </div>
        )}
        {overridden && !newRetail && (
          <label className="dialog__field">
            Reason for the new price
            <input className="input" value={reason} maxLength={80} autoFocus={focus === "reason"} placeholder="suki, damaged, bulk order…" onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
        <fieldset className="pricebox__disc">
          <legend>Discount on this line</legend>
          <input className="input num" aria-label="Discount" inputMode="decimal" value={discText} placeholder="none" onChange={(e) => setDiscText(e.target.value)} autoFocus={focus === "disc"} onFocus={(e) => e.target.select()} />
          <label className="check">
            <input type="radio" name="pb-kind" checked={discKind === "amount"} onChange={() => setDiscKind("amount")} />
            <span>₱ pesos</span>
          </label>
          <label className="check">
            <input type="radio" name="pb-kind" checked={discKind === "percent"} onChange={() => setDiscKind("percent")} />
            <span>% percent</span>
          </label>
        </fieldset>
        <p className="pricebox__total">
          Tamount: <strong aria-label="Tamount">{amount(Math.max(0, net))}</strong>
          {off > 0 && <span className="muted"> ({amount(gross)} less {amount(off)})</span>}
        </p>
        {belowCost && (
          <label className="check pricebox__below">
            <input type="checkbox" checked={belowOk} onChange={(e) => setBelowOk(e.target.checked)} />
            <span>Yes, sell below the Unit Price (cost): {amount(net)} for {amount(costTotal)} worth of stock</span>
          </label>
        )}
        {error && (
          <p className="qtybox__error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog__actions">
          {start && (
            <button type="button" className="btn btn--ghost" onClick={() => onAccept(undefined)}>
              Back to list price
            </button>
          )}
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary">
            Accept
          </button>
        </div>
      </form>
    </Modal>
  );
}
