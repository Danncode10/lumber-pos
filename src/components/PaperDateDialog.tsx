import { useState } from "react";
import { papersApi, type PaperKind } from "../lib/api";
import type { AppError } from "../lib/errors";
import { today } from "../lib/format";
import { ErrorBanner } from "./ErrorBanner";
import { Field } from "./Field";
import { Modal } from "./Modal";

const ymd = (ms: number) => {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const shown = (ms: number) => new Date(ms).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });

/** `at` on another day, at the same time of the day. */
function onDay(at: number, date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(at);
  next.setFullYear(y!, m! - 1, d!);
  return next.getTime();
}
/** Whole days from one date to another (noon, so no clock change can shorten one). */
const daysBetween = (from: string, to: string) => Math.round((new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86_400_000);

/**
 * Change the date of the selected papers: all to one day, or (when they are of several days) moved together, so a week typed
 * with a wrong clock stays a week.
 */
export function PaperDateDialog({ kind, words, papers, onClose, onSaved }: { kind: PaperKind; words: { one: string; many: string }; papers: ReadonlyMap<string, number>; onClose: () => void; onSaved: (said: string) => void }) {
  const times = [...papers.values()];
  const first = Math.min(...times);
  const last = Math.max(...times);
  const several = ymd(first) !== ymd(last);
  const [date, setDate] = useState("");
  const [together, setTogether] = useState(true);
  /** Are you sure: asked before any date changes (the user, 2026-12-17). */
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const count = `${papers.size.toLocaleString("en-PH")} ${papers.size === 1 ? words.one : words.many}`;
  const move = (at: number) => {
    if (!several || !together) return onDay(at, date);
    const next = new Date(at);
    next.setDate(next.getDate() + daysBetween(ymd(first), date));
    return next.getTime();
  };
  // Today, but later than now: now.
  const right = (at: number) => (ymd(move(at)) === today() ? Math.min(move(at), Date.now()) : move(at));
  const future = date !== "" && ymd(move(last)) > today();

  const to = () => (several && together ? `${shown(move(first))} to ${shown(move(last))}` : shown(move(first)));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await papersApi.setDates(
        kind,
        [...papers].map(([invRef, at]) => ({ invRef, at: right(at) })),
      );
      onSaved(`Date of ${count} changed to ${to()}.`);
    } catch (e) {
      setError(e as AppError);
      setSure(false);
      setBusy(false);
    }
  };

  if (sure)
    return (
      <Modal title="Are you sure?" onClose={() => setSure(false)} locked={busy}>
        <p>
          The date of <strong>{count}</strong> will change:
        </p>
        <p>
          {shown(first)}
          {several && ` to ${shown(last)}`} → <strong>{to()}</strong>
        </p>
        {several && !together && <p className="is-low">They are from different days now. All of them will get the same date.</p>}
        <div className="dialog__actions">
          <button type="button" className="btn" autoFocus disabled={busy} onClick={() => setSure(false)}>
            No
          </button>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Yes"}
          </button>
        </div>
      </Modal>
    );

  return (
    <Modal title={`Change the date of ${count}`} onClose={onClose} locked={busy}>
      <p className="muted">
        Their date now: {shown(first)}
        {several && ` to ${shown(last)}`}
      </p>
      {several && (
        <div className="segmented" role="radiogroup" aria-label="How">
          {[
            { value: true, label: "Keep the days apart" },
            { value: false, label: "All on the same day" },
          ].map((o) => (
            <label key={o.label} className={`segmented__item segmented__item--radio${together === o.value ? " is-on" : ""}`}>
              <input type="radio" name="paper-how" checked={together === o.value} disabled={busy} onChange={() => setTogether(o.value)} />
              {o.label}
            </label>
          ))}
        </div>
      )}
      <Field
        id="paper-date"
        label={several && together ? `Right date of the first day (${shown(first)})` : "Right date"}
        hint={date && !future && several && together ? `They become ${shown(move(first))} to ${shown(move(last))}.` : undefined}
        error={future ? (several && together ? `The last one would be ${shown(move(last))}, a day still to come.` : "The date can't be in the future.") : undefined}
      >
        <input id="paper-date" className="input" type="date" autoFocus max={today()} disabled={busy} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      {error && <ErrorBanner error={error} onRetry={() => setSure(true)} />}
      <div className="dialog__actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" disabled={!date || future} onClick={() => setSure(true)}>
          {date ? `Change ${count}` : "Pick the right date first"}
        </button>
      </div>
    </Modal>
  );
}
