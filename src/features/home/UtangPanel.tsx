import { useCallback, useEffect, useState } from "react";
import { chargesApi, type Charge, type ChargePage } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, peso, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { dueText } from "../payments/due";
import { MarkPaidDialog } from "../payments/MarkPaidDialog";

const SHOWN = 5;

/** Home: the CHARGE invoices to collect now (late, or due in the next 7 days), each with its Mark as paid. */
export function UtangPanel({ onSeeAll }: { onSeeAll: () => void }) {
  const [page, setPage] = useState<ChargePage | null>(null);
  const [late, setLate] = useState(0);
  const [error, setError] = useState<AppError | null>(null);
  const [paying, setPaying] = useState<Charge | null>(null);
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const start = dayRange(today())[0];
      const [now, all] = await Promise.all([chargesApi.page("collect", "", start, 0, SHOWN), chargesApi.page("late", "", start, 0, 1)]);
      setPage(now);
      setLate(all.total);
    } catch (e) {
      setError(e as AppError);
    }
  }, []);

  useEffect(() => void load(), [load]);

  return (
    <section className="utang" aria-label="Utang to collect">
      <div className="row">
        <span>
          {!page ? (error ? "" : "Loading…") : page.total === 0 ? "Nobody's utang is due this week." : (
            <>
              <strong>
                {page.total.toLocaleString("en-PH")} {page.total === 1 ? "invoice" : "invoices"}, {peso(page.balanceCents)}
              </strong>{" "}
              late or due in the next 7 days
            </>
          )}
        </span>
        <button type="button" className="btn" onClick={onSeeAll}>
          See all utang{late > 0 ? ` (${late.toLocaleString("en-PH")} late)` : ""}
        </button>
      </div>
      {done && (
        <p className="charges__done" role="status">
          {done}
        </p>
      )}
      {error && <ErrorBanner error={error} onRetry={() => void load()} />}
      {page && page.items.length > 0 && (
        <div className="table-wrap">
          <table className="table" aria-label="Utang to collect">
            <tbody>
              {page.items.map((c) => {
                const due = dueText(c.dueAt);
                return (
                  <tr key={c.id}>
                    <td className="strong">{c.customer}</td>
                    <td>{c.invRef}</td>
                    <td className={due.late ? "is-low" : undefined}>{due.text}</td>
                    <td className="num strong">{peso(c.balanceCents)}</td>
                    <td className="num">
                      {c.customerId !== null && (
                        <button type="button" className="btn btn--small" aria-label={`Mark ${c.invRef} as paid`} onClick={() => setPaying(c)}>
                          Mark as paid
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {paying && (
        <MarkPaidDialog
          charge={paying}
          onClose={() => setPaying(null)}
          onSaved={(message) => {
            setPaying(null);
            setDone(message);
            void load();
          }}
        />
      )}
    </section>
  );
}
