import { useCallback, useEffect, useMemo, useState } from "react";
import { productsApi, reportsApi, salesApi, type ExportKind, type Period, type Product, type Report, type Sale, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { PAYMENT_LABELS, dateTime, peso, qty } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Icon } from "../../components/Icon";
import { ReceiptDialog } from "../sales/ReceiptDialog";
import { BarChart, BarList } from "./charts";
import { bucketName, bucketTitle, daysIn, isFuture, isoDay, monthName, periodLabel, periodTitle, shift, toRange, todayPick, type PeriodPick } from "./period";

const PERIODS: { id: Period; label: string }[] = [
  { id: "day", label: "Daily" },
  { id: "month", label: "Monthly" },
  { id: "year", label: "Yearly" },
];

const CHART_TITLE = { day: "Sales by hour", month: "Sales by day", year: "Sales by month" } as const;
const TICK_EVERY = { day: 3, month: 1, year: 1 } as const;
/** The list shows the newest sales; the CSV always has all of them. */
const LIST_LIMIT = 1000;

/**
 * Reports: pick a day, month or year → totals, charts, every transaction (click to see and
 * reprint the slip), CSV downloads, and Print / Save as PDF for the owner.
 */
export function ReportsScreen({ store }: { store: StoreSettings | null }) {
  const [pick, setPick] = useState<PeriodPick>(() => todayPick());
  const [report, setReport] = useState<Report | null>(null);
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [low, setLow] = useState<Product[]>([]);
  const [error, setError] = useState<AppError | null>(null);
  const [open, setOpen] = useState<Sale | null>(null);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const range = useMemo(() => toRange(pick), [pick]);

  const load = useCallback(async () => {
    setError(null);
    setReport(null);
    setSales(null);
    try {
      const [r, list, lowStock] = await Promise.all([reportsApi.get(range), salesApi.list(range.fromMs, range.toMs), productsApi.lowStock()]);
      setReport(r);
      setSales(list);
      setLow(lowStock);
    } catch (e) {
      setError(e as AppError);
    }
  }, [range]);

  useEffect(() => {
    void load();
    setSaved(null);
  }, [load]);

  const openSale = async (id: number) => {
    try {
      setOpen(await salesApi.get(id));
    } catch (e) {
      setError(e as AppError);
    }
  };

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

  const now = new Date();
  const next = shift(pick, 1);
  const years = Array.from({ length: 8 }, (_, i) => now.getFullYear() - i);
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
        <div className="row row--wrap no-print">
          <div className="segmented" role="group" aria-label="Report period">
            {PERIODS.map((p) => (
              <button key={p.id} type="button" className={`segmented__item${pick.period === p.id ? " is-on" : ""}`} aria-pressed={pick.period === p.id} onClick={() => setPick({ ...pick, period: p.id })}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="row row--wrap no-print report__pickers">
        <button type="button" className="btn" aria-label="Previous" onClick={() => setPick(shift(pick, -1))}>
          ‹
        </button>
        {pick.period === "day" && (
          <>
            <label htmlFor="r-day" className="sr-only">
              Day
            </label>
            <input
              id="r-day"
              type="date"
              className="input report__date"
              value={isoDay(pick)}
              max={isoDay(todayPick())}
              onChange={(e) => {
                const [y, m, d] = e.target.value.split("-").map(Number);
                if (y && m && d) setPick({ ...pick, year: y, month: m - 1, day: d });
              }}
            />
          </>
        )}
        {pick.period === "month" && (
          <>
            <label htmlFor="r-month" className="sr-only">
              Month
            </label>
            <select id="r-month" className="input report__select" value={pick.month} onChange={(e) => setPick({ ...pick, month: Number(e.target.value), day: Math.min(pick.day, daysIn(pick.year, Number(e.target.value))) })}>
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
            <label htmlFor="r-year" className="sr-only">
              Year
            </label>
            <select id="r-year" className="input report__select" value={pick.year} onChange={(e) => setPick({ ...pick, year: Number(e.target.value) })}>
              {(years.includes(pick.year) ? years : [pick.year, ...years]).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </>
        )}
        <button type="button" className="btn" aria-label="Next" disabled={isFuture(next, now)} onClick={() => setPick(next)}>
          ›
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => setPick(todayPick(pick.period))}>
          Today
        </button>
        <span className="report__spacer" />
        <button type="button" className="btn" disabled={busy || !hasSales} onClick={() => void exportCsv("sales")}>
          {exporting === "sales" ? "Saving…" : "Download sales CSV"}
        </button>
        <button type="button" className="btn" disabled={busy || !hasSales} onClick={() => void exportCsv("items")}>
          {exporting === "items" ? "Saving…" : "Download items CSV"}
        </button>
        <button type="button" className="btn btn--primary" disabled={!report} onClick={printReport}>
          Print / Save as PDF
        </button>
      </div>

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
              <p className="form__hint">Item amounts before sale discounts.</p>
            </div>
          </div>

          <div className="panel-box">
            <h2 className="panel-box__title">Best sellers</h2>
            <BarList
              label="Best-selling products"
              rows={report.topProducts.map((p) => ({ id: p.sku, label: p.name, detail: `${p.sku} · ${qty(p.qty)} ${p.unit} sold`, cents: p.totalCents }))}
            />
          </div>

          <div className="panel-box report__transactions">
            <h2 className="panel-box__title">Transactions ({s!.count.toLocaleString("en-PH")})</h2>
            {sales && s!.count > sales.length && (
              <p className="form__hint">
                Showing the newest {LIST_LIMIT.toLocaleString("en-PH")}. Download the sales CSV for all {s!.count.toLocaleString("en-PH")}.
              </p>
            )}
            {sales && (
              <div className="table-wrap">
                <table className="table table--click">
                  <thead>
                    <tr>
                      <th>Slip #</th>
                      <th>Date and time</th>
                      <th>Customer</th>
                      <th>Payment</th>
                      <th className="num">Items</th>
                      <th className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sales.map((sale) => (
                      <tr
                        key={sale.id}
                        tabIndex={0}
                        aria-label={`Slip ${sale.receiptNo}, ${peso(sale.totals.totalCents)}`}
                        onClick={() => void openSale(sale.id)}
                        onKeyDown={(e) => e.key === "Enter" && void openSale(sale.id)}
                      >
                        <td>{sale.receiptNo}</td>
                        <td>{dateTime(sale.createdAt)}</td>
                        <td>{sale.customer || <span className="muted">Walk-in</span>}</td>
                        <td>{PAYMENT_LABELS[sale.paymentMethod]}</td>
                        <td className="num">{sale.itemCount}</td>
                        <td className="num">{peso(sale.totals.totalCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="form__hint no-print">Click a sale to see its slip and print it again.</p>
          </div>
        </>
      )}

      {low.length > 0 && (
        <div className="panel-box no-print">
          <h2 className="panel-box__title">Low stock ({low.length})</h2>
          <ul className="plain-list">
            {low.map((p) => (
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

      {open && <ReceiptDialog sale={open} store={store} title={`Sales slip #${open.receiptNo}`} onClose={() => setOpen(null)} />}
    </section>
  );
}
