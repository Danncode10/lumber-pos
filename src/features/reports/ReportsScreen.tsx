import { useCallback, useEffect, useMemo, useState } from "react";
import { productsApi, reportsApi, type ExportKind, type LowStock, type Report, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { PAYMENT_LABELS, peso, qty } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Icon } from "../../components/Icon";
import { BarChart, BarList } from "./charts";
import { bucketName, bucketTitle, periodLabel, periodTitle, toRange, todayPick, type PeriodPick } from "../../lib/period";
import { PeriodPicker } from "../../components/PeriodPicker";


const CHART_TITLE = { day: "Sales by hour", month: "Sales by day", year: "Sales by month" } as const;
const TICK_EVERY = { day: 3, month: 1, year: 1 } as const;

/**
 * Reports: pick a day, month or year → totals, charts, best sellers, CSV downloads, and
 * Print / Save as PDF for the owner. Each sale and its slip are in Transactions.
 */
export function ReportsScreen({ store }: { store: StoreSettings | null }) {
  const [pick, setPick] = useState<PeriodPick>(() => todayPick());
  const [report, setReport] = useState<Report | null>(null);
  const [low, setLow] = useState<LowStock>({ items: [], total: 0, notCounted: 0 });
  const [error, setError] = useState<AppError | null>(null);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const range = useMemo(() => toRange(pick), [pick]);

  const load = useCallback(async () => {
    setError(null);
    setReport(null);
    try {
      const [r, lowStock] = await Promise.all([reportsApi.get(range), productsApi.lowStock()]);
      setReport(r);
      setLow(lowStock);
    } catch (e) {
      setError(e as AppError);
    }
  }, [range]);

  useEffect(() => {
    void load();
    setSaved(null);
  }, [load]);


  const exportCsv = async (kind: ExportKind) => {
    setExporting(kind);
    setSaved(null);
    setError(null);
    try {
      setSaved(await reportsApi.exportCsv(range, kind, periodLabel(pick)));
    } catch (e) {
      setError(e as AppError);
    } finally {
      setExporting(null);
    }
  };

  const printReport = () => {
    // Print only the report (not the app around it); the browser's dialog also offers "Save as PDF".
    document.body.classList.add("print-report");
    const done = () => {
      document.body.classList.remove("print-report");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  };

  const s = report?.summary;
  const hasSales = (s?.count ?? 0) > 0;
  const busy = exporting !== null;

  return (
    <section className="page report" aria-labelledby="reports-title">
      <header className="page__head">
        <div>
          <h1 id="reports-title">Reports</h1>
          <p className="muted report__period">
            {store?.storeName && <span className="print-only">{store.storeName} · </span>}
            {periodTitle(pick)}
          </p>
        </div>
      </header>

      <PeriodPicker pick={pick} onPick={setPick} idPrefix="r">
        <button type="button" className="btn" disabled={busy || !hasSales} onClick={() => void exportCsv("sales")}>
          {exporting === "sales" ? "Saving…" : "Download sales CSV"}
        </button>
        <button type="button" className="btn" disabled={busy || !hasSales} onClick={() => void exportCsv("items")}>
          {exporting === "items" ? "Saving…" : "Download items CSV"}
        </button>
        <button type="button" className="btn btn--primary" disabled={!report} onClick={printReport}>
          Print / Save as PDF
        </button>
      </PeriodPicker>

      {saved && (
        <p className="banner banner--ok no-print" role="status">
          Saved to your Downloads folder: <span className="selectable">{saved}</span>
        </p>
      )}
      {error && <ErrorBanner error={error} onRetry={report ? undefined : load} />}
      {!report && !error && (
        <p className="muted" role="status">
          Loading…
        </p>
      )}

      {s && (
        <div className="tiles">
          <div className="tile">
            <span className="tile__label">Total sales</span>
            <strong className="tile__value">{peso(s.totalCents)}</strong>
          </div>
          <div className="tile">
            <span className="tile__label">Transactions</span>
            <strong className="tile__value">{s.count.toLocaleString("en-PH")}</strong>
          </div>
          <div className="tile">
            <span className="tile__label">Average sale</span>
            <strong className="tile__value">{peso(s.count ? Math.round(s.totalCents / s.count) : 0)}</strong>
          </div>
          <div className="tile">
            <span className="tile__label">VAT included</span>
            <strong className="tile__value">{peso(s.vatCents)}</strong>
          </div>
          <div className="tile">
            <span className="tile__label">Discounts given</span>
            <strong className="tile__value">{peso(s.discountCents)}</strong>
          </div>
        </div>
      )}

      {report && !hasSales && (
        <div className="empty">
          <span className="empty__icon">
            <Icon name="receipt" />
          </span>
          <p>No sales in {periodTitle(pick)}.</p>
          <p className="muted">Pick another {pick.period}, or sell something on the Sell tab.</p>
        </div>
      )}

      {report && hasSales && (
        <>
          <div className="panel-box">
            <h2 className="panel-box__title">{CHART_TITLE[pick.period]}</h2>
            <BarChart
              label={CHART_TITLE[pick.period]}
              buckets={report.series}
              name={(k) => bucketName(pick.period, k)}
              title={(k) => bucketTitle(pick, k)}
              tickEvery={pick.period === "month" ? (report.series.length > 16 ? 2 : 1) : TICK_EVERY[pick.period]}
            />
          </div>

          <div className="report__grid">
            <div className="panel-box">
              <h2 className="panel-box__title">Payment methods</h2>
              <BarList
                label="Sales by payment method"
                rows={s!.byMethod.map((m) => ({ id: m.method, label: PAYMENT_LABELS[m.method], detail: `${m.count} ${m.count === 1 ? "sale" : "sales"}`, cents: m.totalCents }))}
              />
            </div>
            <div className="panel-box">
              <h2 className="panel-box__title">Sales by category</h2>
              <BarList label="Sales by category" rows={report.byCategory.map((c) => ({ id: c.category, label: c.category, cents: c.totalCents }))} />
              <p className="form__hint">What was charged, after discounts: adds up to Total sales.</p>
            </div>
          </div>

          <div className="panel-box">
            <h2 className="panel-box__title">Best sellers</h2>
            <BarList
              label="Best-selling products"
              rows={report.topProducts.map((p) => ({ id: p.sku, label: p.name, detail: `${p.sku} · ${qty(p.qty)} ${p.unit} sold`, cents: p.totalCents }))}
            />
          </div>

          <p className="form__hint no-print">Each sale and its slip, and the expenses, are in the Transactions tab.</p>
        </>
      )}

      {low.total > 0 && (
        <div className="panel-box no-print">
          <h2 className="panel-box__title">
            Low stock ({low.total.toLocaleString("en-PH")}){low.total > low.items.length ? `: the ${low.items.length} furthest below their warn level` : ""}
          </h2>
          <ul className="plain-list">
            {low.items.map((p) => (
              <li key={p.id}>
                <span>{p.name}</span>
                <span className="is-low">
                  {qty(p.stock)} {p.unit} left
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

    </section>
  );
}
