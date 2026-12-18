import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useIsAdmin } from "../auth/AuthGate";

/** Columns and totals only the admin sees. */
const PROFIT = /profit|margin/i;
import { expensesApi, salesApi, viewsApi, type ItemInsights, type PurchaseInsights, type Sale, type StoreSettings, type ViewColKind, type ViewKind, type ViewPage, type ViewQuery, type ViewSort } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, qty as showQty, today } from "../../lib/format";
import { daysIn, isoDay, todayPick, type DateRange, type PeriodPick } from "../../lib/period";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { PeriodPicker } from "../../components/PeriodPicker";
import { PrintList, type PrintJob } from "../../components/PrintList";
import { CashReturnDialog } from "./CashReturnDialog";
import { PurchaseInsightsPanel } from "./PurchaseInsightsPanel";
import { SalesInsightsPanel } from "./SalesInsightsPanel";
import { ReceiptDialog } from "../sales/ReceiptDialog";
import { amount } from "../billing/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const LINES = 200;
const MAX_DAYS = 3_700;
const DAY_MS = 86_400_000;
/** A printed list stops here; more = choose fewer days or Download CSV. */
const PRINT_MAX = 5_000;

export type Choice = { value: string; label: string };

/** One View screen: its words, its tabs (kinds), its Display buttons and its Select box. */
export type ViewConfig = {
  title: string;
  /** Tabs (PAID / UNPAID…); one kind = no tabs. */
  kinds: { kind: ViewKind; label: string }[];
  /** Display buttons, first = the default. */
  sorts: { sort: ViewSort; label: string }[];
  /** Select Description / Customer / Supplier. */
  filter?: { button: string; title: string; search: (query: string) => Promise<Choice[]> };
  /** How far back From starts: "today" or the first of this month. */
  start?: "today" | "month";
  /** To starts this many days after today (due dates ahead); 0 = today. */
  ahead?: number;
  empty: string;
  /** A click on a line shows its sale slip (default), or only picks it (for Edit / Delete). */
  onRow?: "slip" | "pick";
  /** Print Daily Expense: Edit (the Cash Return) and Delete of the picked expense. */
  expenseEdit?: boolean;
  /** Show a Table | Insights switch with visual shop analytics ("sales" or "purchase"). */
  insights?: "sales" | "purchase";
  /** Their printed list (`.frx`) in place of PRINT-Summary: its button, title, and which columns it prints. */
  print?: { button: string; title: string; cols: number[]; footer?: string };
};

function cellText(v: string | number | null, kind: ViewColKind): string {
  if (v === null || v === "") return "";
  if (kind === "date") return typeof v === "number" ? trandate(v) : String(v);
  if (kind === "cents") return typeof v === "number" ? amount(Math.round(v)).replace("₱", "") : String(v);
  if (kind === "qty") return typeof v === "number" ? showQty(v) : String(v);
  return String(v);
}

