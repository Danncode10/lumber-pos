import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { activityApi, type ActivityPage, type ActivityQuery, type ActivityRow, type StoreSettings, type Work } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dateTime, dayRange, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Pager } from "../../components/Pager";
import { ActivityDialog } from "./ActivityDialog";
import { PrintList, type PrintJob } from "../../components/PrintList";

const PAGE = 50;
const DAY_MS = 86_400_000;
/** A printed list stops here; more = fewer days, or Download CSV. */
const PRINT_MAX = 2_000;

type Period = "today" | "week" | "month" | "all" | "dates";
const PERIODS: { value: Period; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "week", label: "Last 7 days" },
  { value: "month", label: "Last 30 days" },
  { value: "all", label: "All" },
  { value: "dates", label: "Pick dates" },
];
const WORKS: { value: Work; label: string }[] = [
  { value: "selling", label: "Sales and returns" },
  { value: "deliveries", label: "Deliveries (purchases)" },
  { value: "items", label: "Items and prices" },
  { value: "stock", label: "Stock" },
  { value: "payments", label: "Payments and balances" },
  { value: "expenses", label: "Expenses" },
  { value: "people", label: "Customers and suppliers" },
  { value: "staff", label: "Staff and log on" },
  { value: "setup", label: "Setup and settings" },
];

const ymd = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const time = (ms: number) => new Date(ms).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });
const dayName = (ms: number) => {
  const text = new Date(ms).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  if (ymd(ms) === today()) return `Today, ${text}`;
  return ymd(ms) === ymd(dayRange(today())[0] - DAY_MS / 2) ? `Yesterday, ${text}` : text;
};
/** The color mark: something new, something taken away, or neither. */
const mark = (action: string) => (/deleted|removed|refused|disconnected/i.test(action) ? " is-gone" : /added|brought back/i.test(action) ? " is-new" : "");
const who = (r: ActivityRow) => r.username || "Nobody";

