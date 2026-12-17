import { useCallback, useEffect, useRef, useState } from "react";
import { chargesApi, type Charge, type ChargeFilter, type ChargePage } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, peso, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Pager } from "../../components/Pager";
import { dueText } from "./due";
import { MarkPaidDialog } from "./MarkPaidDialog";

const PAGE = 50;
type Tab = Exclude<ChargeFilter, "collect">;
const TABS: { value: Tab; label: string }[] = [
  { value: "unpaid", label: "Not paid" },
  { value: "late", label: "Late" },
  { value: "paid", label: "Paid" },
];
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });

/** Utang (Charge): every CHARGE invoice, who still owes, and one button to mark it paid. */
export function ChargesScreen({ onFixPayment, onExit }: { onFixPayment?: (() => void) | undefined; onExit: () => void }) {
  const [tab, setTab] = useState<Tab>("unpaid");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<ChargePage | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [paying, setPaying] = useState<Charge | null>(null);
  const [done, setDone] = useState("");
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    setError(null);
    try {
      const p = await chargesApi.page(tab, query, dayRange(today())[0], offset, PAGE);
      if (id !== request.current) return;
      // The last one of the last page was just paid.
      if (p.items.length === 0 && offset > 0) setOffset(Math.max(0, offset - PAGE));
      else setPage(p);
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    }
  }, [tab, query, offset]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 150);
    return () => clearTimeout(t);
  }, [load]);

  const paidTab = tab === "paid";
  return (
    <section className="page page--wide" aria-labelledby="charges-title">
      <header className="page__head">
        <h1 id="charges-title">Utang (Charge)</h1>
      </header>
      <div className="work">
        <div className="work__body work__body--stack">
          <div className="work__pane">
            <div className="work__find">
              <label htmlFor="ch-find" className="label">
                Find
              </label>
              <input
                id="ch-find"
                className="input"
                type="search"
                autoFocus
                placeholder="Customer or invoice number"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setOffset(0);
                }}
              />
              <div className="segmented" role="radiogroup" aria-label="Show">
                {TABS.map((t) => (
                  <label key={t.value} className={`segmented__item segmented__item--radio${tab === t.value ? " is-on" : ""}`}>
                    <input
                      type="radio"
                      name="ch-tab"
                      checked={tab === t.value}
                      onChange={() => {
                        setTab(t.value);
                        setOffset(0);
                        setPage(null);
                      }}
                    />
                    {t.label}
                  </label>
                ))}
              </div>
              {page && !paidTab && (
                <span>
                  {page.total.toLocaleString("en-PH")} {page.total === 1 ? "invoice" : "invoices"}, <strong>{peso(page.balanceCents)}</strong> owed
                </span>
              )}
              {page && <Pager offset={offset} limit={PAGE} total={page.total} onPage={setOffset} label="Charge invoice pages" />}
            </div>
            {done && (
              <p className="charges__done" role="status">
                {done}
              </p>
            )}
            {error && <ErrorBanner error={error} onRetry={() => void load()} />}
            <div className="work__list work__list--full">
              <table className="table" aria-label="Charge invoices">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Invoice</th>
                    <th>Date sold</th>
                    <th>{paidTab ? "Paid on" : "Due"}</th>
                    <th className="num">Total</th>
                    <th className="num">Paid</th>
                    <th className="num">Still owes</th>
                    {!paidTab && <th aria-label="Mark as paid" />}
                  </tr>
                </thead>
                <tbody>
                  {(!page || page.items.length === 0) && !error && (
                    <tr>
                      <td colSpan={8} className="muted">
                        {!page ? "Loading…" : query ? `Nothing found for "${query}".` : paidTab ? "No paid charge invoices yet." : tab === "late" ? "Nobody is late." : "Nobody owes anything."}
                      </td>
                    </tr>
                  )}
                  {page?.items.map((c) => {
                    const due = dueText(c.dueAt);
                    return (
                      <tr key={c.id}>
                        <td className="strong">{c.customer}</td>
                        <td>{c.invRef}</td>
                        <td>{day(c.at)}</td>
                        {paidTab ? (
                          <td>{c.paidAt ? day(c.paidAt) : "Returned"}</td>
                        ) : (
                          <td>
                            {day(c.dueAt)} <span className={due.late ? "is-low" : "muted"}>({due.text})</span>
                          </td>
                        )}
                        <td className="num">{peso(c.totalCents)}</td>
                        <td className="num">{peso(c.paidCents)}</td>
                        <td className="num strong">{peso(c.balanceCents)}</td>
                        {!paidTab && (
                          <td className="num">
                            {c.customerId === null ? (
                              <span className="muted">Not in the Customer list</span>
                            ) : (
                              <button type="button" className="btn btn--small" aria-label={`Mark ${c.invRef} as paid`} onClick={() => setPaying(c)}>
                                Mark as paid
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="work__foot">
          <div className="work__bar">
            {paidTab && onFixPayment && (
              <button type="button" className="btn" onClick={onFixPayment}>
                Marked one by mistake? Fix it
              </button>
            )}
            <button type="button" className="btn btn--ghost work__close" onClick={onExit}>
              Exit
            </button>
          </div>
        </div>
      </div>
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
