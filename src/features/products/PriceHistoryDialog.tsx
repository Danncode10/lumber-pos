import { useCallback, useEffect, useState } from "react";
import { useIsAdmin } from "../auth/AuthGate";
import { pricesApi, type PriceField, type PriceHistory, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";
import { qty as showQty } from "../../lib/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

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
const H = 240;
const PAD = { top: 22, right: 16, bottom: 26, left: 60 };
const DAY = 86_400_000;
/** At most this many dates under the graph (more changes: every few). */
const MAX_DATE_LABELS = 7;

/** Grid lines that hug the prices shown (not from ₱0), so a change of a few pesos is easy to see. */
export function fitTicks(lo: number, hi: number): number[] {
  const span = Math.max(hi - lo, hi * 0.1, 100);
  const rough = (span * 1.4) / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= rough) ?? 10) * pow;
  const first = Math.max(0, Math.floor((lo - span * 0.2) / step) * step);
  const ticks: number[] = [];
  for (let t = first; t <= hi + span * 0.2 + step; t += step) ticks.push(t);
  return ticks;
}

/**
 * Retail (Cash) Price and Unit Price (cost) over time as steps, with the profit between them shaded
 * and written on each step (owner, 2026-12-06: "visually see the price change", "both, and how much
 * profit"). Each step (a time when either price was the same) gets the same width, however long it
 * lasted, so a change made today shows as clearly as one from last year; the dates of the changes are
 * underneath, "before" at the left edge and "now" at the right. Dots: each sale at its price.
 */
function PriceChart({ history, now }: { history: PriceHistory; now: number }) {
  // The profit shading and words are for the admin only (owner, 2026-12-18); both prices stay.
  const isAdmin = useIsAdmin();
  const series = (f: PriceField): [number, number][] => history.changes.filter((c) => c.field === f).map((c) => [c.atMs, c.newCents]);
  const cash = series("cash");
  const cost = series("cost");
  if (cash.length === 0 && history.sold.length === 0) return null;

  const start = Math.min(...cash.map((p) => p[0]), ...cost.map((p) => p[0]), ...history.sold.map((s) => s.atMs), now);
  // Moments where either price changed (after its first price): the boundaries between steps.
  const cuts = [...new Set([...cash.slice(1), ...cost.slice(1)].map((p) => p[0]))].sort((p, q) => p - q);
  const bounds = [start, ...cuts, Math.max(now, start + DAY)];
  const steps = bounds.length - 1;
  const slot = (W - PAD.left - PAD.right) / steps;
  /** Where a moment falls: inside the step it belongs to, in proportion to the time in it. */
  const x = (t: number) => {
    let j = 0;
    while (j < steps - 1 && t >= bounds[j + 1]!) j++;
    const a = bounds[j]!;
    const b = bounds[j + 1]!;
    const f = b > a ? Math.min(1, Math.max(0, (t - a) / (b - a))) : 0;
    return PAD.left + (j + f) * slot;
  };
  /** A price during step j: its last change at or before the step's start (else its first price). */
  const at = (pts: [number, number][], j: number): number | null => {
    if (pts.length === 0) return null;
    let v = pts[0]![1];
    for (const [t, c] of pts) if (t <= bounds[j]!) v = c;
    return v;
  };
  const rows = Array.from({ length: steps }, (_, j) => ({ cash: at(cash, j), cost: at(cost, j) }));

  const values = [...cash.map((p) => p[1]), ...cost.map((p) => p[1]), ...history.sold.map((s) => s.priceCents)];
  const ticks = fitTicks(Math.min(...values), Math.max(...values));
  const bottom = ticks[0]!;
  const top = ticks[ticks.length - 1]!;
  const y = (c: number) => PAD.top + (1 - (c - bottom) / (top - bottom || 1)) * (H - PAD.top - PAD.bottom);
  const line = (key: "cash" | "cost") =>
    rows
      .map((r, j) => {
        const v = r[key];
        if (v === null) return "";
        const x0 = PAD.left + j * slot;
        return `${j === 0 || rows[j - 1]![key] === null ? "M" : "L"}${x0},${y(v)}H${x0 + slot}`;
      })
      .join("");
  const every = Math.ceil(bounds.length / MAX_DATE_LABELS);
  const roomy = slot >= 90;

  return (
    <figure className="pricechart">
      <svg className="chart__svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cash Price and Unit Price over time">
        {ticks.map((t) => (
          <g key={t} className="chart__grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end">
              {amount(t).replace(/\.00$/, "")}
            </text>
          </g>
        ))}
        {bounds.map((t, i) =>
          i % every === 0 || i === bounds.length - 1 ? (
            <text key={i} className="chart__axis" x={PAD.left + i * slot} y={H - 6} textAnchor={i === 0 ? "start" : i === bounds.length - 1 ? "end" : "middle"}>
              {i === bounds.length - 1 ? "now" : i === 0 ? "before" : trandate(t)}
            </text>
          ) : null,
        )}
        {rows.map((r, j) =>
          isAdmin && r.cash !== null && r.cost !== null ? (
            <rect
              key={j}
              className={r.cash >= r.cost ? "pricechart__profit" : "pricechart__loss"}
              x={PAD.left + j * slot}
              width={slot}
              y={y(Math.max(r.cash, r.cost))}
              height={Math.abs(y(r.cost) - y(r.cash))}
            />
          ) : null,
        )}
        {cuts.map((t) => (
          <line key={t} className="pricechart__cut" x1={x(t)} x2={x(t)} y1={PAD.top} y2={H - PAD.bottom} />
        ))}
        <path className="pricechart__cost" d={line("cost")} />
        <path className="pricechart__cash" d={line("cash")} />
        {rows.map((r, j) => {
          const mid = PAD.left + (j + 0.5) * slot;
          return (
            <g key={j}>
              {r.cash !== null && (
                <text className="pricechart__value" x={mid} y={y(r.cash) - 7} textAnchor="middle">
                  {amount(r.cash)}
                </text>
              )}
              {r.cost !== null && (
                <text className="pricechart__value pricechart__value--cost" x={mid} y={y(r.cost) + 15} textAnchor="middle">
                  {amount(r.cost)}
                </text>
              )}
              {isAdmin && r.cash !== null && r.cost !== null && roomy && Math.abs(y(r.cost) - y(r.cash)) > 34 && (
                <text className="pricechart__margin" x={mid} y={(y(r.cash) + y(r.cost)) / 2 + 4} textAnchor="middle">
                  {`profit ${amount(r.cash - r.cost)}${r.cash > 0 ? ` (${Math.round(((r.cash - r.cost) / r.cash) * 100)}%)` : ""}`}
                </text>
              )}
            </g>
          );
        })}
        {history.sold.map((s, i) => (
          <circle key={i} className="pricechart__sold" cx={x(s.atMs)} cy={y(s.priceCents)} r={4}>
            <title>{`${trandate(s.atMs)} · sold at ${amount(s.priceCents)}${isAdmin ? `, profit ${amount(s.priceCents - s.costCents)}` : ""}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="pricechart__legend">
        <span className="pricechart__key pricechart__key--cash">Retail (Cash) Price</span>
        <span className="pricechart__key pricechart__key--cost">Unit Price (cost)</span>
        {isAdmin && <span className="pricechart__key pricechart__key--profit">Profit per piece</span>}
        <span className="pricechart__key pricechart__key--sold">Sold at (each sale)</span>
        <span>Each step is one set of prices; the dates are when a price changed.</span>
      </figcaption>
    </figure>
  );
}

type Props = { product: Pick<Product, "id" | "sku" | "name" | "priceCents" | "costCents">; onClose: () => void };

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
