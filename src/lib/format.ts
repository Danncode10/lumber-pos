/** Display helpers. Display only: all money math happens in Rust, in centavos. */

const PESO = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

/** 123456 → "₱1,234.56" */
export function peso(cents: number): string {
  return PESO.format(cents / 100);
}

/** What the cashier typed ("1,250.5", "₱500") → centavos, or null if it isn't a number. */
export function toCents(input: string): number | null {
  const cleaned = input.replace(/[₱,\s]/g, "");
  if (cleaned === "" || !/^\d*\.?\d*$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? Math.round(value * 100) : null;
}

/** Quantity without trailing zeros: 2 → "2", 2.5 → "2.5", 1.234 → "1.234" */
export function qty(n: number): string {
  return Number(n.toFixed(3)).toLocaleString("en-PH", { maximumFractionDigits: 3 });
}

export function dateTime(ms: number): string {
  return new Date(ms).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
}

/** Start and end (ms) of the local calendar day containing `date` ("YYYY-MM-DD"). */
export function dayRange(date: string): [number, number] {
  const [y, m, d] = date.split("-").map(Number);
  const start = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getTime();
  const end = new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + 1).getTime();
  return [start, end];
}

/** Today as "YYYY-MM-DD" in local time. */
export function today(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}

/** Shown in place of a Stock on Hand nobody knows yet (owner's request: "NaN"). */
export const NOT_COUNTED = "NaN";
export const NOT_COUNTED_HINT = "Not counted yet: count it in the shop and enter the count (Product Entry → Edit).";

/** Stock on Hand as staff see it: the quantity, or NaN when it was never counted. */
export function stockText(p: { stock: number; stockCounted: boolean }): string {
  return p.stockCounted ? qty(p.stock) : NOT_COUNTED;
}

export const PAYMENT_LABELS = {
  Cash: "Cash",
  GCash: "GCash",
  Maya: "Maya",
  Card: "Card",
  BankTransfer: "Bank transfer",
  Charge: "Charge",
  MariBank: "MariBank",
  Cheque: "Cheque",
} as const;
