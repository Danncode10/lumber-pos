import { useEffect, type ReactNode } from "react";

/** Their paper: short bond (8.5 × 11 in) or long bond (8.5 × 13 in); null = the printer's own. */
export type Paper = "short" | "long" | null;

export type PrintJob = {
  /** Lines at the top: store, address, report name, dates. */
  heading: string[];
  columns: { label: string; num?: boolean }[];
  rows: string[][];
  /** Label and value under the list. */
  totals?: [string, string][];
  /** Under everything (e.g. "Prepared by:", a statement's notes). */
  footer?: ReactNode;
  paper?: Paper;
};

const SIZES: Record<"short" | "long", string> = { short: "8.5in 11in", long: "8.5in 13in" };

/**
 * A printed list over as many pages as it needs, like their FoxPro reports (`.frx`): heading, column titles, lines,
 * totals, footer. Mounted only while printing (with the lines fetched for it), printed at once, then `onDone`.
 */
export function PrintList({ job, onDone }: { job: PrintJob; onDone: () => void }) {
  useEffect(() => {
    const size = document.createElement("style");
    size.textContent = `@page { size: ${job.paper ? SIZES[job.paper] : "auto"}; margin: 10mm; }`;
    document.head.appendChild(size);
    document.body.classList.add("print-list");
    try {
      window.print();
    } finally {
      document.body.classList.remove("print-list");
      size.remove();
      onDone();
    }
  }, [job, onDone]);

  return (
    <div className="printlist" aria-hidden="true">
      {job.heading.map((h, i) => (i === 0 ? <h2 key={i}>{h}</h2> : <p key={i}>{h}</p>))}
      <table>
        <thead>
          <tr>
            {job.columns.map((c) => (
              <th key={c.label} className={c.num ? "num" : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {job.rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} className={job.columns[j]?.num ? "num" : undefined}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {job.totals && job.totals.length > 0 && (
        <table className="printlist__totals">
          <tbody>
            {job.totals.map(([label, value]) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="num">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {job.footer && <div className="printlist__foot">{job.footer}</div>}
    </div>
  );
}
