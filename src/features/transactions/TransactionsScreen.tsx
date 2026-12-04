/**
 * Transactions: money in (each sale, with its slip) and money out (expenses) for a day, month
 * or year. Expenses are added here; a stock purchase also adds its products to stock.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { expensesApi, reportsApi, salesApi, type CashFlow, type Expense, type ExpensePage, type Sale, type SalePage, type StoreSettings, STOCK_PURCHASE } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { PAYMENT_LABELS, dateTime, peso, qty } from "../../lib/format";
import { periodLabel, periodTitle, toRange, todayPick, type PeriodPick } from "../../lib/period";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Icon } from "../../components/Icon";
import { Pager } from "../../components/Pager";
import { PeriodPicker } from "../../components/PeriodPicker";
import { ReceiptDialog } from "../sales/ReceiptDialog";
import { ExpenseForm } from "./ExpenseForm";

const PAGE = 50;
export type TxView = "sales" | "expenses";
type View = TxView;
/** How a menu opens this screen: which list, and whether an expense / stock purchase form opens at once. */
export type TxStart = { view?: View; add?: "expense" | "purchase" };

export function TransactionsScreen({ store, start }: { store: StoreSettings | null; start?: TxStart }) {
  const [pick, setPick] = useState<PeriodPick>(() => todayPick());
  const [view, setView] = useState<View>(start?.view ?? "sales");
  const [offset, setOffset] = useState(0);
  const [flow, setFlow] = useState<CashFlow | null>(null);
  const [sales, setSales] = useState<SalePage | null>(null);
  const [expenses, setExpenses] = useState<ExpensePage | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [open, setOpen] = useState<Sale | null>(null);
  const [adding, setAdding] = useState<false | "expense" | "purchase">(start?.add ?? false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  /** "Expense saved…" after Add expense, so the owner sees where it went. */
  const [notice, setNotice] = useState<string | null>(null);

  const range = useMemo(() => toRange(pick), [pick]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [f, list] = await Promise.all([
        expensesApi.cashFlow(range.fromMs, range.toMs),
        view === "sales" ? salesApi.list(range.fromMs, range.toMs, offset, PAGE) : expensesApi.list(range.fromMs, range.toMs, offset, PAGE),
      ]);
      setFlow(f);
      if (view === "sales") setSales(list as SalePage);
      else setExpenses(list as ExpensePage);
    } catch (e) {
      setError(e as AppError);
    }
  }, [range, view, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  // Another period or list starts again at page 1.
  useEffect(() => {
    setOffset(0);
    setDeleting(null);
    setSaved(null);
  }, [range, view]);

  const expenseSaved = (e: Expense) => {
    setAdding(false);
    setView("expenses");
    const day = new Date(e.spentAt);
    const shown = e.spentAt >= range.fromMs && e.spentAt < range.toMs;
    // An expense dated another day: show that day, or it would seem to have vanished.
    if (!shown) setPick({ period: "day", year: day.getFullYear(), month: day.getMonth(), day: day.getDate() });
    else void load();
    setNotice(`Expense saved: ${e.category}, ${peso(e.amountCents)}${e.items.length ? ` (${e.items.length} ${e.items.length === 1 ? "product" : "products"} added to stock)` : ""}.`);
  };

  const openSale = async (id: number) => {
    try {
      setOpen(await salesApi.get(id));
    } catch (e) {
      setError(e as AppError);
    }
  };

  const remove = async (e: Expense) => {
    setBusy(true);
    setError(null);
    try {
      await expensesApi.remove(e.id);
      setDeleting(null);
      await load();
    } catch (err) {
      setError(err as AppError);
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    setBusy(true);
    setSaved(null);
    try {
      setSaved(await reportsApi.exportCsv(range, view, periodLabel(pick)));
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const list = view === "sales" ? sales : expenses;

  return (
    <section className="page" aria-labelledby="tx-title">
      <header className="page__head">
        <div>
          <h1 id="tx-title">Transactions</h1>
          <p className="muted">{periodTitle(pick)}</p>
        </div>
        <button className="btn btn--primary" onClick={() => setAdding("expense")}>
          Add expense
        </button>
      </header>

      <PeriodPicker
        pick={pick}
        onPick={(p) => {
          setNotice(null);
          setPick(p);
        }}
        idPrefix="t"
      >
        <button type="button" className="btn" disabled={busy || !(view === "sales" ? flow?.salesCount : flow?.expenseCount)} onClick={() => void exportCsv()}>
          {view === "sales" ? "Download sales CSV" : "Download expenses CSV"}
        </button>
      </PeriodPicker>

      {notice && (
        <p className="banner banner--ok" role="status">
          {notice}
        </p>
      )}
      {saved && (
        <p className="banner banner--ok" role="status">
          Saved to your Downloads folder: <span className="selectable">{saved}</span>
        </p>
      )}

      {flow && (
        <div className="tiles">
          <div className="tile">
            <span className="tile__label">Sales ({flow.salesCount.toLocaleString("en-PH")})</span>
            <strong className="tile__value">{peso(flow.salesCents)}</strong>
          </div>
          <div className="tile">
            <span className="tile__label">Expenses ({flow.expenseCount.toLocaleString("en-PH")})</span>
            <strong className="tile__value">{peso(flow.expenseCents)}</strong>
          </div>
          <div className="tile">
            <span className="tile__label">Sales minus expenses</span>
            <strong className={`tile__value${flow.netCents < 0 ? " is-negative" : ""}`}>{flow.netCents < 0 ? `−${peso(-flow.netCents)}` : peso(flow.netCents)}</strong>
          </div>
        </div>
      )}

      <div className="segmented" role="group" aria-label="Show">
        {(["sales", "expenses"] as const).map((v) => (
          <button key={v} type="button" className={`segmented__item${view === v ? " is-on" : ""}`} aria-pressed={view === v} onClick={() => (setNotice(null), setView(v))}>
            {v === "sales" ? "Sales" : "Expenses"}
          </button>
        ))}
      </div>

      {error && <ErrorBanner error={error} onRetry={list ? undefined : load} />}
      {!list && !error && (
        <p className="muted" role="status">
          Loading…
        </p>
      )}

      {view === "sales" && sales && (
        <>
          {sales.total === 0 ? (
            <div className="empty">
              <span className="empty__icon">
                <Icon name="receipt" />
              </span>
              <p>No sales in {periodTitle(pick)}.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table table--click">
                <thead>
                  <tr>
                    <th>Slip #</th>
                    <th>Date and time</th>
                    <th>Customer</th>
                    <th>Payment</th>
                    <th className="num">Items</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.items.map((sale) => (
                    <tr
                      key={sale.id}
                      tabIndex={0}
                      aria-label={`Slip ${sale.receiptNo}, ${peso(sale.totals.totalCents)}`}
                      onClick={() => void openSale(sale.id)}
                      onKeyDown={(e) => e.key === "Enter" && void openSale(sale.id)}
                    >
                      <td>{sale.receiptNo}</td>
                      <td>{dateTime(sale.createdAt)}</td>
                      <td>{sale.customer || <span className="muted">Walk-in</span>}</td>
                      <td>{PAYMENT_LABELS[sale.paymentMethod]}</td>
                      <td className="num">{sale.itemCount}</td>
                      <td className="num">{peso(sale.totals.totalCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {sales.total > 0 && <p className="form__hint">Click a sale to see its slip and print it again.</p>}
          <Pager label="Sales pages" offset={offset} limit={PAGE} total={sales.total} onPage={setOffset} />
        </>
      )}

      {view === "expenses" && expenses && (
        <>
          {expenses.total === 0 ? (
            <div className="empty">
              <span className="empty__icon">
                <Icon name="receipt" />
              </span>
              <p>No expenses in {periodTitle(pick)}.</p>
              <p className="muted">Record bills, rent, wages or stock you bought with Add expense.</p>
              <button className="btn btn--primary" onClick={() => setAdding("expense")}>
                Add expense
              </button>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>For</th>
                    <th>Details</th>
                    <th className="num">Amount</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.items.map((e) => (
                    <tr key={e.id}>
                      <td>{new Date(e.spentAt).toLocaleDateString("en-PH", { dateStyle: "medium" })}</td>
                      <td>{e.category}</td>
                      <td>
                        {e.note || (e.items.length === 0 && <span className="muted">—</span>)}
                        {e.items.length > 0 && (
                          <small className="block muted">
                            {e.items.map((i) => `${i.name} × ${qty(i.qty)} ${i.unit}`).join(", ")} (added to stock)
                          </small>
                        )}
                      </td>
                      <td className="num">{peso(e.amountCents)}</td>
                      <td className="actions">
                        {deleting === e.id ? (
                          <>
                            <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void remove(e)}>
                              {busy ? "Deleting…" : "Yes, delete"}
                            </button>
                            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setDeleting(null)}>
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button type="button" className="btn btn--ghost" onClick={() => setDeleting(e.id)} aria-label={`Delete ${e.category} expense of ${peso(e.amountCents)}`}>
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {deleting !== null && expenses.items.find((e) => e.id === deleting)?.items.length ? (
            <p className="form__hint">Deleting a stock purchase also takes its products back out of stock.</p>
          ) : null}
          <Pager label="Expense pages" offset={offset} limit={PAGE} total={expenses.total} onPage={setOffset} />
        </>
      )}

      {open && <ReceiptDialog sale={open} store={store} title={`Sales slip #${open.receiptNo}`} onClose={() => setOpen(null)} />}
      {adding && (
        <ExpenseForm onClose={() => setAdding(false)} onSaved={expenseSaved} initialCategory={adding === "purchase" ? STOCK_PURCHASE : ""} />
      )}
    </section>
  );
}
