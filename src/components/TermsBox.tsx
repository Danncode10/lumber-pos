import { useState } from "react";
import { CHARGE_TERMS, MAX_TERMS_DAYS, addDays, daysBetween, daysTerms } from "../lib/terms";

const OTHER = "__other";
/** The days of a TERMS like "45_DAYS"; null for CASH, DATED_CHK or nothing picked. */
export const termsDays = (terms: string) => {
  const m = /^(\d+)_DAYS$/.exec(terms);
  return m ? Number(m[1]) : null;
};
const dueText = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });

/**
 * TERMS of a CHARGE invoice (Customer Sales Entry, PC and tablet): the old list, plus **Other days…** for any number
 * of days or a picked **Due date** (the user, 2026-12-18). Saved the same way as the list ("45_DAYS"); the due date
 * counts from the invoice's Date and shows under the box.
 */
export function TermsBox({
  id,
  value,
  onChange,
  cash,
  date,
  inputClass = "",
}: {
  id?: string;
  value: string;
  onChange: (terms: string) => void;
  /** A CASH invoice: TERMS is CASH and can't change. */
  cash: boolean;
  /** The invoice's Date ("YYYY-MM-DD"). */
  date: string;
  inputClass?: string;
}) {
  const days = termsDays(value);
  const inList = CHARGE_TERMS.includes(value);
  /** "Other days or due date…" picked (a TERMS outside the list, e.g. from the Qty box's Other terms, shows it too). */
  const [picked, setPicked] = useState(false);
  const other = !inList && (picked || value !== "");
  /** What is typed in Days to pay (blank = what TERMS says). */
  const [daysText, setDaysText] = useState("");
  const setDays = (n: number | null, text: string) => {
    setDaysText(text);
    onChange(n !== null && n >= 1 && n <= MAX_TERMS_DAYS ? daysTerms(n) : "");
  };
  if (cash)
    return (
      <select id={id} className={inputClass} value="CASH" disabled aria-label={id ? undefined : "TERMS"}>
        <option value="CASH">CASH</option>
      </select>
    );
  return (
    <div className="termsbox">
      <select
        id={id}
        className={inputClass}
        aria-label={id ? undefined : "TERMS"}
        value={other ? OTHER : value}
        onChange={(e) => {
          if (e.target.value === OTHER) {
            setPicked(true);
            setDaysText("");
            onChange("");
          } else {
            setPicked(false);
            onChange(e.target.value);
          }
        }}
      >
        <option value="">Pick the terms</option>
        {CHARGE_TERMS.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
        <option value={OTHER}>Other days or due date…</option>
      </select>
      {other && (
        <div className="termsbox__other">
          <label>
            <span>Days to pay</span>
            <input
              className={inputClass}
              inputMode="numeric"
              value={daysText || (days !== null ? String(days) : "")}
              placeholder="e.g. 40"
              onChange={(e) => {
                const t = e.target.value.replace(/\D/g, "");
                setDays(t ? Number(t) : null, t);
              }}
            />
          </label>
          <label>
            <span>or Due date</span>
            <input
              className={inputClass}
              type="date"
              min={addDays(date, 1)}
              max={addDays(date, MAX_TERMS_DAYS)}
              value={days !== null ? addDays(date, days) : ""}
              onChange={(e) => {
                if (!e.target.value) return setDays(null, "");
                const n = daysBetween(date, e.target.value);
                setDays(n, String(n));
              }}
            />
          </label>
        </div>
      )}
      {days !== null && (
        <small className="termsbox__due">
          Due {dueText(addDays(date, days))} ({days} days)
        </small>
      )}
      {other && days === null && daysText !== "" && <small className="termsbox__due">1 to {MAX_TERMS_DAYS} days.</small>}
    </div>
  );
}
