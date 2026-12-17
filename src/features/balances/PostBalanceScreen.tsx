import { useCallback, useEffect, useState } from "react";
import { balancesApi, type BalanceRow, type Party } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { WorkSay } from "../../components/Work";
import { AddPartyDialog } from "../parties/AddPartyDialog";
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
 * Utility → Post Customer Balance / Post Supplier Balance (modern look): find and click a name on the left, enter
 * their starting balance on the right, Add to the list, then Post Beg. Balance all at once.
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
    <section className="page--desk" aria-labelledby="pbal-title">
      <h1 id="pbal-title" className="sr-only">
        Post {who} Beginning Balance
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk">
          <div className="work__pane">
            <div className="work__find">
              <label htmlFor="pbal-find" className="label">
                Find
              </label>
              <input id="pbal-find" className="input" type="search" placeholder={`Find ${who.toLowerCase()} or code…`} aria-label={`Find ${who}`} value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
              <button type="button" className="btn" onClick={() => setAdding(true)}>
                + Add {who.toLowerCase()}
              </button>
            </div>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label={`${who}s`}>
                <thead>
                  <tr>
                    <th>{who}</th>
                    <th className="num">Code</th>
                    <th className="num">{party === "customer" ? "Cust. Balance" : "Supplier Balance"}</th>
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
                        {query ? `No match. A new one? Press + Add ${who.toLowerCase()}.` : `No ${who.toLowerCase()}s yet: press + Add ${who.toLowerCase()}.`}
                      </td>
                    </tr>
                  )}
                  {rows?.map((r) => (
                    <tr key={r.id} tabIndex={0} className={pick?.id === r.id ? "is-pick" : undefined} aria-selected={pick?.id === r.id} onClick={() => choose(r)} onKeyDown={(e) => e.key === "Enter" && choose(r)}>
                      <td className="work__name strong">{r.name}</td>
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
            <Pager offset={offset} limit={PAGE} total={total} onPage={setOffset} label="List pages" />
          </div>

          <div className="work__pane">
            <div className="work__head">
              <h2>Post {who} Beginning Balance</h2>
              <Field id="pbal-date" label="Date">
                <input id="pbal-date" type="date" className="input" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value || today())} />
              </Field>
            </div>
            <p className="muted pay__note">
              {party === "customer"
                ? "Set what a customer already owed before using this program (use minus like -300 if they paid ahead)."
                : "Set what the store already owed a supplier before using this program (use minus if paid ahead)."}
            </p>
            <form
              className="work__three"
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <div className="field">
                <span className="label">{who}</span>
                <span className="field__text strong" aria-live="polite">
                  {pick ? pick.name : `Click a ${who.toLowerCase()} on the left`}
                </span>
              </div>
              <Field id="pbal-amount" label="Balance" error={pick && cents === null ? "Type pesos, e.g. 1,250.50 (minus = paid ahead)." : null}>
                <input id="pbal-amount" className="input num" inputMode="decimal" aria-label="Balance" value={text} disabled={!pick} onChange={(e) => setText(e.target.value)} aria-invalid={pick !== null && cents === null} />
              </Field>
              <button type="submit" className={`btn work__beside${pick && cents !== null ? " btn--primary" : ""}`} disabled={!pick || cents === null}>
                Add
              </button>
            </form>

            <div className="work__subbar">
              <h3>Ready to post ({lines.length})</h3>
              {lines.length > 0 && (
                <div className="work__bar">
                  {linePick !== null && (
                    <button
                      type="button"
                      className="btn btn--danger-quiet"
                      disabled={busy}
                      onClick={() => {
                        setLines((ls) => ls.filter((_, i) => i !== linePick));
                        setLinePick(null);
                      }}
                    >
                      Remove
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => {
                      setLines([]);
                      setLinePick(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label="To post">
                <thead>
                  <tr>
                    <th>{who}</th>
                    <th className="num">Code</th>
                    <th className="num">Beg. Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.length === 0 && (
                    <tr>
                      <td colSpan={3} className="muted">
                        Nothing to post yet: click a name on the left, type the balance, press Add.
                      </td>
                    </tr>
                  )}
                  {lines.map((l, i) => (
                    <tr key={l.row.id} className={linePick === i ? "is-pick" : undefined} aria-selected={linePick === i} onClick={() => setLinePick(i)}>
                      <td className="work__name strong">{l.row.name}</td>
                      <td className="num">{l.row.code}</td>
                      <td className="num strong">{plain(l.cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <WorkSay error={error} done={done} />
            <div className="desk__end">
              <div className="work__bar">
                <button type="button" className="btn btn--primary" disabled={lines.length === 0 || busy} onClick={() => setAsking("post")}>
                  Post Beg. Balance
                </button>
                <button type="button" className="btn btn--ghost work__close" onClick={() => (lines.length > 0 ? setAsking("exit") : onExit())}>
                  Exit
                </button>
              </div>
            </div>
          </div>
        </div>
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

      {asking === "post" && (
        <Modal title="Post Beg. Balance" onClose={() => setAsking(null)} locked={busy}>
          <p>
            Post {lines.length} beginning {lines.length === 1 ? "balance" : "balances"} dated {trandate(dayRange(date)[0])}? A balance posted before for the same {who.toLowerCase()} is replaced, and their ledger and balance change with it.
          </p>
          <div className="dialog__actions">
            <button type="button" className="btn" disabled={busy} onClick={() => setAsking(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" autoFocus disabled={busy} onClick={() => void post()}>
              {busy ? "Posting…" : "Post"}
            </button>
          </div>
        </Modal>
      )}
      {asking === "exit" && (
        <Modal title="Leave without posting?" onClose={() => setAsking(null)}>
          <p>
            {lines.length} {lines.length === 1 ? "balance is" : "balances are"} on the list and not posted yet.
          </p>
          <div className="dialog__actions">
            <button type="button" className="btn" autoFocus onClick={() => setAsking(null)}>
              Stay
            </button>
            <button type="button" className="btn btn--danger" onClick={onExit}>
              Leave without posting
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
