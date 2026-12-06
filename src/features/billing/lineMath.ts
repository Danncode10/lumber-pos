import type { Discount } from "../../lib/api";
import { toCents } from "../../lib/format";

/**
 * A line's amount as the screen previews it (the database works it out again on SAVE):
 * unit × qty, less the line's discount, and whether that sells below the Unit Price (cost).
 */
export function lineMath(unitCents: number, qty: number, discount: Discount | undefined, costCents: number, overridden: boolean) {
  const gross = Math.round(unitCents * qty);
  const off = !discount || discount.kind === "none" ? 0 : discount.kind === "percent" ? Math.round((gross * discount.value) / 100) : discount.value;
  const net = gross - off;
  const costTotal = Math.round(costCents * qty);
  const belowCost = costCents > 0 && net < costTotal && (overridden || off > 0);
  return { gross, off, net, costTotal, belowCost };
}

/**
 * What was typed in a Disc box: "" or "0" = no discount, "50" = ₱50.00, "5%" = 5 percent
 * (`percent` true reads a plain number as a percent). Null when it is not a valid discount.
 */
export function parseDisc(text: string, percent = false): Discount | null {
  const t = text.trim();
  if (t === "") return { kind: "none", value: 0 };
  if (percent || t.endsWith("%")) {
    const n = Number(t.replace(/%$/, "").trim());
    if (n === 0) return { kind: "none", value: 0 };
    return Number.isInteger(n) && n >= 1 && n <= 100 ? { kind: "percent", value: n } : null;
  }
  const c = toCents(t);
  if (c === null) return null;
  return c === 0 ? { kind: "none", value: 0 } : { kind: "amount", value: c };
}

/** What a Qty box holds: a number above 0 (½ and ¼ are common: half a kilo of nails), else null. */
export function parseQty(text: string): number | null {
  const n = Number(text.replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null;
}
