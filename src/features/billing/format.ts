/** Amounts the way the old billing window shows them: no peso sign, two decimals ("1,234.50", ".00" as "0.00"). */
export function amount(cents: number): string {
  return (cents / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Quantities with two decimals, like the old grids ("3.00"). */
export function qty2(n: number): string {
  return n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
}