function daysFromToday(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function monthStart(): string {
  const d = today();
  return `${d.slice(0, 8)}01`;
}

function periodRange(p: PeriodPick): [string, string] {
  if (p.period === "year") return [`${p.year}-01-01`, `${p.year}-12-31`];
  if (p.period === "month") return [isoDay({ ...p, day: 1 }), isoDay({ ...p, day: daysIn(p.year, p.month) })];
  return [isoDay(p), isoDay(p)];
}

/** Select Description / Customer / Supplier: type to find, click one, Select (or All for everything). */
function Picker({ title, search, onPick, onClose }: { title: string; search: (q: string) => Promise<Choice[]>; onPick: (c: Choice | null) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [list, setList] = useState<Choice[] | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [picked, setPicked] = useState<Choice | null>(null);
  const load = useCallback(() => {
    let live = true;
    search(query)
      .then((l) => live && (setList(l), setError(null)))
      .catch((e) => live && setError(e as AppError));
    return () => {
      live = false;
    };
  }, [search, query]);
  useEffect(load, [load]);
  return (
    <Modal title={title} onClose={onClose}>
      <input className="input" aria-label="Find" placeholder="Type to find…" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} />
      {error && <ErrorBanner error={error} onRetry={load} />}
      <ul className="view__pick" aria-label={title}>
        {list === null && !error && <li className="muted">Loading…</li>}
        {list?.length === 0 && <li className="muted">No match.</li>}
        {list?.map((c) => (
          <li key={c.value}>
            <button type="button" className={`btn btn--ghost${picked?.value === c.value ? " is-pick" : ""}`} aria-pressed={picked?.value === c.value} onClick={() => setPicked(c)} onDoubleClick={() => onPick(c)}>
              {c.label}
            </button>
          </li>
        ))}
      </ul>
      <div className="dialog__actions">
        <button className="btn" onClick={() => onPick(null)}>
          All
        </button>
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn--primary" disabled={!picked} onClick={() => onPick(picked)}>
          Select
        </button>
      </div>
    </Modal>
  );
}

/**
 * Modern Monitoring / Report / Utility View screen: clean card frame with summary total tiles at top, Daily / Monthly /
 * Yearly PeriodPicker alongside custom Trandate dates, segmented tabs, dense clickable table (plus visual Shop Insights
 * tab on View Sales Per Item), and CSV / Print / Edit / Delete / Exit pinned in the footer.
 */
export function ViewScreen({
  config,
  store,
  onExit,
  mode: controlledMode,
  onModeChange,
  hideModeSwitch = false,
  topTabs,
  range: startRange,
  onRangeChange,
}: {
  config: ViewConfig;
  store: StoreSettings | null;
  onExit: () => void;
  mode?: "table" | "insights";
  onModeChange?: (next: "table" | "insights") => void;
  hideModeSwitch?: boolean;
  topTabs?: ReactNode;
  /** The period to start on (another tab's), and where to report changes so the next tab keeps it. */
  range?: DateRange | undefined;
  onRangeChange?: (r: DateRange) => void;
}) {
  const [kind, setKind] = useState<ViewKind>(config.kinds[0]!.kind);
  const [sort, setSort] = useState<ViewSort>(config.sorts[0]!.sort);
  const [from, setFrom] = useState(startRange?.from ?? (config.start === "today" ? today() : monthStart()));
  const [to, setTo] = useState(startRange?.to ?? (config.ahead ? daysFromToday(config.ahead) : today()));
  const [periodPick, setPeriodPick] = useState<PeriodPick>(
    () =>
      startRange?.pick ?? {
        ...todayPick(),
        period: config.start === "today" ? "day" : "month",
      },
  );
  const [periodOn, setPeriodOn] = useState(startRange?.periodOn ?? !config.ahead);
  const rangeChanged = useRef(onRangeChange);
  rangeChanged.current = onRangeChange;
  useEffect(() => rangeChanged.current?.({ pick: periodPick, from, to, periodOn }), [periodPick, from, to, periodOn]);
  const [localMode, setLocalMode] = useState<"table" | "insights">(controlledMode ?? "table");
  const mode = controlledMode ?? localMode;
  const setMode = (next: "table" | "insights") => {
    setLocalMode(next);
    onModeChange?.(next);
  };
  const [filter, setFilter] = useState<Choice | null>(null);
  const [picking, setPicking] = useState(false);
  const [page, setPage] = useState<ViewPage | null>(null);
  const [insights, setInsights] = useState<ItemInsights | null>(null);
  const [purchaseInsights, setPurchaseInsights] = useState<PurchaseInsights | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState<Sale | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [job, setJob] = useState<PrintJob | null>(null);
  const endPrint = useCallback(() => setJob(null), []);
  const request = useRef(0);
  const insReq = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const insBox = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const bad = !from || !to || to < from || (dayRange(to)[1] - dayRange(from)[0]) / DAY_MS > MAX_DAYS;
  const query = useCallback((): ViewQuery => ({ kind, sort, fromMs: dayRange(from)[0], toMs: dayRange(to)[1], filter: filter?.value ?? null }), [kind, sort, from, to, filter]);

  const pickPeriod = (next: PeriodPick) => {
    const [f, t] = periodRange(next);
    setPeriodPick(next);
    setPeriodOn(true);
    setFrom(f);
    setTo(t);
    setSaved(null);
  };

  const load = useCallback(async () => {
    if (bad) return;
    const id = ++request.current;
    setLoading(true);
    setError(null);
    setPick(null);
    try {
      const p = await viewsApi.page(query(), 0, LINES);
      if (id === request.current) setPage(p);
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [bad, query]);
  useEffect(() => void load(), [load]);

  const loadInsights = useCallback(async () => {
    if (!config.insights || mode !== "insights" || bad) return;
    const id = ++insReq.current;
    setInsightsLoading(true);
    try {
      const fid = filter ? Number(filter.value) : null;
      const cleanId = fid !== null && Number.isFinite(fid) ? fid : null;
      if (config.insights === "sales" && viewsApi.itemInsights) {
        const data = await viewsApi.itemInsights(dayRange(from)[0], dayRange(to)[1], cleanId);
        if (id === insReq.current) setInsights(data);
      } else if (config.insights === "purchase" && viewsApi.purchaseInsights) {
        const data = await viewsApi.purchaseInsights(dayRange(from)[0], dayRange(to)[1], cleanId);
        if (id === insReq.current) setPurchaseInsights(data);
      }
    } catch (e) {
      if (id === insReq.current) setError(e as AppError);
    } finally {
      if (id === insReq.current) setInsightsLoading(false);
    }
  }, [config.insights, mode, bad, from, to, filter]);
  useEffect(() => void loadInsights(), [loadInsights]);

  const loadMore = useCallback(async () => {
    if (!page || moreBusy || loading || page.rows.length >= page.totalRows) return;
    const id = request.current;
    setMoreBusy(true);
    try {
      const next = await viewsApi.page(query(), page.rows.length, LINES);
      if (id === request.current) setPage((p) => (p ? { ...p, rows: [...p.rows, ...next.rows] } : p));
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      setMoreBusy(false);
    }
  }, [page, moreBusy, loading, query]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && void loadMore(), { root: box.current, rootMargin: "600px" });
    watch.observe(target);
    return () => watch.disconnect();
  }, [loadMore]);

  const exportCsv = async () => {
    const label = from === to ? from : `${from.replaceAll("-", "")}-${to.replaceAll("-", "")}`;
    setBusy(true);
    try {
      setSaved(await viewsApi.exportCsv(query(), -new Date(dayRange(from)[0]).getTimezoneOffset(), label));
      setError(null);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const printLines = async () => {
    if (!page || !config.print) return;
    if (page.totalRows > PRINT_MAX) {
      setError({ kind: "invalid", message: `Too many lines to print (${page.totalRows.toLocaleString("en-PH")}). Choose fewer days, or use Download CSV.` });
      return;
    }
    setBusy(true);
    try {
      const rows = [...page.rows];
      while (rows.length < page.totalRows) {
        const next = await viewsApi.page(query(), rows.length, 500);
        if (next.rows.length === 0) break;
        rows.push(...next.rows);
      }
      const p = config.print;
      setError(null);
      setJob({
        heading: [store?.storeName ?? "Store", store?.address ?? "", config.kinds.length > 1 && tab ? `${p.title} · ${tab.label}` : p.title, page.dated ? `From ${trandate(dayRange(from)[0])} to ${trandate(dayRange(to)[0])}${filter ? ` · ${filter.label}` : ""}` : ""].filter(Boolean),
        columns: p.cols.map((c) => ({ label: cols[c]?.label ?? "", num: cols[c]?.kind === "cents" || cols[c]?.kind === "qty" })),
        rows: rows.map((r) => p.cols.map((c) => cellText(r.cells[c] ?? null, cols[c]?.kind ?? "text"))),
        totals: page.totals.map((t) => [t.label.replace(/=+>$/, "").trim(), t.kind === "qty" ? showQty(t.value) : amount(Math.round(t.value))]),
        footer: p.footer,
      });
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const removePicked = async () => {
    const link = pick === null ? null : page?.rows[pick]?.link;
    if (link == null) return;
    setBusy(true);
    try {
      await expensesApi.remove(link);
      setConfirmDelete(false);
      await load();
    } catch (e) {
      setConfirmDelete(false);
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const openSlip = async (i: number) => {
    setPick(i);
    if (config.onRow === "pick") return;
    const link = page?.rows[i]?.link;
    if (link == null) return;
    try {
      setSlip(await salesApi.get(link));
    } catch (e) {
      setError(e as AppError);
    }
  };

  const tab = config.kinds.find((k) => k.kind === kind);
  const rangeText = from === to ? trandate(dayRange(from)[0]) : `${trandate(dayRange(from)[0])} to ${trandate(dayRange(to)[0])}`;
  // Profit is for the admin only (owner, 2026-12-18): its column and total are left out for other levels.
  const isAdmin = useIsAdmin();
  const allCols = page?.columns ?? [];
  const keepCol = allCols.map((c) => isAdmin || !PROFIT.test(c.label));
  const cols = allCols.filter((_, j) => keepCol[j]);
  const totals = (page?.totals ?? []).filter((t) => isAdmin || !PROFIT.test(t.label));
  const showDates = page?.dated !== false;

  const selectKind = (next: ViewKind) => {
    setMode("table");
    setKind(next);
    if ((next === "supplierDue" || next === "supplierChecks") && to <= today()) {
      setTo(daysFromToday(30));
      setPeriodOn(false);
    }
  };

  return (
    <section className="page--desk" aria-labelledby="view-title">
      <h1 id="view-title" className="sr-only">
        {config.title}
        {config.kinds.length > 1 && tab ? ` · ${tab.label}` : ""}
      </h1>

      <div className="work work--fill">
        <div className="work__pane salesview__pane">
          <div className="work__head">
            <h2>
              {topTabs ? "Customer Sales" : config.title}
              {!topTabs && config.kinds.length > 1 && tab && mode === "table" ? ` · ${tab.label}` : ""}
            </h2>
            <div className="salesview__head-right">
              {topTabs}
              {!topTabs && !hideModeSwitch && (config.kinds.length > 1 || config.insights) && (
                <div className="segmented" role="tablist" aria-label="Show">
                  {config.kinds.length > 1 ? (
                    config.kinds.map((k) => (
                      <button key={k.kind} type="button" role="tab" aria-selected={mode === "table" && k.kind === kind} className={`segmented__item${mode === "table" && k.kind === kind ? " is-on" : ""}`} onClick={() => selectKind(k.kind)}>
                        {k.label}
                      </button>
                    ))
                  ) : (
                    <button type="button" role="tab" aria-selected={mode === "table"} className={`segmented__item${mode === "table" ? " is-on" : ""}`} onClick={() => setMode("table")}>
                      Table
                    </button>
                  )}
                  {config.insights && isAdmin && (
                    <button type="button" role="tab" aria-selected={mode === "insights"} className={`segmented__item${mode === "insights" ? " is-on" : ""}`} onClick={() => setMode("insights")}>
                      Insights
                    </button>
                  )}
                </div>
              )}
              <span className="work__state">
                {loading ? "Loading…" : page ? `${page.totalRows.toLocaleString("en-PH")} ${page.totalRows === 1 ? "line" : "lines"}${showDates ? ` · ${rangeText}` : ""}` : rangeText}
              </span>
            </div>
          </div>

          {mode === "table" && totals.length > 0 && (
            <dl className="salesview__stats" style={{ gridTemplateColumns: `repeat(${Math.min(4, totals.length)}, minmax(0, 1fr))` }} aria-label="Summary totals">
              {totals.map((t) => {
                const clean = t.label.replace(/=+>$/, "").trim();
                const accent = /profit|balance|expense/i.test(clean);
                return (
                  <div key={t.label} className={`salesview__stat${accent ? " salesview__stat--profit" : ""}`}>
                    <dt>{clean}</dt>
                    <dd aria-label={clean}>{t.kind === "qty" || t.kind === "int" ? showQty(t.value) : amount(Math.round(t.value))}</dd>
                  </div>
                );
              })}
            </dl>
          )}

          <div className="salesview__bar">
            {showDates && <PeriodPicker pick={periodPick} onPick={pickPeriod} idPrefix="vw" active={periodOn} />}
            <fieldset className="salesview__dates" hidden={!showDates}>
              <legend className="sr-only">Trandate</legend>
              <span className="label">Trandate</span>
              <input
                type="date"
                className="input"
                aria-label="From"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPeriodOn(false);
                  setSaved(null);
                }}
              />
              <span className="muted">to</span>
              <input
                type="date"
                className="input"
                aria-label="To"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPeriodOn(false);
                  setSaved(null);
                }}
              />
            </fieldset>
            {topTabs && config.kinds.length > 1 && (
              <div className="segmented" role="tablist" aria-label="Show">
                {config.kinds.map((k) => (
                  <button key={k.kind} type="button" role="tab" aria-selected={k.kind === kind} className={`segmented__item${k.kind === kind ? " is-on" : ""}`} onClick={() => selectKind(k.kind)}>
                    {k.label}
                  </button>
                ))}
              </div>
            )}
            {mode === "table" &&
              config.sorts.length > 1 &&
              config.sorts.map((s) => (
                <button key={s.sort} type="button" className={`btn${sort === s.sort ? " btn--primary" : ""}`} aria-pressed={sort === s.sort} onClick={() => setSort(s.sort)} disabled={loading}>
                  {s.label}
                </button>
              ))}
            {config.filter && (
              <button type="button" className="btn" onClick={() => setPicking(true)}>
                {config.filter.button}
              </button>
            )}
            {filter && (
              <span className="view__chip">
                {filter.label}{" "}
                <button type="button" className="btn btn--link" aria-label={`Show all, not only ${filter.label}`} onClick={() => setFilter(null)}>
                  ×
                </button>
              </span>
            )}
          </div>

          {bad && <p className="field__error">Check the dates: "to" must be on or after "from".</p>}
          {saved && (
            <p className="muted pay__note" role="status">
              Saved to {saved}
            </p>
          )}
          {error && <ErrorBanner error={error} onRetry={() => void (mode === "insights" ? loadInsights() : load())} />}

          {mode === "insights" && config.insights ? (
            <div className="ins__scroll" ref={insBox}>
              {config.insights === "sales" ? (
                <SalesInsightsPanel
                  data={insights}
                  loading={insightsLoading}
                  rangeText={rangeText}
                  filterLabel={filter?.label ?? null}
                  onPickProduct={(id, label) => {
                    setFilter({ value: String(id), label });
                    insBox.current?.scrollTo?.({ top: 0 });
                  }}
                  onClearFilter={() => {
                    setFilter(null);
                    insBox.current?.scrollTo?.({ top: 0 });
                  }}
                  onShowTable={() => setMode("table")}
                />
              ) : (
                <PurchaseInsightsPanel
                  data={purchaseInsights}
                  loading={insightsLoading}
                  rangeText={rangeText}
                  filterLabel={filter?.label ?? null}
                  onPickSupplier={(id, label) => {
                    setFilter({ value: String(id), label });
                    insBox.current?.scrollTo?.({ top: 0 });
                  }}
                  onClearFilter={() => {
                    setFilter(null);
                    insBox.current?.scrollTo?.({ top: 0 });
                  }}
                  onShowTable={() => setMode("table")}
                />
              )}
            </div>
          ) : (
            <div className="work__list work__list--dense salesview__list" ref={box}>
              <table className="table table--click salesview__table" aria-label={config.title}>
                <thead>
                  <tr>
                    {cols.map((c) => (
                      <th key={c.label} className={c.kind === "cents" || c.kind === "qty" ? "num" : undefined}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(page === null || loading) && !error && (
                    <tr>
                      <td colSpan={Math.max(cols.length, 1)} className="muted" role="status">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {!loading && page?.rows.length === 0 && (
                    <tr>
                      <td colSpan={Math.max(cols.length, 1)} className="muted">
                        {config.empty}
                        {page?.dated === false ? "." : ` (${rangeText}${filter ? `, ${filter.label}` : ""}).`}
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    page?.rows.map((r, i) => (
                      <tr key={i} tabIndex={0} className={i === pick ? "is-pick" : undefined} aria-selected={i === pick} onClick={() => void openSlip(i)} onKeyDown={(e) => e.key === "Enter" && void openSlip(i)} title={r.link != null && config.onRow !== "pick" ? "Show the slip" : undefined}>
                        {r.cells.filter((_, j) => keepCol[j] ?? true).map((v, j) => {
                          const colKind = cols[j]?.kind ?? "text";
                          const isNum = colKind === "cents" || colKind === "qty";
                          const zero = colKind === "cents" && Number(v) === 0;
                          return (
                            <td key={j} className={`${isNum ? "num" : ""}${zero ? " muted" : ""}`}>
                              {cellText(v, colKind)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                </tbody>
              </table>
              <div ref={sentinel} aria-hidden="true" />
              {page && page.totalRows > page.rows.length && (
                <p className="billing__more muted">
                  Showing {page.rows.length.toLocaleString("en-PH")} of {page.totalRows.toLocaleString("en-PH")} lines (the totals count them all); scroll for more.{" "}
                  <button type="button" className="btn btn--ghost" onClick={() => void loadMore()} disabled={moreBusy}>
                    {moreBusy ? "Loading…" : "Show more"}
                  </button>
                </p>
              )}
            </div>
          )}

          <div className="desk__end">
            <div className="work__bar salesview__footbar">
              <span className="muted pay__note">
                {mode === "insights"
                  ? config.insights === "purchase"
                    ? "Click any supplier bar to inspect that supplier's deliveries and spending."
                    : "Click any item bar to inspect that item's buyers and restocks."
                  : config.expenseEdit
                    ? "Click an expense row to record Cash Return (Edit) or Delete it."
                    : config.onRow === "pick"
                      ? "Click a row to highlight it."
                      : "Click a sale row to view its slip."}
              </span>
              <span className="salesview__spacer" />
              {config.expenseEdit && (
                <>
                  <button type="button" className="btn" disabled={pick === null || busy} onClick={() => setEditing(true)}>
                    Edit
                  </button>
                  <button type="button" className="btn btn--danger-quiet" disabled={pick === null || busy} onClick={() => setConfirmDelete(true)}>
                    Delete
                  </button>
                </>
              )}
              <button type="button" className="btn" onClick={() => void exportCsv()} disabled={busy || !page || page.totalRows === 0}>
                {busy ? "Saving…" : "Download CSV"}
              </button>
              {config.print ? (
                <button type="button" className="btn btn--primary" onClick={() => void printLines()} disabled={busy || !page || page.totalRows === 0}>
                  {config.print.button}
                </button>
              ) : (
                <button type="button" className="btn btn--primary" onClick={() => window.print()} disabled={!page}>
                  PRINT-Summary
                </button>
              )}
              <button type="button" className="btn btn--ghost" onClick={onExit}>
                Exit
              </button>
            </div>
          </div>
        </div>
      </div>

      {job && <PrintList job={job} onDone={endPrint} />}
      {editing && pick !== null && page?.rows[pick] && (
        <CashReturnDialog
          row={page.rows[pick]}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            void load();
          }}
        />
      )}
      {confirmDelete && pick !== null && page?.rows[pick] && (
        <Modal title="Delete this expense?" onClose={() => setConfirmDelete(false)} locked={busy}>
          <p>
            {String(page.rows[pick].cells[2] ?? "")} · Ref. no. {String(page.rows[pick].cells[1] || "none")} · {cellText(page.rows[pick].cells[3] ?? null, "cents")}. It can't be undone.
          </p>
          <div className="row">
            <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void removePicked()}>
              {busy ? "Deleting…" : "Delete"}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      {!slip && !job && (
        <div className="print-area print-only salesview__print">
          <h2>{store?.storeName ?? "Store"}</h2>
          <p>
            {config.title}
            {tab && config.kinds.length > 1 ? ` (${tab.label})` : ""} · {rangeText}
            {filter ? ` · ${filter.label}` : ""}
          </p>
          <p>{(page?.totalRows ?? 0).toLocaleString("en-PH")} lines</p>
          <table>
            <tbody>
              {page?.totals.map((t) => (
                <tr key={t.label}>
                  <td>{t.label.replace(/=+>$/, "").trim()}</td>
                  <td className="num">{t.kind === "qty" ? showQty(t.value) : amount(Math.round(t.value))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {picking && config.filter && (
        <Picker
          title={config.filter.title}
          search={config.filter.search}
          onClose={() => setPicking(false)}
          onPick={(c) => {
            setFilter(c);
            setPicking(false);
          }}
        />
      )}
      {slip && <ReceiptDialog sale={slip} store={store} title={`Inv. no ${slip.invRef || slip.receiptNo}`} onClose={() => setSlip(null)} />}
    </section>
  );
}
