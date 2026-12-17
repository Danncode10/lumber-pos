import { useCallback, useEffect, useRef, useState } from "react";
import { NOBODY, reportsApi, salesApi, type EntryPage, type People, type Period, type Sale, type StoreSettings, type Who } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { PAYMENT_LABELS, dayRange, qty as showQty, today } from "../../lib/format";
import { daysIn, isoDay, todayPick, type PeriodPick } from "../../lib/period";
import { ErrorBanner } from "../../components/ErrorBanner";
import { PeriodPicker } from "../../components/PeriodPicker";
import { ReceiptDialog } from "../sales/ReceiptDialog";
import { amount } from "../billing/format";

/** Trandate like the old grid: MM/DD/YYYY. */
export function trandate(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}/${d.getFullYear()}`;
}

const DAY_MS = 86_400_000;

/** First and last calendar day ("YYYY-MM-DD") covered by a Daily / Monthly / Yearly pick. */
function periodRange(p: PeriodPick): [string, string] {
  if (p.period === "year") return [`${p.year}-01-01`, `${p.year}-12-31`];
  if (p.period === "month") return [isoDay({ ...p, day: 1 }), isoDay({ ...p, day: daysIn(p.year, p.month) })];
  return [isoDay(p), isoDay(p)];
}

/** byAgent: Monitoring → View Customer Sales-Agent (their vhsale002, 8.4): the same screen with SALES AGENT and
 * ENCODER, each with its own Display. */
/** Who works here now first; names found only on old sales after them, so old sales can still be looked up. */
function Names({ staff, all }: { staff: string[]; all: string[] }) {
  const now = new Set(staff.map((n) => n.toLowerCase()));
  const old = all.filter((n) => !now.has(n.toLowerCase()));
  const options = (names: string[]) =>
    names.map((n) => (
      <option key={n} value={n}>
        {n}
      </option>
    ));
  return (
    <>
      {staff.length > 0 && <optgroup label="Staff now">{options(staff)}</optgroup>}
      {old.length > 0 && <optgroup label="Only on old sales">{options(old)}</optgroup>}
    </>
  );
}

type Props = { store: StoreSettings | null; onExit: () => void; byAgent?: boolean };

/**
 * Monitoring → View Customer Sales Entry: a copy of the old screen (vhsale). Trandate from / to,
 * Display by Description, Daily / Monthly / Yearly period buttons, one row per item sold, Total Cash /
 * Cost / Credit / Profit, PRINT-Summary and Exit. Ours adds Download sales CSV and a click on a row
 * shows its slip. Owner, 2026-12-06: typed Trandates show at once (no Display button) and grey out
 * Daily / Monthly / Yearly; Display by Description is an on / off sort.
 */
export function ViewSalesEntryScreen({ store, onExit, byAgent = false }: Props) {
  const [periodPick, setPeriodPick] = useState<PeriodPick>(() => todayPick());
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [byDescription, setByDescription] = useState(false);
  /** False once Trandate from / to were typed: Daily / Monthly / Yearly are greyed. */
  const [periodOn, setPeriodOn] = useState(true);
  const [shown, setShown] = useState<{ from: string; to: string; byDescription: boolean; who: Who }>({ from: today(), to: today(), byDescription: false, who: NOBODY });
  /** View Customer Sales-Agent: the names in SALES AGENT / ENCODER and what is picked there. */
  const [people, setPeople] = useState<People | null>(null);
  const [agent, setAgent] = useState("");
  const [encoder, setEncoder] = useState("");
  useEffect(() => {
    if (!byAgent) return;
    salesApi
      .people()
      .then(setPeople)
      .catch((e: AppError) => setError(e));
  }, [byAgent]);
  const [page, setPage] = useState<EntryPage | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const [slip, setSlip] = useState<Sale | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Next page loading (infinite scroll). */
  const [moreBusy, setMoreBusy] = useState(false);
  /** Counts loads: an answer for an older Trandate (‹ › clicked quickly) is dropped. */
  const request = useRef(0);
  const gridBox = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const range = (f: string, t: string): [number, number] => [dayRange(f)[0], dayRange(t)[1]];
  const bad = (f: string, t: string) => !f || !t || t < f || range(f, t)[1] - range(f, t)[0] > 367 * DAY_MS;
  const badRange = bad(from, to);

  const load = useCallback(async () => {
    const [start, end] = [dayRange(shown.from)[0], dayRange(shown.to)[1]];
    const id = ++request.current;
    setLoading(true);
    try {
      // The newest lines first; more come while scrolling (a year never loads at once).
      const first = await salesApi.entries(start, end, shown.byDescription, 0, 200, shown.who);
      if (id !== request.current) return;
      setPage(first);
      setPick(null);
      setError(null);
      gridBox.current?.scrollTo?.({ top: 0 });
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [shown]);

  useEffect(() => void load(), [load]);

  const loadMore = useCallback(async () => {
    if (!page || moreBusy || loading || page.rows.length >= page.totalRows) return;
    const id = request.current;
    setMoreBusy(true);
    try {
      const next = await salesApi.entries(dayRange(shown.from)[0], dayRange(shown.to)[1], shown.byDescription, page.rows.length, 200, shown.who);
      if (id !== request.current) return;
      setPage((p) => (p ? { ...p, rows: [...p.rows, ...next.rows] } : p));
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      setMoreBusy(false);
    }
  }, [page, moreBusy, loading, shown]);

  // Near the bottom of the grid: load the next page.
  useEffect(() => {
    const target = sentinel.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && void loadMore(), {
      root: gridBox.current,
      rootMargin: "600px",
    });
    watch.observe(target);
    return () => watch.disconnect();
  }, [loadMore]);

  /** Typing a Trandate shows that range at once (when it is a right range) and greys the period buttons. */
  const typeDates = (f: string, t: string) => {
    setFrom(f);
    setTo(t);
    setPeriodOn(false);
    if (bad(f, t)) return;
    setSaved(null);
    setShown((s) => ({ ...s, from: f, to: t, byDescription }));
  };

  const toggleByDescription = () => {
    const desc = !byDescription;
    setByDescription(desc);
    setSaved(null);
    setShown((s) => ({ ...s, byDescription: desc }));
  };

  const pickPeriod = (next: PeriodPick) => {
    const [f, t] = periodRange(next);
    setPeriodPick(next);
    setPeriodOn(true);
    setFrom(f);
    setTo(t);
    setSaved(null);
    setShown((s) => ({ ...s, from: f, to: t, byDescription }));
  };

  const exportCsv = async () => {
    const [start, end] = range(shown.from, shown.to);
    const days = Math.round((end - start) / DAY_MS);
    const period: Period = days <= 1 ? "day" : days <= 31 ? "month" : "year";
    const label = shown.from === shown.to ? shown.from : `${shown.from.replaceAll("-", "")}-${shown.to.replaceAll("-", "")}`;
    setBusy(true);
    try {
      setSaved(await reportsApi.exportCsv({ period, fromMs: start, toMs: end, tzOffsetMin: -new Date(start).getTimezoneOffset() }, "salesEntry", label));
      setError(null);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const openSlip = async (i: number) => {
    setPick(i);
    const row = page?.rows[i];
    if (!row) return;
    try {
      setSlip(await salesApi.get(row.saleId));
    } catch (e) {
      setError(e as AppError);
    }
  };

  const t = page?.totals;
  const whoText = shown.who.agent ? `SALES AGENT ${shown.who.agent}` : shown.who.encoder ? `ENCODER ${shown.who.encoder}` : "";
  const rangeText = shown.from === shown.to ? trandate(dayRange(shown.from)[0]) : `${trandate(dayRange(shown.from)[0])} to ${trandate(dayRange(shown.to)[0])}`;

  return (
    <section className="salesview" aria-labelledby="salesview-title">
      <h1 id="salesview-title" className="sr-only">
        {byAgent ? "View Customer Sales Entry - Agent" : "View Customer Sales Entry"}
      </h1>

      <div className="salesview__top">
        <fieldset className="salesview__dates">
          <legend>Trandate</legend>
          <input type="date" className="input" aria-label="Trandate from" value={from} max={today()} onChange={(e) => typeDates(e.target.value, to)} />
          <span>to</span>
          <input type="date" className="input" aria-label="Trandate to" value={to} max={today()} onChange={(e) => typeDates(from, e.target.value)} />
        </fieldset>
        {!byAgent && (
        <button
          type="button"
          className={`btn${byDescription ? " btn--primary" : ""}`}
          aria-pressed={byDescription}
          title="Sort the lines by Description instead of by day and Inv. no"
          onClick={toggleByDescription}
          disabled={loading}
        >
          Display by Description
        </button>
        )}
        <PeriodPicker pick={periodPick} onPick={pickPeriod} idPrefix="sv" active={periodOn} />
        <span className="salesview__spacer" />
        {!byAgent && (
        <button type="button" className="btn" onClick={() => void exportCsv()} disabled={busy || !page || page.totalRows === 0}>
          {busy ? "Saving…" : "Download sales CSV"}
        </button>
        )}
      </div>
      {byAgent && (
        <div className="salesview__top" aria-label="Sales agent and encoder">
          <label htmlFor="sv-agent">SALES AGENT</label>
          <select id="sv-agent" className="input" value={agent} onChange={(e) => setAgent(e.target.value)} disabled={!people}>
            <option value="">(everyone)</option>
            {people && <Names staff={people.staff} all={people.agents} />}
          </select>
          <button type="button" className="btn" aria-label="Display SALES AGENT" disabled={loading} onClick={() => setShown((s) => ({ ...s, who: { agent, encoder: "" } }))}>
            Display
          </button>
          <label htmlFor="sv-encoder">ENCODER</label>
          <select id="sv-encoder" className="input" value={encoder} onChange={(e) => setEncoder(e.target.value)} disabled={!people}>
            <option value="">(everyone)</option>
            {people && <Names staff={people.staff} all={people.encoders} />}
          </select>
          <button type="button" className="btn" aria-label="Display ENCODER" disabled={loading} onClick={() => setShown((s) => ({ ...s, who: { agent: "", encoder } }))}>
            Display
          </button>
          {whoText && (
            <span className="muted" role="status">
              Showing {whoText}
            </span>
          )}
        </div>
      )}
      {badRange && <p className="salesview__warn">Check the Trandate: "to" must be on or after "from", at most one year.</p>}
      {saved && (
        <p className="muted" role="status">
          Saved to {saved}
        </p>
      )}
      {error && <ErrorBanner error={error} onRetry={load} />}

      <div className="salesview__grid" ref={gridBox}>
        <table className="billgrid billgrid--view" aria-label="Customer sales entries">
          <thead>
            <tr>
              <th>Trandate</th>
              <th>Inv. no</th>
              <th>Customer</th>
              <th>Description</th>
              <th className="num">Qty</th>
              <th className="num">Unit Cost</th>
              <th className="num">S-Price</th>
              <th className="num">Cash</th>
              <th className="num">Credit</th>
              <th className="num">Net</th>
              <th className="num">Freight</th>
              <th className="num">Cm</th>
              <th className="num">Tcm</th>
              <th>Mode of Payment</th>
              <th>Ref No.</th>
            </tr>
          </thead>
          <tbody>
            {page === null && !error && (
              <tr>
                <td colSpan={15} className="muted" role="status">
                  Loading…
                </td>
              </tr>
            )}
            {page?.rows.length === 0 && (
              <tr>
                <td colSpan={15} className="muted">
                  {whoText ? `No sales of ${whoText} on ${rangeText}.` : `No sales on ${rangeText}. Encode them in Transaction → Customer Sales Entry.`}
                </td>
              </tr>
            )}
            {page?.rows.map((r, i) => (
              <tr key={`${r.saleId}-${i}`} className={i === pick ? "is-pick" : ""} aria-selected={i === pick} onClick={() => void openSlip(i)} title="Show the slip">
                <td>{trandate(r.soldAt)}</td>
                <td>{r.invNo}</td>
                <td className="salesview__cust">{r.customer}</td>
                <td className="salesview__desc">{r.description}</td>
                <td className="num">{showQty(r.qty)}</td>
                <td className="num">{amount(r.unitCostCents)}</td>
                <td className="num">{amount(r.priceCents)}</td>
                <td className="num">{amount(r.cashCents)}</td>
                <td className="num">{amount(r.creditCents)}</td>
                <td className="num">{amount(r.netCents)}</td>
                <td className="num">{amount(r.freightCents)}</td>
                <td className="num">{amount(r.cmCents)}</td>
                <td className="num">{amount(r.tcmCents)}</td>
                <td>{PAYMENT_LABELS[r.paymentMethod as keyof typeof PAYMENT_LABELS] ?? r.paymentMethod}</td>
                <td>{r.reference}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div ref={sentinel} aria-hidden="true" />
        {page && page.totalRows > page.rows.length && (
          <p className="billing__more muted">
            Showing the newest {page.rows.length.toLocaleString("en-PH")} of {page.totalRows.toLocaleString("en-PH")} lines (the totals count them all); scroll for more.{" "}
            <button type="button" className="btn btn--ghost" onClick={() => void loadMore()} disabled={moreBusy}>
              {moreBusy ? "Loading…" : "Show more"}
            </button>
          </p>
        )}
      </div>

      <div className="salesview__bottom">
        <dl className="salesview__totals">
          <dt>Total Cash ===&gt;</dt>
          <dd aria-label="Total Cash">{amount(t?.cashCents ?? 0)}</dd>
          <dt>Total Credit ===&gt;</dt>
          <dd aria-label="Total Credit">{amount(t?.creditCents ?? 0)}</dd>
          <dt>Total Cost ===&gt;</dt>
          <dd aria-label="Total Cost">{amount(t?.costCents ?? 0)}</dd>
          <dt>Total Profit===&gt;</dt>
          <dd aria-label="Total Profit">{amount(t?.profitCents ?? 0)}</dd>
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

      {/* What PRINT-Summary prints (hidden on screen). */}
      {!slip && (
      <div className="print-area print-only salesview__print">
        <h2>{store?.storeName ?? "Store"}</h2>
        <p>
          Customer Sales Entry summary · {rangeText}
          {whoText ? ` · ${whoText}` : ""}
        </p>
        <p>{(page?.totalRows ?? 0).toLocaleString("en-PH")} lines</p>
        <table>
          <tbody>
            <tr><td>Total Cash</td><td className="num">{amount(t?.cashCents ?? 0)}</td></tr>
            <tr><td>Total Credit</td><td className="num">{amount(t?.creditCents ?? 0)}</td></tr>
            <tr><td>Total Cost</td><td className="num">{amount(t?.costCents ?? 0)}</td></tr>
            <tr><td>Total Profit</td><td className="num">{amount(t?.profitCents ?? 0)}</td></tr>
          </tbody>
        </table>
      </div>
      )}

      {slip && <ReceiptDialog sale={slip} store={store} title={`Inv. no ${slip.invRef || slip.receiptNo}`} onClose={() => setSlip(null)} />}
    </section>
  );
}
