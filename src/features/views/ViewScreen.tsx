import { useCallback, useEffect, useRef, useState } from "react";
import { salesApi, viewsApi, type Sale, type StoreSettings, type ViewColKind, type ViewKind, type ViewPage, type ViewQuery, type ViewSort } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, qty as showQty, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { ReceiptDialog } from "../sales/ReceiptDialog";
import { amount } from "../billing/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const LINES = 200;
const MAX_DAYS = 3_700;
const DAY_MS = 86_400_000;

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

  const openSlip = async (i: number) => {
    setPick(i);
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
        <fieldset className="salesview__dates">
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
                  {config.empty} ({rangeText}{filter ? `, ${filter.label}` : ""}).
                </td>
              </tr>
            )}
            {!loading &&
              page?.rows.map((r, i) => (
                <tr key={i} className={i === pick ? "is-pick" : ""} aria-selected={i === pick} onClick={() => void openSlip(i)} title={r.link != null ? "Show the slip" : undefined}>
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
          <button type="button" className="btn" onClick={() => window.print()} disabled={!page}>
            PRINT-Summary
          </button>
          <button type="button" className="btn" onClick={onExit}>
            Exit
          </button>
        </div>
      </div>

      {!slip && (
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
