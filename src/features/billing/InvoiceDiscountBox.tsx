import { useEffect, useState, type FormEvent } from "react";
import type { Discount } from "../../lib/api";
import { toCents } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { amount } from "./format";

/** The discount on the whole invoice and whether selling below cost was confirmed. */
export type InvoiceDiscount = { discount: Discount; belowCostOk: boolean };

type Props = {
  /** Sum of the lines' Tamount (after their own discounts). */
  subtotalCents: number;
  /** What the stock on the invoice cost (Unit Price × Qty of each line). */
  costCents: number;
  start: InvoiceDiscount | undefined;
  onAccept: (d: InvoiceDiscount | undefined) => void;
  onCancel: () => void;
};

const money = (cents: number) => (cents / 100).toFixed(2);

/** Centavos a discount takes off `gross` (the same rounding as `domain::sale`). */
export function discountOff(gross: number, d: Discount | undefined): number {
  if (!d || d.kind === "none") return 0;
  return d.kind === "percent" ? Math.round((gross * d.value) / 100) : d.value;
}

/**
 * Customer Sales Entry → click Discount under TOTAL DUE: a discount on the whole invoice, in pesos or
 * percent (like a line's Discount). Below the Unit Price (cost) asks for a tick first. The backend checks
 * it again on SAVE and shares it across the lines for Cash / Credit and profit.
 */
export function InvoiceDiscountBox({ subtotalCents, costCents, start, onAccept, onCancel }: Props) {
  const [kind, setKind] = useState<"amount" | "percent">(start?.discount.kind === "percent" ? "percent" : "amount");
  const [text, setText] = useState(() => {
    const d = start?.discount;
    if (!d || d.kind === "none") return "";
    return d.kind === "percent" ? String(d.value) : money(d.value);
  });
  const [belowOk, setBelowOk] = useState(start?.belowCostOk ?? false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [text, kind, belowOk]);

  const discount: Discount | null = (() => {
    if (text.trim() === "") return { kind: "none", value: 0 };
    if (kind === "percent") {
      const n = Number(text);
      return Number.isInteger(n) && n >= 1 && n <= 100 ? { kind: "percent", value: n } : null;
    }
    const c = toCents(text);
    return c !== null && c >= 0 ? { kind: "amount", value: c } : null;
  })();
  const off = discount ? discountOff(subtotalCents, discount) : 0;
  const net = subtotalCents - off;
  const belowCost = off > 0 && net < costCents;

  const accept = (e: FormEvent) => {
    e.preventDefault();
    if (!discount) return setError(kind === "percent" ? "Discount: a whole percent from 1 to 100." : "Discount: type an amount in pesos.");
    if (off > subtotalCents) return setError("The discount is more than the invoice.");
    if (belowCost && !belowOk) return setError("This sells the invoice below the Unit Price (cost). Tick the box to confirm.");
    onAccept(discount.kind === "none" || off === 0 ? undefined : { discount, belowCostOk: belowCost && belowOk });
  };

  return (
    <Modal title="Discount on the invoice" onClose={onCancel}>
      <form className="pricebox" onSubmit={accept} noValidate>
        <p className="pricebox__desc muted">Taken off the whole invoice, after the discounts on single lines.</p>
        <fieldset className="pricebox__disc">
          <legend>Discount on the whole invoice</legend>
          <input className="input num" aria-label="Discount" inputMode="decimal" value={text} placeholder="none" autoFocus onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} />
          <label className="check">
            <input type="radio" name="inv-disc-kind" checked={kind === "amount"} onChange={() => setKind("amount")} />
            <span>₱ pesos</span>
          </label>
          <label className="check">
            <input type="radio" name="inv-disc-kind" checked={kind === "percent"} onChange={() => setKind("percent")} />
            <span>% percent</span>
          </label>
        </fieldset>
        <p className="pricebox__total">
          TOTAL DUE: <strong aria-label="TOTAL DUE after discount">{amount(Math.max(0, net))}</strong>
          {off > 0 && <span className="muted"> ({amount(subtotalCents)} less {amount(off)})</span>}
        </p>
        {belowCost && (
          <label className="check pricebox__below">
            <input type="checkbox" checked={belowOk} onChange={(e) => setBelowOk(e.target.checked)} />
            <span>
              Yes, sell below the Unit Price (cost): {amount(net)} for {amount(costCents)} worth of stock
            </span>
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
              No discount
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
