import { useState } from "react";
import type { LedgerRow } from "../../lib/api";
import { qty as showQty } from "../../lib/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const W = 720;
const H = 284;
const PAD = { top: 18, right: 16, bottom: 60, left: 52 };
/** Width of one letter of the names under the graph (10px text), a little generous. */
const LETTER = 6;

/** A name on at most two lines of `max` letters, cut with "…" when it is longer. */
export function twoLines(name: string, max: number): string[] {
  const lines: string[] = [];
  for (const word of name.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const shown = lines.slice(0, 2);
  if (lines.length > 2) shown[1] += "…";
  return shown.map((l) => (l.length > max ? `${l.slice(0, Math.max(1, max - 1))}…` : l));
}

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

/** One movement in words, for screen readers. */
const told = (r: LedgerRow, unit: string) =>
  [r.opening ? "Beg. Bal" : trandate(r.atMs), r.kind, r.party, `Avail Bal. ${showQty(r.balance)} ${unit}`].filter(Boolean).join(" · ");

/**
 * Avail Bal. over time as steps (owner, 2026-12-06: "a line graph to view how the stock is over time").
 * Each movement gets the same width, so a busy day doesn't squeeze the others; the balance after it is
 * written on the step when there is room. Below 0 is shaded red: stock was sold before it came in.
 * Under the steps: the date and the customer, supplier or staff (the user, 2026-12-16); pointing at a step shows all of it.
 * `rows`: the ledger oldest first, Beg. Bal first.
 */
export function StockChart({ rows, unit }: { rows: LedgerRow[]; unit: string }) {
  const [on, setOn] = useState<number | null>(null);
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
  const last = rows.length - 1;
  const active = on === null ? undefined : rows[on];
  const at = on === null ? 0 : ((x(on) + slot / 2) / W) * 100;
  /** The last label is always shown; when labels are wider than a step it ends at the right edge, so it stays inside. */
  const label = (r: LedgerRow, i: number) => {
    if (i !== last && (i % labelEvery !== 0 || last - i < labelEvery)) return null;
    const atEdge = i === last && labelEvery > 1;
    const room = slot * (atEdge ? (labelEvery + 1) / 2 : labelEvery) - 8;
    const lines = r.opening ? ["Beg. Bal"] : [trandate(r.atMs), ...twoLines(r.party, Math.max(8, Math.floor(room / LETTER)))];
    const cx = atEdge ? W - PAD.right : x(i) + slot / 2;
    return (
      <text className="chart__axis" y={H - PAD.bottom + 16} textAnchor={atEdge ? "end" : "middle"}>
        {lines.map((l, n) => (
          <tspan key={n} x={cx} dy={n === 0 ? 0 : 13} className={n === 0 ? undefined : "stockchart__who"}>
            {l}
          </tspan>
        ))}
      </text>
    );
  };
  return (
    <figure className="pricechart stockchart">
      <div className="chart">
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
            <circle className={r.balance < 0 ? "stockchart__dot is-negative" : "stockchart__dot"} cx={x(i) + slot / 2} cy={y(r.balance)} r={on === i ? 5.5 : 3.5} />
            {writeValues && (
              <text className="pricechart__value" x={x(i) + slot / 2} y={y(r.balance) - 7} textAnchor="middle">
                {showQty(r.balance)}
              </text>
            )}
            {label(r, i)}
            {/* Hit target: the whole step, bigger than the dot. */}
            <rect
              className="chart__hit"
              x={x(i)}
              y={PAD.top}
              width={slot}
              height={plotH}
              aria-label={told(r, unit)}
              onMouseEnter={() => setOn(i)}
              onMouseLeave={() => setOn(null)}
            />
          </g>
        ))}
      </svg>
      {active && (
        <div className="chart__tip" role="status" style={{ left: `${at}%`, transform: `translateX(${at > 75 ? -100 : at < 25 ? 0 : -50}%)` }}>
          <strong>{active.opening ? "Beg. Bal" : `${trandate(active.atMs)} · ${active.kind}`}</strong>
          {active.party && <span>{active.party}</span>}
          {!active.opening && (
            <small>
              {active.reference} · {active.qtyOut > 0 ? `Qty-out ${showQty(active.qtyOut)}` : `Qty-in ${showQty(active.qtyIn)}`}
            </small>
          )}
          <span>
            Avail Bal. {showQty(active.balance)} {unit}
          </span>
        </div>
      )}
      </div>
      <figcaption className="pricechart__legend">
        <span className="pricechart__key pricechart__key--cash">Avail Bal. after each movement ({unit})</span>
        {lo < 0 && <span className="pricechart__key stockchart__key--below">Below 0: sold before it came in</span>}
      </figcaption>
    </figure>
  );
}
