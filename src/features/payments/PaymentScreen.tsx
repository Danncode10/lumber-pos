import { useCallback, useEffect, useState } from "react";
import { partiesApi, paymentsApi, setupListsApi, type OpenInvoice, type Party, type PartyRow, type PayMode } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";

const PAGE = 50;

const plain = (cents: number) => amount(cents).replace("₱", "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH");

/** Compute, like theirs: the TOTAL PAYMENT over the picked invoices, oldest first. */
export function spread(total: number, invoices: OpenInvoice[]): number[] {
  let left = total;
  return invoices.map((i) => {
    const part = Math.min(left, Math.max(0, i.balanceCents));
    left -= part;
    return part;
  });
}

/**
 * Transaction → Payment ▸ Customer / Supplier, like the old Payment Entry (`cpymnt01`, `spaymnt2`): the list on the
 * left (Company | Code), their unpaid invoices on the right (tick, or Select all → Add), the red Payment Entry band
 * (Date of Payment, Mode of Payment, Bank, Check Number, Check Date, OR Number, Payment ID, TOTAL AMOUNT, TOTAL
 * PAYMENT), and Compute → Save.
 */
export function PaymentScreen({ party, onExit, onDirty }: { party: Party; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const isCustomer = party === "customer";
  const who = isCustomer ? "Customer" : "Supplier";
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<PartyRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [listError, setListError] = useState<AppError | null>(null);
  const [chosen, setChosen] = useState<PartyRow | null>(null);
  const [open, setOpen] = useState<OpenInvoice[] | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [added, setAdded] = useState<OpenInvoice[]>([]);
  const [pickedAdded, setPickedAdded] = useState<number | null>(null);
  const [computed, setComputed] = useState<number[] | null>(null);
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState<PayMode | "">("");
  const [banks, setBanks] = useState<string[]>([]);
  const [bank, setBank] = useState("");
  const [checkNo, setCheckNo] = useState("");
  const [checkDate, setCheckDate] = useState(today());
  const [orNo, setOrNo] = useState("");
  const [nextId, setNextId] = useState<number | null>(null);
  const [payment, setPayment] = useState("");
  const [ask, setAsk] = useState<"save" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const dirty = added.length > 0;
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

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
  useEffect(() => {
    const t = window.setTimeout(() => void loadList(), 120);
    return () => window.clearTimeout(t);
  }, [loadList]);

  const loadId = () =>
    paymentsApi
      .nextId()
      .then(setNextId)
      .catch(() => setNextId(null));
  useEffect(() => {
    void loadId();
    setupListsApi
      .list(isCustomer ? "bank_customer" : "bank_supplier", "", 0, 200)
      .then((p) => setBanks(p.items.map((b) => b.name)))
      .catch(() => setBanks([]));
  }, [isCustomer]);

  const loadOpen = useCallback(async (p: PartyRow) => {
    setOpen(null);
    try {
      setOpen(await paymentsApi.unpaid(party, p.id));
    } catch (e) {
      setError(e as AppError);
      setOpen([]);
    }
  }, [party]);

  const choose = (p: PartyRow) => {
    if (dirty && p.id !== chosen?.id) {
      setError({ kind: "invalid", message: `Save or Cancel the payment of ${chosen?.name} first.` });
      return;
    }
    setChosen(p);
    setTicked(new Set());
    setError(null);
    setDone(null);
    void loadOpen(p);
  };

  const cancel = () => {
    setAdded([]);
    setTicked(new Set());
    setComputed(null);
    setPayment("");
    setPickedAdded(null);
    setError(null);
  };

  const add = () => {
    const more = (open ?? []).filter((o) => ticked.has(o.id) && !added.some((a) => a.id === o.id));
    if (more.length === 0) {
      setError({ kind: "invalid", message: "Tick the unpaid invoices first (or Select all), then Add." });
      return;
    }
    const next = [...added, ...more].sort((a, b) => a.at - b.at || a.id - b.id);
    setAdded(next);
    setTicked(new Set());
    setComputed(null);
    setError(null);
    if (!payment) setPayment((next.reduce((s, o) => s + o.balanceCents, 0) / 100).toFixed(2));
  };

  const totalAmount = added.reduce((s, o) => s + o.balanceCents, 0);
  const paying = toCents(payment);

  const compute = () => {
    if (added.length === 0) return setError({ kind: "invalid", message: "Add the invoices to pay first." });
    if (paying === null || paying <= 0) return setError({ kind: "invalid", message: "Type the TOTAL PAYMENT." });
    if (paying > totalAmount) {
      return setError({ kind: "invalid", message: `The TOTAL PAYMENT ${amount(paying)} is more than the TOTAL AMOUNT of the invoices picked (${amount(totalAmount)}).` });
    }
    setError(null);
    setComputed(spread(paying, added));
  };

  const trySave = () => {
    const invalid = (message: string) => setError({ kind: "invalid", message });
    if (!computed) return invalid("Press Compute first.");
    if (!mode) return invalid("Choose the Mode of Payment.");
    if (mode === "Check" && !bank) return invalid("Choose the Bank of the check.");
    if (mode === "Check" && !checkNo.trim()) return invalid("Type the Check Number.");
    if (isCustomer && !orNo.trim()) return invalid("Type the OR Number (the receipt given to the customer).");
    setError(null);
    setAsk("save");
  };

  const save = async () => {
    setAsk(null);
    if (!chosen || paying === null || !mode) return;
    setBusy(true);
    try {
      const p = await paymentsApi.save({
        party,
        partyId: chosen.id,
        paidAt: date === today() ? null : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now()),
        mode,
        bank: mode === "Check" ? bank : "",
        checkNo: mode === "Check" ? checkNo : "",
        checkDate: mode === "Check" ? new Date(`${checkDate}T12:00:00`).getTime() : null,
        orNo,
        amountCents: paying,
        invoices: added.map((o) => o.id),
      });
      cancel();
      setOrNo("");
      setCheckNo("");
      setDone(`Payment ID ${p.id} saved: ${amount(p.amountCents)} from ${p.partyName}${p.pdc ? " (PDC)" : ""}.`);
      await Promise.all([loadOpen(chosen), loadList(), loadId()]);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const pickBank = (name: string) => {
    setBank(name);
    if (!isCustomer && name) {
      paymentsApi
        .nextCheck(name)
        .then((n) => setCheckNo(n))
        .catch(() => {});
    }
  };

  const allTicked = (open ?? []).length > 0 && (open ?? []).every((o) => ticked.has(o.id) || added.some((a) => a.id === o.id));

  return (
    <section className="payment" aria-labelledby="payment-title">
      <h1 id="payment-title" className="sr-only">
        Payment Entry - {who}
      </h1>
      <div className="payment__left">
        <label htmlFor="pay-find" className="sr-only">
          Find {who}
        </label>
        <input id="pay-find" className="input" placeholder={`Find ${who.toLowerCase()} or code…`} value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
        <div className="payment__list">
          <table className="billgrid" aria-label={`${who}s`}>
            <thead>
              <tr>
                <th className="billgrid__desc">{who}</th>
                <th className="num">Code</th>
                <th className="num">Balance</th>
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
                    {query ? "No match." : `No ${who.toLowerCase()}s yet (Setup → ${who}).`}
                  </td>
                </tr>
              )}
              {rows?.map((r) => (
                <tr key={r.id} className={chosen?.id === r.id ? "is-pick" : undefined} aria-selected={chosen?.id === r.id} onClick={() => choose(r)}>
                  <td className="billgrid__desc">{r.name}</td>
                  <td className="num">{r.code}</td>
                  <td className="num">{r.balanceCents ? plain(r.balanceCents) : ""}</td>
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

        <div className="payment__band" role="group" aria-labelledby="pay-band">
          <h2 id="pay-band" className="payment__band-title">
            {who} - Payment Entry
          </h2>
          <div className="payment__fields">
            <label htmlFor="pay-date">Date of Payment</label>
            <label htmlFor="pay-mode">Mode of Payment</label>
            <label htmlFor="pay-bank">Bank</label>
            <label htmlFor="pay-checkno">Check Number</label>
            <input id="pay-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
            <select id="pay-mode" className="input" value={mode} onChange={(e) => setMode(e.target.value as PayMode | "")}>
              <option value="" />
              <option value="Cash">Cash</option>
              <option value="Check">Check</option>
            </select>
            <select id="pay-bank" className="input" disabled={mode !== "Check"} value={mode === "Check" ? bank : ""} onChange={(e) => pickBank(e.target.value)}>
              <option value="">{mode === "Check" ? "" : "Check only"}</option>
              {banks.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <input id="pay-checkno" className="input" disabled={mode !== "Check"} placeholder={mode === "Check" ? "" : "Check only"} maxLength={30} value={mode === "Check" ? checkNo : ""} onChange={(e) => setCheckNo(e.target.value)} />
            <label htmlFor="pay-checkdate">Check Date</label>
            <span />
            <label htmlFor="pay-or">OR Number</label>
            <label htmlFor="pay-id">Payment ID</label>
            <input id="pay-checkdate" className="input" type="date" disabled={mode !== "Check"} value={checkDate} onChange={(e) => setCheckDate(e.target.value || today())} />
            <span className="muted payment__pdc">{mode === "Check" && checkDate > date ? "PDC (post-dated)" : ""}</span>
            <input id="pay-or" className="input" maxLength={20} value={orNo} onChange={(e) => setOrNo(e.target.value)} />
            <input id="pay-id" className="input num" readOnly tabIndex={-1} value={nextId ?? ""} />
          </div>
          <div className="payment__totals">
            <span className="strong">TOTAL AMOUNT</span>
            <output className="payment__total" aria-label="TOTAL AMOUNT">
              {plain(totalAmount)}
            </output>
            <label htmlFor="pay-amount" className="strong">
              TOTAL PAYMENT
            </label>
            <input
              id="pay-amount"
              className="input num"
              inputMode="decimal"
              value={payment}
              onChange={(e) => {
                setPayment(e.target.value);
                setComputed(null);
              }}
            />
          </div>
        </div>
      </div>

      <div className="payment__right">
        <p className="payment__company">
          <span className="muted">Company</span> <strong>{chosen?.name ?? ""}</strong>
        </p>
        <h2 className="payment__head">{who}s Unpaid Inv</h2>
        <div className="payment__open">
          <table className="table table--dense" aria-label="Unpaid invoices">
            <thead>
              <tr>
                <th>
                  <span className="sr-only">Pick</span>
                </th>
                <th>Inv no.</th>
                <th>Date</th>
                <th>Due</th>
                <th className="num">Inv. Total</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {!chosen && (
                <tr>
                  <td colSpan={6} className="muted">
                    Click a {who.toLowerCase()} on the left.
                  </td>
                </tr>
              )}
              {chosen && open === null && (
                <tr>
                  <td colSpan={6} className="muted">
                    Loading…
                  </td>
                </tr>
              )}
              {open?.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No unpaid invoices.
                  </td>
                </tr>
              )}
              {open?.map((o) => {
                const isAdded = added.some((a) => a.id === o.id);
                return (
                  <tr key={o.id} className={isAdded ? "is-hidden" : undefined}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Pick ${o.invRef}`}
                        disabled={isAdded}
                        checked={isAdded || ticked.has(o.id)}
                        onChange={(e) =>
                          setTicked((t) => {
                            const n = new Set(t);
                            if (e.target.checked) n.add(o.id);
                            else n.delete(o.id);
                            return n;
                          })
                        }
                      />
                    </td>
                    <td>{o.invRef}</td>
                    <td>{day(o.at)}</td>
                    <td className={o.dueAt < Date.now() ? "is-low" : undefined}>{day(o.dueAt)}</td>
                    <td className="num">{plain(o.totalCents)}</td>
                    <td className="num">{plain(o.balanceCents)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="entry__buttons">
          <button type="button" className="btn" disabled={!open?.length || allTicked} onClick={() => setTicked(new Set((open ?? []).filter((o) => !added.some((a) => a.id === o.id)).map((o) => o.id)))}>
            Select all
          </button>
          <button type="button" className="btn" disabled={ticked.size === 0} onClick={add}>
            Add
          </button>
        </div>
        <div className="payment__added">
          <table className="table table--dense" aria-label="Invoices to pay">
            <thead>
              <tr>
                <th>Inv no.</th>
                <th>Date</th>
                <th className="num">Balance</th>
                <th className="num">Payment</th>
              </tr>
            </thead>
            <tbody>
              {added.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">
                    Tick invoices above and press Add.
                  </td>
                </tr>
              )}
              {added.map((o, i) => (
                <tr key={o.id} className={pickedAdded === o.id ? "is-pick" : undefined} aria-selected={pickedAdded === o.id} onClick={() => setPickedAdded(o.id)}>
                  <td>{o.invRef}</td>
                  <td>{day(o.at)}</td>
                  <td className="num">{plain(o.balanceCents)}</td>
                  <td className="num strong">{computed ? plain(computed[i] ?? 0) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {error && <ErrorBanner error={error} />}
        {done && (
          <p className="banner banner--ok" role="status">
            {done}
          </p>
        )}
        <div className="entry__buttons">
          <button type="button" className="btn" disabled={added.length === 0 || busy} onClick={compute}>
            Compute
          </button>
          <button type="button" className="btn" disabled={added.length === 0 || busy} onClick={cancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn"
            disabled={pickedAdded === null || busy}
            onClick={() => {
              setAdded((a) => a.filter((o) => o.id !== pickedAdded));
              setPickedAdded(null);
              setComputed(null);
            }}
          >
            Remove
          </button>
          <button type="button" className="btn btn--primary" disabled={!computed || busy} onClick={trySave}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button type="button" className="btn" onClick={() => (dirty ? setAsk("exit") : onExit())}>
            Exit
          </button>
        </div>
      </div>

      {ask === "save" && (
        <Modal title={`${who} - Payment Entry`} onClose={() => setAsk(null)}>
          <p>Are you sure all detail are correct and final?</p>
          <p className="muted">
            {chosen?.name} · {mode}
            {mode === "Check" && ` · ${bank} #${checkNo.trim()} dated ${new Date(`${checkDate}T12:00:00`).toLocaleDateString("en-PH")}`}
            {orNo.trim() && ` · OR ${orNo.trim()}`} · TOTAL PAYMENT {amount(paying ?? 0)} on {added.length} {added.length === 1 ? "invoice" : "invoices"}
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--primary" onClick={() => void save()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {ask === "exit" && (
        <Modal title="Exit without saving?" onClose={() => setAsk(null)}>
          <p>The payment not saved yet will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={onExit}>
              Exit without saving
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
