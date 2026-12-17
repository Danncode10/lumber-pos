import { useCallback, useEffect, useRef, useState } from "react";
import type { AppError } from "../../lib/errors";
import { ledgerApi, partiesApi, type ArLedger, type Party, type PartyRow } from "../../lib/api";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Pager } from "../../components/Pager";
import { amount } from "../billing/format";

const PAGE = 100;
const LINES = 100;
const plain = (cents: number) => amount(cents).replace("₱", "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH", { year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * Monitoring → AR Ledger - Customer / - Supplier (modern look): find and click a customer or supplier on the left
 * (with their Balance) to load their running ledger immediately on the right, newest first.
 */
export function ArLedgerScreen({ party: initialParty = "customer", onExit }: { party?: Party; onExit: () => void }) {
  const [party, setParty] = useState<Party>(initialParty);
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

  const switchParty = (next: Party) => {
    if (next === party) return;
    setParty(next);
    setQuery("");
    setOffset(0);
    setRows(null);
    setTotal(0);
    setChosen(null);
    setLedger(null);
    setError(null);
    setListError(null);
  };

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

  const display = useCallback(
    async (p: PartyRow | null = chosen) => {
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
    },
    [chosen, party, who],
  );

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
    setChosen(p);
    setLedger(null);
    setError(null);
    void display(p);
  };

  return (
    <section className="page--desk" aria-labelledby="arl-title">
      <h1 id="arl-title" className="sr-only">
        {who} AR Ledger
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk work__body--pay">
          <div className="work__pane">
            <div className="segmented" role="tablist" aria-label="AR Ledger">
              <button type="button" role="tab" aria-selected={party === "customer"} className={`segmented__item${party === "customer" ? " is-on" : ""}`} onClick={() => switchParty("customer")}>
                Customer
              </button>
              <button type="button" role="tab" aria-selected={party === "supplier"} className={`segmented__item${party === "supplier" ? " is-on" : ""}`} onClick={() => switchParty("supplier")}>
                Supplier
              </button>
            </div>
            <div className="work__find">
              <label htmlFor="arl-find" className="label">
                Find
              </label>
              <input id="arl-find" className="input" type="search" placeholder={`Find ${who.toLowerCase()} or code…`} value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label={`${who}s`}>
                <thead>
                  <tr>
                    <th>{who}</th>
                    <th className="num">Code</th>
                    <th className="num">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {rows === null && !listError && (
                    <tr>
                      <td colSpan={3} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {rows?.length === 0 && (
                    <tr>
                      <td colSpan={3} className="muted">
                        {query ? "No match." : `No ${who.toLowerCase()}s yet (Setup → ${who}).`}
                      </td>
                    </tr>
                  )}
                  {rows?.map((r) => (
                    <tr
                      key={r.id}
                      tabIndex={0}
                      className={chosen?.id === r.id ? "is-pick" : undefined}
                      aria-selected={chosen?.id === r.id}
                      onClick={() => choose(r)}
                      onKeyDown={(e) => e.key === "Enter" && choose(r)}
                    >
                      <td className="work__name strong">{r.name}</td>
                      <td className="num">{r.code}</td>
                      <td className="num">{r.balanceCents ? plain(r.balanceCents) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {listError && <ErrorBanner error={listError} onRetry={loadList} />}
            <Pager offset={offset} limit={PAGE} total={total} onPage={setOffset} label="List pages" />
          </div>

          <div className="work__pane">
            <div className="work__head">
              <h2>{chosen ? chosen.name : `${who} AR Ledger`}</h2>
              <button type="button" className="btn" disabled={busy || !chosen} onClick={() => void display()}>
                {busy ? "Loading…" : "Display Ledger"}
              </button>
            </div>
            <p className="muted pay__note">
              {ledger?.address ? `${ledger.address} · ` : ""}
              {party === "customer"
                ? "Debit = owes more (charge sale, adjustment +) · Credit = paid or returned · Avail Bal. = still owed now."
                : "Debit = store owes more (charge delivery, adjustment +) · Credit = paid or returned · Avail Bal. = store still owes."}
            </p>
            {error && <ErrorBanner error={error} onRetry={chosen ? () => void display() : undefined} />}
            <div className="work__list work__list--dense" ref={box}>
              <table className="table" aria-label="Ledger">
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
                        {busy ? "Loading…" : `Click a ${who.toLowerCase()} on the left to see their ledger.`}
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
                      <td className="strong">{l.invNo}</td>
                      <td>{l.description}</td>
                      <td className="num">{l.debitCents ? plain(l.debitCents) : ""}</td>
                      <td className="num">{l.creditCents ? plain(l.creditCents) : ""}</td>
                      <td className="num strong">{plain(l.balanceCents)}</td>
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
            <div className="desk__end">
              <div className="work__bar">
                <button type="button" className="btn btn--ghost" onClick={onExit}>
                  Exit
                </button>
              </div>
              <dl className="desk__totals">
                {party === "customer" && (
                  <div>
                    <dt id="arl-limit">CREDIT LIMIT</dt>
                    <dd>
                      <output aria-label="CREDIT LIMIT" aria-labelledby="arl-limit">
                        {plain(ledger?.creditLimitCents ?? chosen?.creditLimitCents ?? 0)}
                      </output>
                    </dd>
                  </div>
                )}
                <div>
                  <dt id="arl-pdc">Total PDC</dt>
                  <dd>
                    <output aria-label="Total PDC" aria-labelledby="arl-pdc">
                      {plain(ledger?.pdcCents ?? 0)}
                    </output>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
