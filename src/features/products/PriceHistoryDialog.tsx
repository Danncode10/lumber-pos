import { useCallback, useEffect, useState } from "react";
import { pricesApi, type PriceField, type PriceHistory, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";
import { qty as showQty } from "../../lib/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";
import { niceTicks, pesoShort } from "../reports/charts";

/** The old Stock Maintenance's names for each price. */
export const FIELD_LABEL: Record<PriceField, string> = {
  cash: "Cash Price",
  cost: "Unit Price",
  credit: "Credit",
  priceA: "Price A",
  priceB: "Price B",
};

const LEVEL_LABEL: Record<string, string> = { retail: "Retail", terms30: "Terms 30 Days", terms60: "Terms 60 Days", wholesale: "Whole Sale" };
const SOLD_ROWS = 50;

const W = 720;
const H = 220;
const PAD = { top: 12, right: 12, bottom: 24, left: 60 };

/** Step line of one price over time: it stays at a price until the next change, then up to now. */
function stepPath(points: [number, number][], x: (t: number) => number, y: (c: number) => number, end: number): string {
  if (points.length === 0) return "";
  let d = `M${x(points[0]![0])},${y(points[0]![1])}`;
  for (const [t, c] of points.slice(1)) d += `H${x(t)}V${y(c)}`;
  return `${d}H${x(end)}`;
}

/** Cash Price and Unit Price over time, with a dot for each sale at the price it was sold at. */
function PriceChart({ history, now }: { history: PriceHistory; now: number }) {
  const series = (f: PriceField): [number, number][] => history.changes.filter((c) => c.field === f).map((c) => [c.atMs, c.newCents]);
  const cash = series("cash");
  const cost = series("cost");
  const times = [...cash, ...cost].map((p) => p[0]).concat(history.sold.map((s) => s.atMs));
  if (times.length === 0) return null;
  const t0 = Math.min(...times);
  const t1 = Math.max(now, t0 + 86_400_000);
  const max = Math.max(1, ...cash.map((p) => p[1]), ...cost.map((p) => p[1]), ...history.sold.map((s) => s.priceCents));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
  const y = (c: number) => PAD.top + (1 - c / top) * (H - PAD.top - PAD.bottom);
  const dates = [t0, (t0 + t1) / 2, t1];

  return (
    <figure className="pricechart">
      <svg className="chart__svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cash Price and Unit Price over time">
        {ticks.map((t) => (
          <g key={t} className="chart__grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end">
              {pesoShort(t)}
            </text>
          </g>
        ))}
        {dates.map((t, i) => (
          <text key={t} className="chart__axis" x={x(t)} y={H - 6} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}>
            {trandate(t)}
          </text>
        ))}
        <path className="pricechart__cost" d={stepPath(cost, x, y, t1)} />
        <path className="pricechart__cash" d={stepPath(cash, x, y, t1)} />
        {history.sold.map((s, i) => (
          <circle key={i} className="pricechart__sold" cx={x(s.atMs)} cy={y(s.priceCents)} r={3}>
            <title>{`${trandate(s.atMs)} · sold at ${amount(s.priceCents)}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="pricechart__legend">
        <span className="pricechart__key pricechart__key--cash">Cash Price</span>
        <span className="pricechart__key pricechart__key--cost">Unit Price (cost)</span>
        <span className="pricechart__key pricechart__key--sold">Sold at (each sale)</span>
      </figcaption>
    </figure>
  );
}

type Props = { product: Product; onClose: () => void };

/**
 * Product Entry → Price history (owner's request): every change of the item's prices with the date,
 * a graph of Cash Price and Unit Price over time, and the prices it was actually sold at. Old sales keep
 * the price they were sold at, so there is no need for a second item to keep an old price.
 */
export function PriceHistoryDialog({ product, onClose }: Props) {
  const [history, setHistory] = useState<PriceHistory | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      setHistory(await pricesApi.history(product.id));
      setError(null);
    } catch (e) {
      setError(e as AppError);
    }
  }, [product.id]);

  useEffect(() => void load(), [load]);

  const changes = history ? [...history.changes].reverse() : [];
  const sold = history ? [...history.sold].reverse().slice(0, SOLD_ROWS) : [];

  return (
    <Modal title={`Price history: ${product.name}`} onClose={onClose} wide>
      <p className="dialog__text">
        {product.sku} · Cash Price <strong>{amount(product.priceCents)}</strong> · Unit Price <strong>{amount(product.costCents)}</strong>. Changing a
        price never changes old sales: each sale keeps the price it was sold at.
      </p>
      {error && <ErrorBanner error={error} onRetry={load} />}
      {!history && !error && (
        <p className="muted" role="status">
          Loading…
        </p>
      )}
      {history && (
        <>
          <PriceChart history={history} now={now} />

          <h3 className="pricehist__head">Price changes</h3>
          <div className="pricehist__table">
            <table className="table table--dense" aria-label="Price changes">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Price</th>
                  <th className="num">Old</th>
                  <th className="num">New</th>
                  <th>From</th>
                </tr>
              </thead>
              <tbody>
                {changes.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted">
                      No price changes yet.
                    </td>
                  </tr>
                )}
                {changes.map((c, i) => (
                  <tr key={i}>
                    <td>{trandate(c.atMs)}</td>
                    <td>{FIELD_LABEL[c.field]}</td>
                    <td className="num muted">{c.oldCents === null ? "first price" : amount(c.oldCents)}</td>
                    <td className="num strong">{amount(c.newCents)}</td>
                    <td className="muted">{[c.note, c.changedBy].filter(Boolean).join(" · ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="pricehist__head">Sold at</h3>
          <div className="pricehist__table">
            <table className="table table--dense" aria-label="Sold at">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Inv. no</th>
                  <th>Customer</th>
                  <th className="num">Qty</th>
                  <th className="num">Sold at</th>
                  <th className="num">Unit Cost</th>
                  <th>Price</th>
                </tr>
              </thead>
              <tbody>
                {sold.length === 0 && (
                  <tr>
                    <td colSpan={7} className="muted">
                      Not sold yet.
                    </td>
                  </tr>
                )}
                {sold.map((s, i) => (
                  <tr key={i}>
                    <td>{trandate(s.atMs)}</td>
                    <td>{s.invNo}</td>
                    <td>{s.customer || "Cash / Walk-in"}</td>
                    <td className="num">{showQty(s.qty)}</td>
                    <td className="num strong">{amount(s.priceCents)}</td>
                    <td className="num muted">{amount(s.costCents)}</td>
                    <td className="muted">{LEVEL_LABEL[s.level] ?? s.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {history.soldTotal > sold.length && (
            <p className="muted">
              Showing the newest {sold.length} of {history.soldTotal.toLocaleString("en-PH")} sales. Monitoring → Stock Movement lists them all.
            </p>
          )}
        </>
      )}
      <div className="dialog__actions">
        <button type="button" className="btn" onClick={onClose} autoFocus>
          Close
        </button>
      </div>
    </Modal>
  );
}
