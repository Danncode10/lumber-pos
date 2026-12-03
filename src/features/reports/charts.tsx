/**
 * Small charts drawn as SVG/HTML with design tokens (no chart library, nothing remote).
 * One series each, so one hue (the accent); identity is in the row/axis labels, never color alone.
 */
import { useState } from "react";
import type { Bucket } from "../../lib/api";
import { peso } from "../../lib/format";

const COMPACT = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", notation: "compact", maximumFractionDigits: 1 });
/** 1234500 centavos → "₱12.3K" (axis labels; exact amounts are in tooltips and tables). */
export const pesoShort = (cents: number) => COMPACT.format(cents / 100);

/** A round axis top above `max` (1, 2, 2.5 or 5 × a power of ten), split in 4 steps. */
export function niceTicks(max: number): number[] {
  if (max <= 0) return [0];
  const rough = max / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= rough) ?? 10) * pow;
  return [0, 1, 2, 3, 4].map((i) => i * step);
}

const W = 720;
const H = 240;
const PAD = { top: 16, right: 8, bottom: 26, left: 56 };

/** Bar with 4px rounded top, anchored to the baseline. */
function barPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

type BarChartProps = {
  /** Accessible name, e.g. "Sales by day". */
  label: string;
  buckets: Bucket[];
  /** Axis name of a bucket ("6 AM", "15", "Mar"). */
  name: (key: number) => string;
  /** Tooltip name of a bucket ("Fri, Dec 5"). */
  title: (key: number) => string;
  /** Show every nth axis name so they never collide. */
  tickEvery: number;
};

/** Sales over time: one bar per hour/day/month, tooltip on hover or keyboard focus. */
export function BarChart({ label, buckets, name, title, tickEvery }: BarChartProps) {
  const [on, setOn] = useState<number | null>(null);
  const max = Math.max(0, ...buckets.map((b) => b.totalCents));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const band = plotW / Math.max(1, buckets.length);
  const barW = Math.max(2, Math.min(band - 2, band * 0.72, 36));
  const y = (cents: number) => PAD.top + plotH - (cents / top) * plotH;
  const peak = buckets.reduce<Bucket | null>((best, b) => (b.totalCents > 0 && (!best || b.totalCents > best.totalCents) ? b : best), null);
  const active = buckets.find((b) => b.key === on) ?? null;
  const activeIndex = active ? buckets.indexOf(active) : -1;

  return (
    <div className="chart">
      <svg className="chart__svg" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={label}>
        {ticks.map((t) => (
          <g key={t} className="chart__grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
              {pesoShort(t)}
            </text>
          </g>
        ))}
        {buckets.map((b, i) => {
          const x = PAD.left + i * band;
          const h = Math.max(0, PAD.top + plotH - y(b.totalCents));
          return (
            <g key={b.key}>
              {h > 0 && <path className={`chart__bar${on === b.key ? " is-on" : ""}`} d={barPath(x + (band - barW) / 2, y(b.totalCents), barW, h)} />}
              {i % tickEvery === 0 && (
                <text className="chart__axis" x={x + band / 2} y={H - 8} textAnchor="middle">
                  {name(b.key)}
                </text>
              )}
              {/* Hit target: the whole column, bigger than the bar. */}
              <rect
                className="chart__hit"
                x={x}
                y={PAD.top}
                width={band}
                height={plotH}
                tabIndex={0}
                aria-label={`${title(b.key)}: ${peso(b.totalCents)}, ${b.count} ${b.count === 1 ? "sale" : "sales"}`}
                onMouseEnter={() => setOn(b.key)}
                onMouseLeave={() => setOn(null)}
                onFocus={() => setOn(b.key)}
                onBlur={() => setOn(null)}
              />
            </g>
          );
        })}
        {peak && on === null && (
          <text className="chart__peak" x={PAD.left + buckets.indexOf(peak) * band + band / 2} y={y(peak.totalCents) - 6} textAnchor="middle">
            {pesoShort(peak.totalCents)}
          </text>
        )}
      </svg>
      {active && (
        <div className="chart__tip" role="status" style={{ left: `${((PAD.left + (activeIndex + 0.5) * band) / W) * 100}%` }}>
          <strong>{title(active.key)}</strong>
          <span>{peso(active.totalCents)}</span>
          <small>
            {active.count} {active.count === 1 ? "sale" : "sales"}
          </small>
        </div>
      )}
    </div>
  );
}

export type BarRow = { id: string; label: string; detail?: string; cents: number };

/** Ranked horizontal bars with the amount and share written beside each (no hover needed). */
export function BarList({ label, rows }: { label: string; rows: BarRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.cents));
  const sum = rows.reduce((s, r) => s + r.cents, 0) || 1;
  return (
    <ul className="bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.id} className="bars__row">
          <span className="bars__label">
            {r.label}
            {r.detail && <small className="block muted">{r.detail}</small>}
          </span>
          <span className="bars__track" aria-hidden="true">
            <span className="bars__fill" style={{ width: `${Math.max(1, (r.cents / max) * 100)}%` }} />
          </span>
          <span className="bars__value">
            {peso(r.cents)}
            <small className="block muted">{Math.round((r.cents / sum) * 100)}%</small>
          </span>
        </li>
      ))}
    </ul>
  );
}
