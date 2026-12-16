/** TERMS of a CHARGE invoice, in the old program's words (Customer Sales Entry and the tablet). */
/** TERMS for any number of days: 45 → "45_DAYS" (the due date counts them from the invoice's Date). */
export const daysTerms = (days: number) => `${days}_DAYS`;
export const MAX_TERMS_DAYS = 365;

/** A day ("YYYY-MM-DD") so many days after another, and the days between two. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const daysBetween = (from: string, to: string) => Math.round((new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86_400_000);

export const CHARGE_TERMS = ["DATED_CHK", "7_DAYS", "15_DAYS", "30_DAYS", "45_DAYS", "60_DAYS", "65_DAYS", "75_DAYS", "90_DAYS", "100_DAYS", "120_DAYS", "150_DAYS"];
