import { useCallback, useEffect, useState } from "react";
import { productsApi, salesApi, type Product, type Sale, type StoreSettings, type Summary } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { PAYMENT_LABELS, dateTime, dayRange, peso, qty, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Icon } from "../../components/Icon";
import { ReceiptDialog } from "./ReceiptDialog";

/** One day's sales: totals, by payment method, the list (click to reprint), and low stock. */
export function SalesScreen({ store }: { store: StoreSettings | null }) {
  const [day, setDay] = useState(today());
  const [summary, setSummary] = useState<Summary | null>(null);
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [low, setLow] = useState<Product[]>([]);
  const [error, setError] = useState<AppError | null>(null);
  const [open, setOpen] = useState<Sale | null>(null);

  const load = useCallback(async () => {
    const [from, to] = dayRange(day);
    try {
      const [s, list, lowStock] = await Promise.all([salesApi.summary(from, to), salesApi.list(from, to), productsApi.lowStock()]);
      setSummary(s);
      setSales(list);
      setLow(lowStock);
      setError(null);
    } catch (e) {
      setError(e as AppError);
    }
  }, [day]);

  useEffect(() => {
    void load();
  }, [load]);

  const openSale = async (id: number) => {
    try {
      setOpen(await salesApi.get(id));
    } catch (e) {
      setError(e as AppError);
    }
  };

  return (
    <section className="page" aria-labelledby="sales-title">
      <header className="page__head">
        <h1 id="sales-title">Sales</h1>
        <div className="field field--inline">
          <label htmlFor="day">Day</label>
          <input id="day" type="date" className="input" value={day} max={today()} onChange={(e) => setDay(e.target.value || today())} />
        </div>
      </header>

      {error && <ErrorBanner error={error} onRetry={load} />}

      {summary && (
        <div className="tiles">
          <div className="tile">
            <span className="tile__label">Total sales</span>
            <strong className="tile__value">{peso(summary.totalCents)}</strong>
          </div>
          <div className="tile">
            <span className="tile__label">Transactions</span>
            <strong className="tile__value">{summary.count}</strong>
          </div>
          <div className="tile">
            <span className="tile__label">VAT included</span>
            <strong className="tile__value">{peso(summary.vatCents)}</strong>
          </div>
          <div className="tile">
            <span className="tile__label">Discounts given</span>
            <strong className="tile__value">{peso(summary.discountCents)}</strong>
          </div>
        </div>
      )}

      {summary && summary.byMethod.length > 0 && (
        <p className="muted">
          {summary.byMethod.map((m) => `${PAYMENT_LABELS[m.method]} ${peso(m.totalCents)} (${m.count})`).join(" · ")}
        </p>
      )}

      {sales === null && !error && <p className="muted" role="status">Loading…</p>}
      {sales?.length === 0 && (
        <div className="empty">
          <span className="empty__icon">
            <Icon name="receipt" />
          </span>
          <p>No sales on this day.</p>
        </div>
      )}
      {sales && sales.length > 0 && (
        <div className="table-wrap">
          <table className="table table--click">
            <thead>
              <tr>
                <th>Slip #</th>
                <th>Time</th>
                <th>Customer</th>
                <th>Payment</th>
                <th className="num">Items</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((s) => (
                <tr key={s.id} tabIndex={0} onClick={() => void openSale(s.id)} onKeyDown={(e) => e.key === "Enter" && void openSale(s.id)}>
                  <td>{s.receiptNo}</td>
                  <td>{dateTime(s.createdAt)}</td>
                  <td>{s.customer || <span className="muted">Walk-in</span>}</td>
                  <td>{PAYMENT_LABELS[s.paymentMethod]}</td>
                  <td className="num">{s.itemCount}</td>
                  <td className="num">{peso(s.totals.totalCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {low.length > 0 && (
        <div className="panel-box">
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

      {open && <ReceiptDialog sale={open} store={store} onClose={() => setOpen(null)} />}
    </section>
  );
}
