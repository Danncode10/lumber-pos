import { useCallback, useEffect, useState } from "react";
import { stockApi, type StockCheckRow } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { qty } from "../../lib/format";

const PAGE = 50;

/**
 * Settings → Stock on Hand check. After loading the old system's data: the items whose stored Stock on Hand
 * differed from what their history adds up to. The owner keeps their figure or uses the history's, one by one.
 * Shows nothing when there is nothing to check.
 */
export function StockCheck() {
  const [rows, setRows] = useState<StockCheckRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<{ error: AppError; retry: () => void } | null>(null);

  const load = useCallback(async (offset: number) => {
    setLoading(true);
    setError(null);
    try {
      const page = await stockApi.checkList(offset, PAGE);
      setRows((old) => (offset === 0 ? page.items : [...old, ...page.items]));
      setTotal(page.total);
    } catch (e) {
      setError({ error: e as AppError, retry: () => void load(offset) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(0);
  }, [load]);

  const decide = async (row: StockCheckRow, useHistory: boolean) => {
    setBusy(row.moveId);
    setError(null);
    try {
      await stockApi.checkDecide(row.moveId, useHistory);
      setRows((old) => old.filter((r) => r.moveId !== row.moveId));
      setTotal((t) => t - 1);
    } catch (e) {
      setError({ error: e as AppError, retry: () => void load(0) });
    } finally {
      setBusy(null);
    }
  };

  // Nothing loaded from the old system to check: no panel at all.
  if (!loading && !error && total === 0 && rows.length === 0) return null;

  return (
    <div className="panel-box">
      <h2 className="panel-box__title">Stock on Hand check</h2>
      <p className="form__hint">
        For these items the old program's Stock on Hand was different from what its history adds up to (counts, sales,
        deliveries, transfers). Count the item if you can, then pick: <strong>Keep theirs</strong> (the old program's
        number stays) or <strong>Use history</strong> (the history's number, logged in Stock Movement as a count).
      </p>
      {error && <ErrorBanner error={error.error} onRetry={error.retry} />}
      {loading && rows.length === 0 && <p className="muted">Loading the items to check…</p>}
      {rows.length > 0 && (
        <>
          <p>
            <strong>{total.toLocaleString("en-PH")}</strong> {total === 1 ? "item" : "items"} to check, biggest
            difference first.
          </p>
          <div className="table-wrap table-wrap--scroll">
            <table className="table" aria-label="Items to check">
              <thead>
                <tr>
                  <th>Item code</th>
                  <th>Description</th>
                  <th>Um</th>
                  <th className="num">Theirs</th>
                  <th className="num">From history</th>
                  <th className="num">Difference</th>
                  <th>Pick</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.moveId}>
                    <td>{r.sku}</td>
                    <td>{r.name}</td>
                    <td>{r.unit}</td>
                    <td className="num">{qty(r.stock)}</td>
                    <td className="num">{qty(r.fromHistory)}</td>
                    <td className="num">{qty(r.stock - r.fromHistory)}</td>
                    <td>
                      <div className="row">
                        <button type="button" className="btn" disabled={busy !== null} onClick={() => void decide(r, false)}>
                          {busy === r.moveId ? "Saving…" : "Keep theirs"}
                        </button>
                        <button type="button" className="btn" disabled={busy !== null} onClick={() => void decide(r, true)}>
                          Use history
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length < total && (
            <button type="button" className="btn" disabled={loading} onClick={() => void load(rows.length)}>
              {loading ? "Loading…" : `Show more (${(total - rows.length).toLocaleString("en-PH")} left)`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