/** Utility → Activity Log (admin): who did what and when, the latest first, found by staff, kind of work, words or dates. */
export function ActivityLogScreen({ store, onExit }: { store: StoreSettings | null; onExit: () => void }) {
  const [find, setFind] = useState("");
  const [userId, setUserId] = useState<number | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [period, setPeriod] = useState<Period>("week");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<ActivityPage | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [job, setJob] = useState<PrintJob | null>(null);
  const endPrint = useCallback(() => setJob(null), []);
  const [open, setOpen] = useState<ActivityRow | null>(null);
  const request = useRef(0);

  const bad = period === "dates" && (!from || !to || to < from);
  const query = useCallback((): ActivityQuery => {
    const [start, end] = dayRange(today());
    const range: [number | null, number | null] =
      period === "all" ? [null, null] : period === "dates" ? [dayRange(from)[0], dayRange(to)[1]] : [start - (period === "week" ? 6 : period === "month" ? 29 : 0) * DAY_MS, end];
    return { fromMs: range[0], toMs: range[1], userId, work, find: find.trim() };
  }, [period, from, to, userId, work, find]);

  const load = useCallback(async () => {
    if (bad) return;
    const id = ++request.current;
    setError(null);
    try {
      const p = await activityApi.page(query(), offset, PAGE);
      if (id === request.current) setPage(p);
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    }
  }, [bad, query, offset]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 150);
    return () => clearTimeout(t);
  }, [load]);

  /** Any other question starts at its first page. */
  const ask = (change: () => void) => {
    change();
    setOffset(0);
    setSaved("");
  };
  const filtered = find.trim() !== "" || userId !== null || work !== null;
  const rangeText = period === "dates" ? `${from} to ${to}` : PERIODS.find((p) => p.value === period)!.label;

  const attempt = async (run: () => Promise<void>) => {
    setBusy(true);
    setSaved("");
    try {
      await run();
      setError(null);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };
  const exportCsv = () =>
    attempt(async () => {
      const label = period === "dates" ? `${from.replaceAll("-", "")}-${to.replaceAll("-", "")}` : today();
      setSaved(`Saved to ${await activityApi.exportCsv(query(), -new Date().getTimezoneOffset(), label)}`);
    });
  const print = () =>
    attempt(async () => {
      const rows: ActivityRow[] = [];
      const total = page?.total ?? 0;
      if (total > PRINT_MAX) throw { kind: "invalid", message: `Too many lines to print (${total.toLocaleString("en-PH")}). Choose fewer days or one staff, or use Download CSV.` } satisfies AppError;
      while (rows.length < total) {
        const next = await activityApi.page(query(), rows.length, 500);
        if (next.items.length === 0) break;
        rows.push(...next.items);
      }
      const staff = page?.staff.find((s) => s.id === userId)?.username;
      setJob({
        heading: [store?.storeName ?? "Store", "Activity Log", [rangeText, staff, WORKS.find((w) => w.value === work)?.label, find.trim() && `"${find.trim()}"`].filter(Boolean).join(" · ")],
        columns: ["Date", "Username", "Staff Name", "Activity", "Details"].map((label) => ({ label })),
        rows: rows.map((r) => [dateTime(r.at), who(r), r.staffName, r.action, r.detail]),
      });
    });

  return (
    <section className="page page--wide" aria-labelledby="activity-title">
      <header className="page__head">
        <h1 id="activity-title">Activity Log</h1>
      </header>
      <div className="work">
        <div className="work__body work__body--stack">
          <div className="work__pane">
            <div className="work__find activity__filters">
              <input className="input" type="search" autoFocus aria-label="Find" placeholder="Find an item, customer, invoice…" value={find} onChange={(e) => ask(() => setFind(e.target.value))} />
              <select className="input" aria-label="Staff" value={userId ?? ""} onChange={(e) => ask(() => setUserId(e.target.value ? Number(e.target.value) : null))}>
                <option value="">All staff</option>
                {page?.staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.username}
                    {s.active ? "" : " (removed)"}
                  </option>
                ))}
              </select>
              <select className="input" aria-label="Kind of work" value={work ?? ""} onChange={(e) => ask(() => setWork((e.target.value || null) as Work | null))}>
                <option value="">All kinds of work</option>
                {WORKS.map((w) => (
                  <option key={w.value} value={w.value}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="work__find activity__filters">
              <div className="segmented" role="radiogroup" aria-label="Days">
                {PERIODS.map((p) => (
                  <label key={p.value} className={`segmented__item segmented__item--radio${period === p.value ? " is-on" : ""}`}>
                    <input type="radio" name="activity-days" checked={period === p.value} onChange={() => ask(() => setPeriod(p.value))} />
                    {p.label}
                  </label>
                ))}
              </div>
              {period === "dates" && (
                <>
                  <input type="date" className="input" aria-label="From" value={from} max={today()} onChange={(e) => ask(() => setFrom(e.target.value))} />
                  <span>to</span>
                  <input type="date" className="input" aria-label="To" value={to} max={today()} onChange={(e) => ask(() => setTo(e.target.value))} />
                </>
              )}
              {page && !bad && page.total <= PAGE && (
                <span className="muted" role="status">
                  {page.total} {page.total === 1 ? "activity" : "activities"}
                </span>
              )}
              <span className="muted">Click a line to see what changed.</span>
              {page && !bad && <Pager offset={offset} limit={PAGE} total={page.total} onPage={setOffset} label="Activity pages" />}
            </div>
            {bad && <p className="is-low">The second date must be the same day or later.</p>}
            {saved && (
              <p className="muted" role="status">
                {saved}
              </p>
            )}
            {error && <ErrorBanner error={error} onRetry={() => void load()} />}
            <div className="work__list work__list--full activity__list">
              <table className="table table--click" aria-label="Activities">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Staff</th>
                    <th>Activity</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {(!page || page.items.length === 0) && !error && (
                    <tr>
                      <td colSpan={4} className="muted">
                        {!page ? "Loading…" : filtered ? "Nothing found. Try more days, or All staff." : "No activity on these days."}
                      </td>
                    </tr>
                  )}
                  {page?.items.map((r, i) => (
                    <Fragment key={r.id}>
                      {(i === 0 || ymd(page.items[i - 1]!.at) !== ymd(r.at)) && (
                        <tr className="activity__day">
                          <th colSpan={4} scope="colgroup">
                            {dayName(r.at)}
                          </th>
                        </tr>
                      )}
                      <tr tabIndex={0} title="See what changed" onClick={() => setOpen(r)} onKeyDown={(e) => e.key === "Enter" && setOpen(r)}>
                        <td className="nowrap">{time(r.at)}</td>
                        <td className="nowrap">
                          <strong>{who(r)}</strong>
                          {r.staffName && r.staffName !== r.username && <span className="muted"> {r.staffName}</span>}
                        </td>
                        <td className={`activity__what${mark(r.action)}`}>{r.action}</td>
                        <td className="activity__detail">{r.detail}</td>
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="work__foot">
          <div className="work__bar">
            <button type="button" className="btn" onClick={() => void print()} disabled={busy || bad || !page?.total}>
              Print
            </button>
            <button type="button" className="btn" onClick={() => void exportCsv()} disabled={busy || bad || !page?.total}>
              {busy ? "Working…" : "Download CSV"}
            </button>
            <button type="button" className="btn btn--ghost work__close" onClick={onExit}>
              Exit
            </button>
          </div>
        </div>
      </div>
      {open && <ActivityDialog row={open} onClose={() => setOpen(null)} />}
      {job && <PrintList job={job} onDone={endPrint} />}
    </section>
  );
}
