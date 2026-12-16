import { dayRange, today } from "../../lib/format";

const DAY_MS = 86_400_000;

/** "due in 3 days", "due today", "5 days late": by the calendar day, not the hour. */
export function dueText(dueAt: number, now = today()): { text: string; late: boolean } {
  const days = Math.floor((dueAt - dayRange(now)[0]) / DAY_MS);
  if (days === 0) return { text: "due today", late: false };
  const n = Math.abs(days).toLocaleString("en-PH");
  const unit = Math.abs(days) === 1 ? "day" : "days";
  return days > 0 ? { text: `due in ${n} ${unit}`, late: false } : { text: `${n} ${unit} late`, late: true };
}
