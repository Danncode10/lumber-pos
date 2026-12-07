import { useCallback, useEffect, useRef, useState } from "react";
import { viewsApi, type ViewPage, type ViewQuery } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { amount } from "../billing/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const LINES = 200;
const DAY_MS = 86_400_000;
/** Check Issue: checks whose Check Date is from today to this many days ahead (their range is set in code we can't read). */
export const AHEAD_DAYS = 30;
/** Display all: every check of the last ten years and the post-dated ones up to a year ahead (the view's limit). */
const ALL_BACK_DAYS = 3_650;
const ALL_AHEAD_DAYS = 366;

type Mode = "due" | "all";

/** The view's columns (supplierChecks): 0 Check Date, 1 Date Issue, 2 Supplier, 3 Inv. no, 4 Amount, 5 Check No., 6 Bank, 7 OR No. */
const COLS: { label: string; cell: number; kind: "date" | "text" | "cents" }[] = [
  { label: "Date Issue", cell: 1, kind: "date" },
  { label: "Supplier", cell: 2, kind: "text" },
  { label: "Inv no.", cell: 3, kind: "text" },
  { label: "Check Amt", cell: 4, kind: "cents" },
  { label: "Check no.", cell: 5, kind: "text" },
  { label: "Check Date", cell: 0, kind: "date" },
  { label: "Bank Name", cell: 6, kind: "text" },
  { label: "O.R. no.", cell: 7, kind: "text" },
];

export function checkQuery(mode: Mode, day = today()): ViewQuery {
  const [start] = dayRange(day);
  return mode === "due"
    ? { kind: "supplierChecks", fromMs: start, toMs: start + (AHEAD_DAYS + 1) * DAY_MS, sort: "date", filter: null }
    : { kind: "supplierChecks", fromMs: start - ALL_BACK_DAYS * DAY_MS, toMs: start + ALL_AHEAD_DAYS * DAY_MS, sort: "date", filter: null };
}

const show = (v: string | number | null | undefined, kind: "date" | "text" | "cents") =>
  v === null || v === undefined || v === "" ? "" : kind === "date" ? trandate(Number(v)) : kind === "cents" ? amount(Number(v)).replace("₱", "") : String(v);

/**
 * Their main window's Check Issue panel: the checks the store gave suppliers (Payment ▸ Supplier, MOP Check), by Check
 * Date. **Check Issue** = due from today to 30 days ahead (shown when Home opens), **Display all Check Issue** = all of
 * them; the blue total is the Check Amt of the whole list.
 */
export function CheckIssuePanel() {
  const [mode, setMode] = useState<Mode>("due");
  const [page, setPage] = useState<ViewPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const request = useRef(0);

  const load = useCallback(async (m: Mode) => {
    const id = ++request.current;
    setMode(m);
    setLoading(true);
    setError(null);
    try {
      const p = await viewsApi.page(checkQuery(m), 0, LINES);
      if (id === request.current) setPage(p);
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => void load("due"), [load]);

  const more = async () => {
    if (!page) return;
    const id = request.current;
    setMoreBusy(true);
    try {
      const next = await viewsApi.page(checkQuery(mode), page.rows.length, LINES);
      if (id === request.current) setPage((p) => (p ? { ...p, rows: [...p.rows, ...next.rows] } : p));
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      setMoreBusy(false);
    }
  };

  const total = page?.totals[0]?.value ?? 0;
  return (
    <section className="checkissue" aria-label="Check Issue">
      <div className="row">
        <button type="button" className={`btn${mode === "due" ? " btn--primary" : ""}`} disabled={loading} onClick={() => void load("due")}>
          Check Issue
        </button>
        <button type="button" className={`btn${mode === "all" ? " btn--primary" : ""}`} disabled={loading} onClick={() => void load("all")}>
          Display all Check Issue
        </button>
        <span className="muted">{mode === "due" ? `Checks to suppliers with a Check Date from today to ${AHEAD_DAYS} days ahead` : "Every check to suppliers, by Check Date"}</span>
      </div>
      {error && <ErrorBanner error={error} onRetry={() => void load(mode)} />}
      <div className="table-wrap checkissue__grid">
        <table className="billgrid billgrid--view" aria-label="Checks issued">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.label} className={c.kind === "cents" ? "num" : undefined}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {page === null && (
              <tr>
                <td colSpan={COLS.length} className="muted">
                  {loading ? "Loading…" : ""}
                </td>
              </tr>
            )}
            {page?.rows.length === 0 && (
              <tr>
                <td colSpan={COLS.length} className="muted">
                  {mode === "due" ? `No checks to suppliers due from today to ${AHEAD_DAYS} days ahead.` : "No checks to suppliers yet (Payment ▸ Supplier, MOP Check)."}
                </td>
              </tr>
            )}
            {page?.rows.map((r, i) => (
              <tr key={i}>
                {COLS.map((c) => (
                  <td key={c.label} className={c.kind === "cents" ? "num" : undefined}>
                    {show(r.cells[c.cell], c.kind)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row">
        {page && page.totalRows > page.rows.length && (
          <span className="muted">
            Showing {page.rows.length.toLocaleString("en-PH")} of {page.totalRows.toLocaleString("en-PH")} checks.{" "}
            <button type="button" className="btn btn--ghost" onClick={() => void more()} disabled={moreBusy}>
              {moreBusy ? "Loading…" : "Show more"}
            </button>
          </span>
        )}
        <output className="checkissue__total" aria-label="Total Check Amt">
          {amount(total).replace("₱", "")}
        </output>
      </div>
    </section>
  );
}
