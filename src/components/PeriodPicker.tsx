/**
 * Daily / Monthly / Yearly, the day, month or year, ‹ › and Today. Used by Reports and
 * Transactions. `children` go at the right end of the row (downloads, print…).
 */
import type { ReactNode } from "react";
import type { Period } from "../lib/api";
import { daysIn, isFuture, isoDay, monthName, shift, todayPick, type PeriodPick } from "../lib/period";

const PERIODS: { id: Period; label: string }[] = [
  { id: "day", label: "Daily" },
  { id: "month", label: "Monthly" },
  { id: "year", label: "Yearly" },
];

/** `active` false: another range is shown (typed dates); the picker is greyed until it is used again. */
type Props = { pick: PeriodPick; onPick: (p: PeriodPick) => void; idPrefix: string; active?: boolean; children?: ReactNode };

export function PeriodPicker({ pick, onPick, idPrefix, active = true, children }: Props) {
  const now = new Date();
  const next = shift(pick, 1);
  const years = Array.from({ length: 8 }, (_, i) => now.getFullYear() - i);
  return (
    <div className={`row row--wrap no-print report__pickers${active ? "" : " is-off"}`}>
      <div className="segmented" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button key={p.id} type="button" className={`segmented__item${active && pick.period === p.id ? " is-on" : ""}`} aria-pressed={active && pick.period === p.id} onClick={() => onPick({ ...pick, period: p.id })}>
            {p.label}
          </button>
        ))}
      </div>
      <button type="button" className="btn" aria-label="Previous" onClick={() => onPick(shift(pick, -1))}>
        ‹
      </button>
      {pick.period === "day" && (
        <>
          <label htmlFor={`${idPrefix}-day`} className="sr-only">
            Day
          </label>
          <input
            id={`${idPrefix}-day`}
            type="date"
            className="input report__date"
            value={isoDay(pick)}
            max={isoDay(todayPick())}
            onChange={(e) => {
              const [y, m, d] = e.target.value.split("-").map(Number);
              if (y && m && d) onPick({ ...pick, year: y, month: m - 1, day: d });
            }}
          />
        </>
      )}
      {pick.period === "month" && (
        <>
          <label htmlFor={`${idPrefix}-month`} className="sr-only">
            Month
          </label>
          <select
            id={`${idPrefix}-month`}
            className="input report__select"
            value={pick.month}
            onChange={(e) => onPick({ ...pick, month: Number(e.target.value), day: Math.min(pick.day, daysIn(pick.year, Number(e.target.value))) })}
          >
            {Array.from({ length: 12 }, (_, m) => (
              <option key={m} value={m}>
                {monthName(m)}
              </option>
            ))}
          </select>
        </>
      )}
      {pick.period !== "day" && (
        <>
          <label htmlFor={`${idPrefix}-year`} className="sr-only">
            Year
          </label>
          <select id={`${idPrefix}-year`} className="input report__select" value={pick.year} onChange={(e) => onPick({ ...pick, year: Number(e.target.value) })}>
            {(years.includes(pick.year) ? years : [pick.year, ...years]).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </>
      )}
      <button type="button" className="btn" aria-label="Next" disabled={isFuture(next, now)} onClick={() => onPick(next)}>
        ›
      </button>
      <button type="button" className="btn btn--ghost" onClick={() => onPick(todayPick(pick.period))}>
        Today
      </button>
      {children && (
        <>
          <span className="report__spacer" />
          {children}
        </>
      )}
    </div>
  );
}
