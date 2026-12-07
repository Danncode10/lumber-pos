import { useCallback, useEffect, useRef, useState } from "react";
import { partiesApi, paymentsApi, statementApi, type OpenInvoice, type PaidLine, type PartyRow, type Statement, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { PrintList, type PrintJob } from "../../components/PrintList";
import { amount } from "../billing/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const PAGE = 100;
const plain = (cents: number) => amount(cents).replace("₱", "");
const isoDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Report → Statement of Account - Customer (their `cstoac01`): the customer list (Customer | Code) on the left;
 * Company, From / to, and the tabs Customers Unpaid Inv / Customer - Invoice Payment History on the right; Select all
 * (the unpaid invoices dated From–to) or Add (the picked one) builds the statement below (Date, Inv. No., Amount,
 * Payment, Balance, Due Date, Avail Bal.); Cancel, Remove, Compute, Print (their `stoact1.frx`), Exit.
 */
export function StatementScreen({ store, onExit }: { store: StoreSettings | null; onExit: () => void }) {
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<PartyRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [listError, setListError] = useState<AppError | null>(null);
  const [chosen, setChosen] = useState<PartyRow | null>(null);
  const [unpaid, setUnpaid] = useState<OpenInvoice[] | null>(null);
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [tab, setTab] = useState<"unpaid" | "history">("unpaid");
  const [pick, setPick] = useState<OpenInvoice | null>(null);
  const [history, setHistory] = useState<PaidLine[] | null>(null);
  const [ids, setIds] = useState<number[]>([]);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [linePick, setLinePick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [asking, setAsking] = useState(false);
  const [job, setJob] = useState<PrintJob | null>(null);
  const endPrint = useCallback(() => setJob(null), []);
  const request = useRef(0);

  const loadList = useCallback(async () => {
    try {
      const page = await partiesApi.list("customer", query, offset, PAGE);
      setRows(page.items);
      setTotal(page.total);
      setListError(null);
    } catch (e) {
      setListError(e as AppError);
    }
  }, [query, offset]);
  useEffect(() => setOffset(0), [query]);
  useEffect(() => void loadList(), [loadList]);

  const loadUnpaid = useCallback(async (c: PartyRow) => {
    const id = ++request.current;
    setError(null);
    try {
      const list = await paymentsApi.unpaid("customer", c.id);
      if (id !== request.current) return;
      setUnpaid(list);
      if (list[0]) setFrom(isoDay(list[0].at));
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    }
  }, []);

  const choose = (c: PartyRow) => {
    setChosen(c);
    setUnpaid(null);
    setPick(null);
    setHistory(null);
    setIds([]);
    setStatement(null);
    setLinePick(null);
    setFrom(today());
    setTo(today());
    setTab("unpaid");
    void loadUnpaid(c);
  };

  const compute = useCallback(
    async (list: number[]) => {
      if (!chosen) return;
      setBusy(true);
      try {
        setStatement(await statementApi.compute(chosen.id, list));
        setError(null);
      } catch (e) {
        setError(e as AppError);
      } finally {
        setBusy(false);
      }
    },
    [chosen],
  );

  const change = (list: number[]) => {
    setIds(list);
    setLinePick(null);
    void compute(list);
  };

  const selectAll = () => {
    if (!unpaid) return;
    const [start, end] = [dayRange(from)[0], dayRange(to)[1]];
    const inRange = unpaid.filter((i) => i.at >= start && i.at < end).map((i) => i.id);
    if (inRange.length === 0) return setError({ kind: "invalid", message: "No unpaid invoices from the From date to the to date." });
    change([...ids, ...inRange.filter((id) => !ids.includes(id))]);
  };

  const add = (inv: OpenInvoice | null = pick) => {
    if (!inv) return;
    if (ids.includes(inv.id)) return setError({ kind: "invalid", message: `Inv no ${inv.invRef} is already on the statement.` });
    change([...ids, inv.id]);
  };

  const showHistory = async (inv: OpenInvoice | null = pick) => {
    setTab("history");
    setHistory(null);
    if (!inv) return;
    try {
      setHistory(await statementApi.history(inv.id));
    } catch (e) {
      setError(e as AppError);
    }
  };

  const printStatement = () => {
    setAsking(false);
    if (!statement) return;
    const name = store?.storeName ?? "Store";
    setJob({
      heading: [name, store?.address ?? "", store?.phone ? `Tel. No. ${store.phone}` : "", "STATEMENT OF ACCOUNT", `Date Period From ${trandate(dayRange(from)[0])} To ${trandate(dayRange(to)[0])}`, `Date: ${trandate(Date.now())}`, statement.name, statement.address].filter(Boolean),
      columns: [{ label: "Tran Date" }, { label: "Ref. Inv. No." }, { label: "Ref. Amount", num: true }, { label: "Balance", num: true }],
      rows: statement.lines.map((l) => [trandate(l.at), l.invRef, plain(l.amountCents), plain(l.balanceCents)]),
      totals: [["PLEASE PAY THE AMOUNT OF =====>", amount(statement.totalCents)]],
      footer: `1. All check payments must be made payable to ${name}.
2. Any payments made or credits passed after the date of this statement will not be reflected in the above balance. If the amount shown in the last balance of this statement does not tally with your records, please inform us immediately.

Received Unpaid Original Copies by:


______________________________
Printed name over Signature / Date`,
    });
  };

  const datesBad = !from || !to || to < from;

  return (
    <section className="payment" aria-labelledby="soa-title">
      <h1 id="soa-title" className="sr-only">
        Statement of Account - Customer
      </h1>
      <div className="payment__left">
        <label htmlFor="soa-find" className="sr-only">
          Find customer
        </label>
        <input id="soa-find" className="input" placeholder="Find customer or code…" value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
        <div className="payment__list">
          <table className="billgrid" aria-label="Customers">
            <thead>
              <tr>
                <th className="billgrid__desc">Customer</th>
                <th className="num">Code</th>
              </tr>
            </thead>
            <tbody>
              {rows === null && !listError && (
                <tr>
                  <td colSpan={2} className="billgrid__plain">
                    Loading…
                  </td>
                </tr>
              )}
              {rows?.length === 0 && (
                <tr>
                  <td colSpan={2} className="billgrid__plain">
                    {query ? "No match." : "No customers yet (Setup → Customer)."}
                  </td>
                </tr>
              )}
              {rows?.map((r) => (
                <tr key={r.id} tabIndex={0} className={chosen?.id === r.id ? "is-pick" : undefined} aria-selected={chosen?.id === r.id} onClick={() => choose(r)} onKeyDown={(e) => e.key === "Enter" && choose(r)}>
                  <td className="billgrid__desc">{r.name}</td>
                  <td className="num">{r.code}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {listError && <ErrorBanner error={listError} onRetry={loadList} />}
        {total > PAGE && (
          <p className="billing__more muted">
            {offset + 1}–{Math.min(offset + PAGE, total)} of {total.toLocaleString("en-PH")}{" "}
            <button type="button" className="btn btn--link" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
              ‹ Previous
            </button>{" "}
            <button type="button" className="btn btn--link" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
              Next ›
            </button>
          </p>
        )}
      </div>

      <div className="payment__right">
        <div className="row">
          <span className="label">Company</span>
          <strong aria-live="polite">{chosen ? chosen.name : "Click a customer in the list."}</strong>
          <span className="salesview__spacer" />
          <label className="field--inline">
            <span className="label">From</span>
            <input type="date" className="input" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="field--inline">
            <span className="label">to</span>
            <input type="date" className="input" aria-label="to" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        {datesBad && <p className="salesview__warn">Check the dates: "to" must be on or after "From".</p>}
        <div className="row" role="tablist" aria-label="Show">
          <button type="button" role="tab" aria-selected={tab === "unpaid"} className={`btn${tab === "unpaid" ? " btn--primary" : ""}`} onClick={() => setTab("unpaid")}>
            Customers Unpaid Inv
          </button>
          <button type="button" role="tab" aria-selected={tab === "history"} className={`btn${tab === "history" ? " btn--primary" : ""}`} onClick={() => void showHistory()}>
            Customer - Invoice Payment History
          </button>
        </div>
        {error && <ErrorBanner error={error} onRetry={chosen && unpaid === null ? () => void loadUnpaid(chosen) : undefined} />}
        <div className="payment__list">
          {tab === "unpaid" ? (
            <table className="billgrid billgrid--view" aria-label="Customers Unpaid Inv">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Inv no</th>
                  <th className="num">Amount</th>
                  <th className="num">Balance</th>
                  <th>Due Date</th>
                </tr>
              </thead>
              <tbody>
                {!chosen && (
                  <tr>
                    <td colSpan={5} className="muted">
                      Click a customer to see their unpaid invoices.
                    </td>
                  </tr>
                )}
                {chosen && unpaid === null && !error && (
                  <tr>
                    <td colSpan={5} className="muted">
                      Loading…
                    </td>
                  </tr>
                )}
                {unpaid?.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted">
                      No unpaid CHARGE invoices: nothing to put on a statement.
                    </td>
                  </tr>
                )}
                {unpaid?.map((i) => (
                  <tr key={i.id} tabIndex={0} className={pick?.id === i.id ? "is-pick" : undefined} aria-selected={pick?.id === i.id} onClick={() => setPick(i)} onDoubleClick={() => add(i)} onKeyDown={(e) => e.key === "Enter" && (setPick(i), add(i))}>
                    <td>{trandate(i.at)}</td>
                    <td>{i.invRef}</td>
                    <td className="num">{plain(i.totalCents)}</td>
                    <td className="num">{plain(i.balanceCents)}</td>
                    <td>{trandate(i.dueAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="billgrid billgrid--view" aria-label="Customer - Invoice Payment History">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Inv no</th>
                  <th className="num">Payment Amount</th>
                  <th className="num">Balance</th>
                  <th>Mode of Payment</th>
                  <th>Payment ID</th>
                  <th>Bank</th>
                  <th>Check NO.</th>
                  <th>Check Date</th>
                  <th>Orno</th>
                </tr>
              </thead>
              <tbody>
                {!pick && (
                  <tr>
                    <td colSpan={10} className="muted">
                      Click an invoice in Customers Unpaid Inv first.
                    </td>
                  </tr>
                )}
                {pick && history === null && !error && (
                  <tr>
                    <td colSpan={10} className="muted">
                      Loading…
                    </td>
                  </tr>
                )}
                {pick && history?.length === 0 && (
                  <tr>
                    <td colSpan={10} className="muted">
                      No payments on Inv no {pick.invRef} yet.
                    </td>
                  </tr>
                )}
                {history?.map((h, i) => (
                  <tr key={i}>
                    <td>{trandate(h.at)}</td>
                    <td>{h.invRef}</td>
                    <td className="num">{plain(h.amountCents)}</td>
                    <td className="num">{plain(h.balanceCents)}</td>
                    <td>{h.mode}</td>
                    <td>{h.paymentId}</td>
                    <td>{h.bank}</td>
                    <td>{h.checkNo}</td>
                    <td>{h.checkDate ? trandate(h.checkDate) : ""}</td>
                    <td>{h.orNo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="row">
          <button type="button" className="btn" onClick={selectAll} disabled={!unpaid || unpaid.length === 0 || datesBad || busy}>
            Select all
          </button>
          <button type="button" className="btn" onClick={() => add()} disabled={!pick || busy}>
            Add
          </button>
        </div>

        <div className="payment__list">
          <table className="billgrid billgrid--view" aria-label="Statement">
            <thead>
              <tr>
                <th>Date</th>
                <th>Inv. No.</th>
                <th className="num">Amount</th>
                <th className="num">Payment</th>
                <th className="num">Balance</th>
                <th>Due Date</th>
                <th className="num">Avail Bal.</th>
              </tr>
            </thead>
            <tbody>
              {ids.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">
                    Nothing on the statement yet: Select all, or click an invoice and Add.
                  </td>
                </tr>
              )}
              {ids.length > 0 && !statement && (
                <tr>
                  <td colSpan={7} className="muted">
                    Computing…
                  </td>
                </tr>
              )}
              {ids.length > 0 &&
                statement?.lines.map((l, i) => (
                  <tr key={l.saleId} className={linePick === i ? "is-pick" : undefined} aria-selected={linePick === i} onClick={() => setLinePick(i)}>
                    <td>{trandate(l.at)}</td>
                    <td>{l.invRef}</td>
                    <td className="num">{plain(l.amountCents)}</td>
                    <td className="num">{plain(l.paidCents)}</td>
                    <td className="num">{plain(l.balanceCents)}</td>
                    <td>{trandate(l.dueAt)}</td>
                    <td className="num">{plain(l.runningCents)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="arl__foot">
          <span>
            PLEASE PAY THE AMOUNT OF ==&gt; <output aria-label="PLEASE PAY THE AMOUNT OF">{plain(ids.length > 0 ? (statement?.totalCents ?? 0) : 0)}</output>
          </span>
          <button
            type="button"
            className="btn"
            disabled={ids.length === 0 || busy}
            onClick={() => {
              setIds([]);
              setStatement(null);
              setLinePick(null);
            }}
          >
            Cancel
          </button>
          <button type="button" className="btn" disabled={linePick === null || busy} onClick={() => linePick !== null && statement?.lines[linePick] && change(ids.filter((id) => id !== statement.lines[linePick]!.saleId))}>
            Remove
          </button>
          <button type="button" className="btn" disabled={ids.length === 0 || busy} onClick={() => void compute(ids)}>
            {busy ? "Computing…" : "Compute"}
          </button>
          <button type="button" className="btn btn--primary" disabled={!statement || statement.lines.length === 0 || ids.length === 0 || busy} onClick={() => setAsking(true)}>
            Print
          </button>
          <button type="button" className="btn" onClick={onExit}>
            Exit
          </button>
        </div>
      </div>

      {asking && statement && (
        <Modal title="Statement of Account" onClose={() => setAsking(false)}>
          <p>
            Print this statement? {statement.name}, {statement.lines.length} invoices, {amount(statement.totalCents)}.
          </p>
          <div className="row">
            <button type="button" className="btn btn--primary" autoFocus onClick={printStatement}>
              Print
            </button>
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      {job && <PrintList job={job} onDone={endPrint} />}
    </section>
  );
}
