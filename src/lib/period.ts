/** The day, month or year a report covers, in the computer's local time. */
import type { Period, ReportRange } from "./api";

export type PeriodPick = { period: Period; year: number; month: number; day: number }; // month 0–11

/** Daily / Monthly / Yearly and the Trandate a screen shows; kept when a screen switches tabs. `periodOn` false: dates were typed. */
export type DateRange = { pick: PeriodPick; from: string; to: string; periodOn: boolean };

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function todayPick(period: Period = "day", now = new Date()): PeriodPick {
  return { period, year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

function bounds(p: PeriodPick): [Date, Date] {
  if (p.period === "year") return [new Date(p.year, 0, 1), new Date(p.year + 1, 0, 1)];
  if (p.period === "month") return [new Date(p.year, p.month, 1), new Date(p.year, p.month + 1, 1)];
  return [new Date(p.year, p.month, p.day), new Date(p.year, p.month, p.day + 1)];
}

export function toRange(p: PeriodPick): ReportRange {
  const [from, to] = bounds(p);
  return { period: p.period, fromMs: from.getTime(), toMs: to.getTime(), tzOffsetMin: -from.getTimezoneOffset() };
}

/** For file names: "2026-12-03", "2026-12" or "2026". */
export function periodLabel(p: PeriodPick): string {
  if (p.period === "year") return String(p.year);
  if (p.period === "month") return `${p.year}-${pad(p.month + 1)}`;
  return `${p.year}-${pad(p.month + 1)}-${pad(p.day)}`;
}

/** For headings: "Thursday, 3 December 2026", "December 2026" or "2026". */
export function periodTitle(p: PeriodPick): string {
  const [from] = bounds(p);
  if (p.period === "year") return String(p.year);
  if (p.period === "month") return from.toLocaleDateString("en-PH", { month: "long", year: "numeric" });
  return from.toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** The previous (-1) or next (+1) day, month or year. */
export function shift(p: PeriodPick, by: -1 | 1): PeriodPick {
  if (p.period === "year") return { ...p, year: p.year + by };
  if (p.period === "month") {
    const d = new Date(p.year, p.month + by, 1);
    return { ...p, year: d.getFullYear(), month: d.getMonth(), day: Math.min(p.day, daysIn(d.getFullYear(), d.getMonth())) };
  }
  const d = new Date(p.year, p.month, p.day + by);
  return { ...p, year: d.getFullYear(), month: d.getMonth(), day: d.getDate() };
}

/** True when the period has not fully started yet (nothing to show after today). */
export function isFuture(p: PeriodPick, now = new Date()): boolean {
  return bounds(p)[0].getTime() > now.getTime();
}

export function daysIn(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/** Short name of a chart bucket: "6 AM", "15", "Mar". */
export function bucketName(period: Period, key: number): string {
  if (period === "year") return MONTHS[key - 1] ?? String(key);
  if (period === "month") return String(key);
  const h = key % 12 === 0 ? 12 : key % 12;
  return `${h} ${key < 12 ? "AM" : "PM"}`;
}

/** Long name of a bucket for tooltips: "6–7 AM", "Dec 15", "March 2026". */
export function bucketTitle(p: PeriodPick, key: number): string {
  if (p.period === "year") return new Date(p.year, key - 1, 1).toLocaleDateString("en-PH", { month: "long", year: "numeric" });
  if (p.period === "month") return new Date(p.year, p.month, key).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });
  return `${bucketName("day", key)} – ${bucketName("day", (key + 1) % 24)}`;
}

export function monthName(month: number): string {
  return new Date(2000, month, 1).toLocaleDateString("en-PH", { month: "long" });
}

/** "YYYY-MM-DD" for a date input. */
export function isoDay(p: PeriodPick): string {
  return `${p.year}-${pad(p.month + 1)}-${pad(p.day)}`;
}
