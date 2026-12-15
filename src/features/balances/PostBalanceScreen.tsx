import { useCallback, useEffect, useState } from "react";
import { balancesApi, type BalanceRow, type Party } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { AddPartyDialog } from "../parties/AddPartyDialog";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const PAGE = 100;
const plain = (cents: number) => amount(cents).replace("₱", "");
type Line = { row: BalanceRow; cents: number };

/** "1,250.50" or "-300" → centavos (below zero = paid ahead), or null. */
function signedCents(text: string): number | null {
  const t = text.trim();
  const minus = t.startsWith("-");
  const c = toCents(minus ? t.slice(1) : t);
  return c === null ? null : minus ? -c : c;
}

/**
 * Utility → Post Customer Balance / Post Supplier Balance (their `pcbal` / `psbal`): the Date; the list (Customer |
 * Code | Cust. Balance) with a find box; click a name, type its balance, Add (Enter) puts it on the list to post;
 * Remove, Cancel, Post Beg. Balance (all lines at once, after a question), Exit.
 */
export function PostBalanceScreen({ party, onExit }: { party: Party; onExit: () => void }) {
  const who = party === "customer" ? "Customer" : "Supplier";
  const [date, setDate] = useState(today());
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<BalanceRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [listError, setListError] = useState<AppError | null>(null);
  const [pick, setPick] = useState<BalanceRow | null>(null);
  const [text, setText] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [linePick, setLinePick] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<"post" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const page = await balancesApi.page(party, query, offset, PAGE);
      setRows(page.items);
      setTotal(page.total);
      setListError(null);
    } catch (e) {
      setListError(e as AppError);
    }
  }, [party, query, offset]);
  useEffect(() => setOffset(0), [query]);
  useEffect(() => void load(), [load]);

  const cents = signedCents(text);
  const choose = (r: BalanceRow) => {
    setPick(r);
    setText((r.openingCents / 100).toFixed(2));
    setDone(null);
  };

  const add = () => {
    if (!pick || cents === null) return;
    setLines((ls) => [...ls.filter((l) => l.row.id !== pick.id), { row: pick, cents }]);
    setPick(null);
    setText("");
    setError(null);
  };

  const post = async () => {
    setBusy(true);
    try {
      const n = await balancesApi.post(party, dayRange(date)[0], lines.map((l) => ({ partyId: l.row.id, amountCents: l.cents })));
      setLines([]);
      setLinePick(null);
      setAsking(null);
      setError(null);
      setDone(`Posted ${n} beginning ${n === 1 ? "balance" : "balances"} dated ${trandate(dayRange(date)[0])}.`);
      await load();
    } catch (e) {
      setAsking(null);
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="payment" aria-labelledby="pbal-title">
      <div className="payment__left">
        <h1 id="pbal-title" className="entry__title">
          Post {who} Beginning Balance
        </h1>
        <div className="row">
          <label className="field--inline">
            <span className="label">Date</span>
            <input type="date" className="input" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value || today())} />
          </label>
          <input className="input" placeholder={`Find ${who.toLowerCase()} or code…`} aria-label={`Find ${who}`} value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            + Add {who.toLowerCase()}
          </button>
        </div>
        <div className="payment__list">
          <table className="billgrid" aria-label={`${who}s`}>
            <thead>
              <tr>
                <th className="billgrid__desc">{who}</th>
                <th className="num">Code</th>
                <th className="num">{party === "customer" ? "Cust. Balance" : "Supplier Balance"}</th>
              </tr>
            </thead>
            <tbody>
              {rows === null && !listError && (
                <tr>
                  <td colSpan={3} className="billgrid__plain">
                    Loading…
                  </td>
                </tr>
              )}
              {rows?.length === 0 && (
                <tr>
                  <td colSpan={3} className="billgrid__plain">
                    {query ? `No match. A new one? Press + Add ${who.toLowerCase()}.` : `No ${who.toLowerCase()}s yet: press + Add ${who.toLowerCase()}.`}
                  </td>
                </tr>
              )}
              {rows?.map((r) => (
                <tr key={r.id} tabIndex={0} className={pick?.id === r.id ? "is-pick" : undefined} aria-selected={pick?.id === r.id} onClick={() => choose(r)} onKeyDown={(e) => e.key === "Enter" && choose(r)}>
                  <td className="billgrid__desc">{r.name}</td>
                  <td className="num">{r.code}</td>
                  <td className="num" title={r.asOfMs ? `Posted for ${trandate(r.asOfMs)}` : "Never posted"}>
                    {plain(r.openingCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {listError && <ErrorBanner error={listError} onRetry={load} />}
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

      {adding && (
        <AddPartyDialog
          party={party}
          name={query}
          onClose={() => setAdding(false)}
          onAdded={(p) => {
            setAdding(false);
            choose({ id: p.id, code: p.code, name: p.name, openingCents: 0, asOfMs: null });
            if (p.name === query) void load();
            else setQuery(p.name);
          }}
        />
      )}

      <div className="payment__right">
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <strong aria-live="polite">{pick ? pick.name : `Click a ${who.toLowerCase()} in the list.`}</strong>
          <label className="field--inline">
            <span className="label">Balance</span>
            <input className="input" inputMode="decimal" aria-label="Balance" value={text} disabled={!pick} onChange={(e) => setText(e.target.value)} aria-invalid={pick !== null && cents === null} />
          </label>
          <button type="submit" className="btn" disabled={!pick || cents === null}>
            Add
          </button>
        </form>
        {pick && cents === null && (
          <p className="field-error" role="alert">
            Type the balance in pesos, e.g. 1,250.50 (below zero = paid ahead).
          </p>
        )}
        {error && <ErrorBanner error={error} />}
        {done && (
          <p className="muted" role="status">
            {done}
          </p>
        )}
        <div className="payment__list">
          <table className="billgrid" aria-label="To post">
            <thead>
              <tr>
                <th className="billgrid__desc">{who}</th>
                <th className="num">Code</th>
                <th className="num">Beg. Balance</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 && (
                <tr>
                  <td colSpan={3} className="billgrid__plain">
                    Nothing to post yet: click a name, type the balance, Add.
                  </td>
                </tr>
              )}
              {lines.map((l, i) => (
                <tr key={l.row.id} className={linePick === i ? "is-pick" : undefined} aria-selected={linePick === i} onClick={() => setLinePick(i)}>
                  <td className="billgrid__desc">{l.row.name}</td>
                  <td className="num">{l.row.code}</td>
                  <td className="num">{plain(l.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="arl__foot">
          <button
            type="button"
            className="btn"
            disabled={linePick === null || busy}
            onClick={() => {
              setLines((ls) => ls.filter((_, i) => i !== linePick));
              setLinePick(null);
            }}
          >
            Remove
          </button>
          <button
            type="button"
            className="btn"
            disabled={lines.length === 0 || busy}
            onClick={() => {
              setLines([]);
              setLinePick(null);
            }}
          >
            Cancel
          </button>
          <button type="button" className="btn btn--primary" disabled={lines.length === 0 || busy} onClick={() => setAsking("post")}>
            Post Beg. Balance
          </button>
          <button type="button" className="btn" onClick={() => (lines.length > 0 ? setAsking("exit") : onExit())}>
            Exit
          </button>
        </div>
      </div>

      {asking === "post" && (
        <Modal title="Post Beg. Balance" onClose={() => setAsking(null)} locked={busy}>
          <p>
            Post {lines.length} beginning {lines.length === 1 ? "balance" : "balances"} dated {trandate(dayRange(date)[0])}? A balance posted before for the same {who.toLowerCase()} is replaced, and their ledger and balance change with it.
          </p>
          <div className="row">
            <button type="button" className="btn btn--primary" autoFocus disabled={busy} onClick={() => void post()}>
              {busy ? "Posting…" : "Post"}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setAsking(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      {asking === "exit" && (
        <Modal title="Leave without posting?" onClose={() => setAsking(null)}>
          <p>
            {lines.length} {lines.length === 1 ? "balance is" : "balances are"} on the list and not posted yet.
          </p>
          <div className="row">
            <button type="button" className="btn btn--danger" onClick={onExit}>
              Leave without posting
            </button>
            <button type="button" className="btn" autoFocus onClick={() => setAsking(null)}>
              Stay
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
