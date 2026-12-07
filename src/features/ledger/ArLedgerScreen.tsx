import { useCallback, useEffect, useRef, useState } from "react";
import type { AppError } from "../../lib/errors";
import { ledgerApi, partiesApi, type ArLedger, type Party, type PartyRow } from "../../lib/api";
import { ErrorBanner } from "../../components/ErrorBanner";
import { amount } from "../billing/format";

const PAGE = 100;
const LINES = 100;
const plain = (cents: number) => amount(cents).replace("₱", "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH", { year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * Monitoring → AR Ledger - Customer / - Supplier (their `s1` / `slgr1`): the list (Customer | Code) with its find box
 * on the left; click a name → Display Ledger → its lines on the right (Date, Inv. No., Description, Debit, Credit,
 * Avail Bal., and the check of a payment), newest first, more while scrolling; CREDIT LIMIT and Total PDC at the
 * bottom; Exit.
 */
export function ArLedgerScreen({ party, onExit }: { party: Party; onExit: () => void }) {
  const who = party === "customer" ? "Customer" : "Supplier";
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<PartyRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [listError, setListError] = useState<AppError | null>(null);
  const [chosen, setChosen] = useState<PartyRow | null>(null);
  const [ledger, setLedger] = useState<ArLedger | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const request = useRef(0);
  const sentinel = useRef<HTMLTableRowElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);

  const loadList = useCallback(async () => {
    try {
      const page = await partiesApi.list(party, query, offset, PAGE);
      setRows(page.items);
      setTotal(page.total);
      setListError(null);
    } catch (e) {
      setListError(e as AppError);
    }
  }, [party, query, offset]);
  useEffect(() => setOffset(0), [query]);
  useEffect(() => void loadList(), [loadList]);

  const display = async (p: PartyRow | null = chosen) => {
    if (!p) return setError({ kind: "invalid", message: `Click a ${who.toLowerCase()} in the list first.` });
    const id = ++request.current;
    setBusy(true);
    setError(null);
    try {
      const l = await ledgerApi.page(party, p.id, 0, LINES);
      if (id === request.current) setLedger(l);
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      if (id === request.current) setBusy(false);
    }
  };

  const loadMore = useCallback(async () => {
    if (!ledger || !chosen || moreBusy || busy || ledger.items.length >= ledger.total) return;
    const id = request.current;
    setMoreBusy(true);
    try {
      const next = await ledgerApi.page(party, chosen.id, ledger.items.length, LINES);
      if (id === request.current) setLedger((l) => (l ? { ...l, items: [...l.items, ...next.items] } : l));
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      setMoreBusy(false);
    }
  }, [ledger, chosen, moreBusy, busy, party]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && void loadMore(), { root: box.current, rootMargin: "400px" });
    watch.observe(target);
    return () => watch.disconnect();
  }, [loadMore]);

  const choose = (p: PartyRow) => {
    request.current++;
    setChosen(p);
    setLedger(null);
    setBusy(false);
    setError(null);
  };

  return (
    <section className="payment" aria-labelledby="arl-title">
      <h1 id="arl-title" className="sr-only">
        {who} AR Ledger
      </h1>
      <div className="payment__left">
        <label htmlFor="arl-find" className="sr-only">
          Find {who}
        </label>
        <input id="arl-find" className="input" placeholder={`Find ${who.toLowerCase()} or code…`} value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
        <div className="payment__list">
          <table className="billgrid" aria-label={`${who}s`}>
            <thead>
              <tr>
                <th className="billgrid__desc">{who}</th>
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
                    {query ? "No match." : `No ${who.toLowerCase()}s yet (Setup → ${who}).`}
                  </td>
                </tr>
              )}
              {rows?.map((r) => (
                <tr key={r.id} tabIndex={0} className={chosen?.id === r.id ? "is-pick" : undefined} aria-selected={chosen?.id === r.id} onClick={() => choose(r)} onDoubleClick={() => void display(r)} onKeyDown={(e) => e.key === "Enter" && (choose(r), void display(r))}>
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
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void display()}>
            {busy ? "Loading…" : "Display Ledger"}
          </button>
          <strong aria-live="polite">{chosen ? chosen.name : `Click a ${who.toLowerCase()} in the list.`}</strong>
          {ledger?.address && <span className="muted">{ledger.address}</span>}
        </div>
        {error && <ErrorBanner error={error} onRetry={chosen ? () => void display() : undefined} />}
        <div className="payment__list" ref={box}>
          <table className="table table--dense" aria-label="Ledger">
            <thead>
              <tr>
                <th>Date</th>
                <th>Inv. No.</th>
                <th>Description</th>
                <th className="num">Debit</th>
                <th className="num">Credit</th>
                <th className="num">Avail Bal.</th>
                <th>M O P</th>
                <th>Bank</th>
                <th>Check No.</th>
                <th>Check Date</th>
                <th>OR No.</th>
              </tr>
            </thead>
            <tbody>
              {!ledger && (
                <tr>
                  <td colSpan={11} className="muted">
                    {busy ? "Loading…" : "Click a name, then Display Ledger."}
                  </td>
                </tr>
              )}
              {ledger?.items.length === 0 && (
                <tr>
                  <td colSpan={11} className="muted">
                    Nothing on this ledger yet: no CHARGE {party === "customer" ? "invoice" : "delivery"}, payment or adjustment.
                  </td>
                </tr>
              )}
              {ledger?.items.map((l, i) => (
                <tr key={i}>
                  <td>{day(l.at)}</td>
                  <td>{l.invNo}</td>
                  <td>{l.description}</td>
                  <td className="num">{l.debitCents ? plain(l.debitCents) : ""}</td>
                  <td className="num">{l.creditCents ? plain(l.creditCents) : ""}</td>
                  <td className="num">{plain(l.balanceCents)}</td>
                  <td>{l.mode}</td>
                  <td>{l.bank}</td>
                  <td>{l.checkNo}</td>
                  <td>{l.checkDate ? day(l.checkDate) : ""}</td>
                  <td>{l.orNo}</td>
                </tr>
              ))}
              {ledger && ledger.items.length < ledger.total && (
                <tr ref={sentinel}>
                  <td colSpan={11} className="muted">
                    Showing the newest {ledger.items.length.toLocaleString("en-PH")} of {ledger.total.toLocaleString("en-PH")} lines.{" "}
                    <button type="button" className="btn btn--ghost" disabled={moreBusy} onClick={() => void loadMore()}>
                      {moreBusy ? "Loading…" : "Show more"}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="arl__foot">
          {party === "customer" && (
            <span>
              CREDIT LIMIT ==&gt; <output aria-label="CREDIT LIMIT">{plain(ledger?.creditLimitCents ?? chosen?.creditLimitCents ?? 0)}</output>
            </span>
          )}
          <span>
            Total PDC ==&gt; <output aria-label="Total PDC">{plain(ledger?.pdcCents ?? 0)}</output>
          </span>
          <button type="button" className="btn" onClick={onExit}>
            Exit
          </button>
        </div>
      </div>
    </section>
  );
}
