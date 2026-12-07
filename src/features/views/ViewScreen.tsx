import { useCallback, useEffect, useRef, useState } from "react";
import { expensesApi, salesApi, viewsApi, type Sale, type StoreSettings, type ViewColKind, type ViewKind, type ViewPage, type ViewQuery, type ViewSort } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, qty as showQty, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { PrintList, type PrintJob } from "../../components/PrintList";
import { CashReturnDialog } from "./CashReturnDialog";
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
 * The Monitoring View screens (their vhsale1, vhsale7, vstktrns, vsreturn, vpreturn, expdsc, vsdue1, vspdunpd,
 * vppdunpd, hcpntry, hspntry): From / To on top, their Display buttons, Select…, the grid (newest first, more while
 * scrolling), the blue totals of the whole range, PRINT-Summary and Exit. Ours adds Download CSV and a click on a
 * sale's line shows its slip.
 */
export function ViewScreen({ config, store, onExit }: { config: ViewConfig; store: StoreSettings | null; onExit: () => void }) {
  const [kind, setKind] = useState<ViewKind>(config.kinds[0]!.kind);
  const [sort, setSort] = useState<ViewSort>(config.sorts[0]!.sort);
  const [from, setFrom] = useState(config.start === "today" ? today() : monthStart());
  const [to, setTo] = useState(config.ahead ? daysFromToday(config.ahead) : today());
  const [filter, setFilter] = useState<Choice | null>(null);
  const [picking, setPicking] = useState(false);
  const [page, setPage] = useState<ViewPage | null>(null);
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
  const box = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const bad = !from || !to || to < from || (dayRange(to)[1] - dayRange(from)[0]) / DAY_MS > MAX_DAYS;
  const query = useCallback((): ViewQuery => ({ kind, sort, fromMs: dayRange(from)[0], toMs: dayRange(to)[1], filter: filter?.value ?? null }), [kind, sort, from, to, filter]);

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
  const cols = page?.columns ?? [];

  return (
    <section className="salesview" aria-labelledby="view-title">
      <h1 id="view-title" className="entry__title">
        {config.title}
        {config.kinds.length > 1 && tab ? ` · ${tab.label}` : ""}
      </h1>
      {config.kinds.length > 1 && (
        <div className="row" role="tablist" aria-label="Show">
          {config.kinds.map((k) => (
            <button key={k.kind} type="button" role="tab" aria-selected={k.kind === kind} className={`btn${k.kind === kind ? " btn--primary" : ""}`} onClick={() => setKind(k.kind)}>
              {k.label}
            </button>
          ))}
        </div>
      )}
      <div className="salesview__top">
        <fieldset className="salesview__dates" hidden={page?.dated === false}>
          <legend>Trandate</legend>
          <input type="date" className="input" aria-label="From" value={from} onChange={(e) => (setFrom(e.target.value), setSaved(null))} />
          <span>to</span>
          <input type="date" className="input" aria-label="To" value={to} onChange={(e) => (setTo(e.target.value), setSaved(null))} />
        </fieldset>
        {config.sorts.map((s) => (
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
        <span className="salesview__spacer" />
        <button type="button" className="btn" onClick={() => void exportCsv()} disabled={busy || !page || page.totalRows === 0}>
          {busy ? "Saving…" : "Download CSV"}
        </button>
      </div>
      {bad && <p className="salesview__warn">Check the dates: "to" must be on or after "from".</p>}
      {saved && (
        <p className="muted" role="status">
          Saved to {saved}
        </p>
      )}
      {error && <ErrorBanner error={error} onRetry={() => void load()} />}

      <div className="salesview__grid" ref={box}>
        <table className="billgrid billgrid--view" aria-label={config.title}>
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
                <tr key={i} className={i === pick ? "is-pick" : ""} aria-selected={i === pick} onClick={() => void openSlip(i)} title={r.link != null && config.onRow !== "pick" ? "Show the slip" : undefined}>
                  {r.cells.map((v, j) => (
                    <td key={j} className={cols[j]?.kind === "cents" || cols[j]?.kind === "qty" ? "num" : undefined}>
                      {cellText(v, cols[j]?.kind ?? "text")}
                    </td>
                  ))}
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

      <div className="salesview__bottom">
        <dl className="salesview__totals">
          {page?.totals.map((t) => (
            <div key={t.label} className="view__total">
              <dt>{t.label}</dt>
              <dd aria-label={t.label.replace(/=+>$/, "").trim()}>{t.kind === "qty" ? showQty(t.value) : amount(Math.round(t.value))}</dd>
            </div>
          ))}
        </dl>
        <div className="salesview__buttons">
          {config.print ? (
            <button type="button" className="btn" onClick={() => void printLines()} disabled={busy || !page || page.totalRows === 0}>
              {config.print.button}
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => window.print()} disabled={!page}>
              PRINT-Summary
            </button>
          )}
          {config.expenseEdit && (
            <>
              <button type="button" className="btn" disabled={pick === null || busy} onClick={() => setEditing(true)}>
                Edit
              </button>
              <button type="button" className="btn btn--danger" disabled={pick === null || busy} onClick={() => setConfirmDelete(true)}>
                Delete
              </button>
            </>
          )}
          <button type="button" className="btn" onClick={onExit}>
            Exit
          </button>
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
