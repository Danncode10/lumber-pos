/** Amounts in the old screens' layout (two decimals, "0.00" for nothing) with a peso sign: "₱1,234.50". */
export function amount(cents: number): string {
  const text = (Math.abs(cents) / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${cents < 0 ? "-" : ""}₱${text}`;
}
