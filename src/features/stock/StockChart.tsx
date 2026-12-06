import type { LedgerRow } from "../../lib/api";
import { qty as showQty } from "../../lib/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const W = 720;
const H = 260;
const PAD = { top: 18, right: 16, bottom: 36, left: 52 };

/** Round steps from below `lo` (and 0) to above `hi` (and 0), at most ~6 lines. */
export function stockTicks(lo: number, hi: number): number[] {
  const min = Math.min(lo, 0);
  const max = Math.max(hi, 0);
  const span = Math.max(max - min, 1);
  const rough = span / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, ([1, 2, 2.5, 5, 10].find((m) => m * pow >= rough) ?? 10) * pow);
  const first = Math.floor(min / step) * step;
  const last = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = first; t <= last + step / 2; t += step) ticks.push(Math.round(t * 1000) / 1000);
  if (ticks.length < 2) ticks.push(first + step);
  return ticks;
}

/**
 * Avail Bal. over time as steps (owner, 2026-12-06: "a line graph to view how the stock is over time").
 * Each movement gets the same width, so a busy day doesn't squeeze the others; the balance after it is
 * written on the step when there is room. Below 0 is shaded red: stock was sold before it came in.
 * `rows`: the ledger oldest first, Beg. Bal first.
 */
export function StockChart({ rows, unit }: { rows: LedgerRow[]; unit: string }) {
  if (rows.length === 0) return null;
  const values = rows.map((r) => r.balance);
  const ticks = stockTicks(Math.min(...values), Math.max(...values));
  const lo = ticks[0]!;
  const hi = ticks[ticks.length - 1]!;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / rows.length;
  const x = (i: number) => PAD.left + i * slot;
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo || 1)) * plotH;
  const path = rows.map((r, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(r.balance)} L${x(i + 1)},${y(r.balance)}`).join(" ");
  const labelEvery = Math.max(1, Math.ceil(rows.length / 6));
  const writeValues = slot >= 34;
  return (
    <figure className="pricechart stockchart">
      <svg className="chart__svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Avail Bal. over time, in ${unit}`}>
        {lo < 0 && <rect className="stockchart__below" x={PAD.left} y={y(0)} width={plotW} height={y(lo) - y(0)} />}
        {ticks.map((t) => (
          <g key={t} className="chart__grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className={t === 0 ? "stockchart__zero" : undefined} />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end">
              {showQty(t)}
            </text>
          </g>
        ))}
        <path className="pricechart__cash" d={path} />
        {rows.map((r, i) => (
          <g key={i}>
            <circle className={r.balance < 0 ? "stockchart__dot is-negative" : "stockchart__dot"} cx={x(i) + slot / 2} cy={y(r.balance)} r={3.5}>
              <title>
                {r.opening ? "Beg. Bal" : `${trandate(r.atMs)} · ${r.reference}`}: {r.opening ? "" : r.qtyIn > 0 ? `in ${showQty(r.qtyIn)} · ` : `out ${showQty(r.qtyOut)} · `}
                Avail Bal. {showQty(r.balance)} {unit}
              </title>
            </circle>
            {writeValues && (
              <text className="pricechart__value" x={x(i) + slot / 2} y={y(r.balance) - 7} textAnchor="middle">
                {showQty(r.balance)}
              </text>
            )}
            {(i % labelEvery === 0 || i === rows.length - 1) && (
              <text className="chart__axis" x={x(i) + slot / 2} y={H - PAD.bottom + 16} textAnchor="middle">
                {r.opening ? "Beg. Bal" : trandate(r.atMs)}
              </text>
            )}
          </g>
        ))}
      </svg>
      <figcaption className="pricechart__legend">
        <span className="pricechart__key pricechart__key--cash">Avail Bal. after each movement ({unit})</span>
        {lo < 0 && <span className="pricechart__key stockchart__key--below">Below 0: sold before it came in</span>}
      </figcaption>
    </figure>
  );
}
