import { useCallback, useEffect, useState } from "react";
import { partiesApi, paymentsApi, type OpenInvoice, type Party, type PartyRow, type PayMode } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { WorkSay } from "../../components/Work";
import { amount } from "../billing/format";
import { BankSelect } from "./BankSelect";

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
 * Transaction → Payment ▸ Customer / Supplier (modern look): find the customer or supplier on the left; on the right,
 * pick one or many unpaid invoices, type TOTAL PAYMENT, Compute (oldest first), choose Cash or Check and Save.
 */
export function PaymentScreen({ party, mayAddBank = true, onExit, onDirty }: { party: Party; mayAddBank?: boolean; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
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
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState<PayMode>("Cash");
  const [bank, setBank] = useState("");
  const [checkNo, setCheckNo] = useState("");
  const [checkDate, setCheckDate] = useState(today());
  const [orNo, setOrNo] = useState("");
  const [nextId, setNextId] = useState<number | null>(null);
  const [payment, setPayment] = useState("");
  /** Amounts typed per invoice (id → text). `null` = TOTAL PAYMENT is spread oldest first. */
  const [typed, setTyped] = useState<Record<number, string> | null>(null);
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
  }, []);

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

  const toggleOpen = (id: number) => {
    if (added.some((a) => a.id === id)) return;
    setTicked((t) => {
      const n = new Set(t);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const cancel = () => {
    setAdded([]);
    setTicked(new Set());
    setPayment("");
    setTyped(null);
    setPickedAdded(null);
    setError(null);
  };

  const totalAmount = added.reduce((s, o) => s + o.balanceCents, 0);
  const paying = toCents(payment);
  // More than the invoices owe is allowed after a warning: the extra lands on the newest invoice picked.
  const spreadSplit =
    added.length > 0 && paying !== null && paying > 0
      ? spread(Math.min(paying, totalAmount), added).map((part, i, all) => (i === all.length - 1 ? part + Math.max(0, paying - totalAmount) : part))
      : null;
  const typedParts = typed ? added.map((o) => toCents(typed[o.id] ?? "") ?? 0) : null;
  const split = typedParts ? (paying !== null && paying > 0 ? typedParts : null) : spreadSplit;
  /** How much each row pays above its invoice's balance (0 = within it). */
  const overBy = split ? added.map((o, i) => Math.max(0, (split[i] ?? 0) - o.balanceCents)) : [];
  const overTotal = overBy.reduce((s, n) => s + n, 0);

  /** The user types how much of one invoice this payment pays; the other rows keep what they had. */
  const editPart = (id: number, text: string) => {
    const base = typed ?? Object.fromEntries(added.map((o, i) => [o.id, ((spreadSplit?.[i] ?? 0) / 100).toFixed(2)]));
    const next = { ...base, [id]: text };
    setTyped(next);
    const sum = added.reduce((s, o) => s + (toCents(next[o.id] ?? "") ?? 0), 0);
    setPayment((sum / 100).toFixed(2));
    setError(null);
  };
  const leftAfter = split && paying !== null ? totalAmount - paying : null;

  const add = () => {
    const more = (open ?? []).filter((o) => ticked.has(o.id) && !added.some((a) => a.id === o.id));
    if (more.length === 0) {
      setError({ kind: "invalid", message: "Tick the unpaid invoices first (or Select all), then Add." });
      return;
    }
    const next = [...added, ...more].sort((a, b) => a.at - b.at || a.id - b.id);
    const nextTotal = next.reduce((s, o) => s + o.balanceCents, 0);
    setAdded(next);
    setTyped(null);
    setTicked(new Set());
    setError(null);
    if (!payment || paying === totalAmount) setPayment((nextTotal / 100).toFixed(2));
  };

  const removeAdded = (id: number) => {
    const next = added.filter((o) => o.id !== id);
    const nextTotal = next.reduce((s, o) => s + o.balanceCents, 0);
    setAdded(next);
    setTyped(null);
    setPickedAdded(null);
    if (next.length === 0) setPayment("");
    else if (paying === totalAmount || (paying !== null && paying > nextTotal)) setPayment((nextTotal / 100).toFixed(2));
  };

  const trySave = () => {
    const invalid = (message: string) => setError({ kind: "invalid", message });
    if (added.length === 0) return invalid("Add the invoices to pay first.");
    if (paying === null || paying <= 0) return invalid("Type the TOTAL PAYMENT.");
    if (mode === "Check" && !bank) return invalid("Choose the Bank of the check.");
    if (mode === "Check" && !checkNo.trim()) return invalid("Type the Check Number.");
    if (isCustomer && !orNo.trim()) return invalid("Type the OR Number (the receipt given to the customer).");
    setError(null);
    setAsk("save");
  };

  const save = async () => {
    setAsk(null);
    if (!chosen || paying === null) return;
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
        parts: split && (typedParts || overTotal > 0) ? added.map((o, i) => ({ invoiceId: o.id, amountCents: split[i] ?? 0 })) : [],
        allowOver: overTotal > 0,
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

  const remaining = (open ?? []).filter((o) => !added.some((a) => a.id === o.id));
  const allTicked = remaining.length > 0 && remaining.every((o) => ticked.has(o.id));

  return (
    <section className="page--desk" aria-labelledby="payment-title">
      <h1 id="payment-title" className="sr-only">
        Payment Entry - {who}
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk work__body--pay">
          <div className="work__pane">
            <div className="work__find">
              <label htmlFor="pay-find" className="label">
                Find
              </label>
              <input id="pay-find" className="input" type="search" placeholder={`Find ${who.toLowerCase()} or code…`} value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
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
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          choose(r);
                        }
                      }}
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
              <h2>{chosen ? chosen.name : `${who} - Payment Entry`}</h2>
              <output className="work__state" aria-label="Payment ID">
                Payment ID {nextId ?? "—"}
              </output>
            </div>
            <p className="muted pay__note">
              {isCustomer ? "Pay one or many invoices at once — oldest first. To see everyone who owes, use Utang (Charge)." : "Pay one or many supplier deliveries at once — oldest first."}
            </p>

            <div className="work__subbar">
              <h3>{who}s Unpaid Inv</h3>
              <div className="work__bar">
                {remaining.length > 0 && (
                  <button
                    type="button"
                    className="btn"
                    disabled={allTicked}
                    onClick={() => setTicked(new Set(remaining.map((o) => o.id)))}
                  >
                    Select all
                  </button>
                )}
                {remaining.length > 0 && (
                  <button type="button" className={`btn${ticked.size > 0 ? " btn--primary" : ""}`} onClick={add}>
                    Add
                  </button>
                )}
              </div>
            </div>
            <div className="work__list work__list--dense work__list--short">
              <table className="table table--click" aria-label="Unpaid invoices">
                <thead>
                  <tr>
                    <th className="paper__tick">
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
                    const isTicked = ticked.has(o.id);
                    return (
                      <tr
                        key={o.id}
                        className={isAdded ? "is-hidden" : isTicked ? "is-chosen" : undefined}
                        onClick={() => toggleOpen(o.id)}
                      >
                        <td className="paper__tick" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Pick ${o.invRef}`}
                            disabled={isAdded}
                            checked={isAdded || isTicked}
                            onChange={() => toggleOpen(o.id)}
                          />
                        </td>
                        <td className="strong">{o.invRef}</td>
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

            <div className="work__subbar">
              <h3>Invoices to pay</h3>
              {added.length > 0 && (
                <div className="work__bar">
                  {pickedAdded !== null && (
                    <button
                      type="button"
                      className="btn btn--danger-quiet"
                      disabled={busy}
                      onClick={() => removeAdded(pickedAdded)}
                    >
                      Remove
                    </button>
                  )}
                  <button type="button" className="btn" disabled={busy} onClick={cancel}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
            <div className="work__list work__list--dense work__list--short">
              <table className="table table--click" aria-label="Invoices to pay">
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
                      <td className="strong">{o.invRef}</td>
                      <td>{day(o.at)}</td>
                      <td className="num">{plain(o.balanceCents)}</td>
                      <td className="num strong">
                        <input
                          className="input num"
                          style={(overBy[i] ?? 0) > 0 ? { borderColor: "var(--warn)" } : undefined}
                          inputMode="decimal"
                          aria-label={`Payment on ${o.invRef}`}
                          value={typed ? (typed[o.id] ?? "") : spreadSplit ? ((spreadSplit[i] ?? 0) / 100).toFixed(2) : ""}
                          onClick={(e) => e.stopPropagation()}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => editPart(o.id, e.target.value)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {overTotal > 0 && (
                <p role="status" aria-label="Over the balance" style={{ color: "var(--warn)", margin: "var(--space-2) 0 0" }}>
                  ⚠ {amount(overTotal)} above the invoice balance. You will be asked to confirm when you Save.
                </p>
              )}
            </div>

            <div className="pay__form" role="group" aria-labelledby="pay-band">
              <h3 id="pay-band" className="sr-only">
                {who} - Payment Entry
              </h3>
              <div className="pay__row">
                <Field
                  id="pay-amount"
                  label="TOTAL PAYMENT"
                  error={null}
                  hint={leftAfter ? `Still owed: ${amount(leftAfter)}` : undefined}
                >
                  <input
                    id="pay-amount"
                    className="input num"
                    inputMode="decimal"
                    value={payment}
                    onChange={(e) => {
                      setPayment(e.target.value);
                      setTyped(null);
                      setError(null);
                    }}
                  />
                </Field>
                <Field id="pay-date" label="Date of Payment">
                  <input id="pay-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
                </Field>
                <div className="field">
                  <span id="pay-mode" className="label">
                    Mode of Payment
                  </span>
                  <div className="segmented" role="radiogroup" aria-labelledby="pay-mode">
                    {(["Cash", "Check"] as const).map((m) => (
                      <label key={m} className={`segmented__item segmented__item--radio${mode === m ? " is-on" : ""}`}>
                        <input type="radio" name="pay-mode" checked={mode === m} onChange={() => setMode(m)} />
                        {m}
                      </label>
                    ))}
                  </div>
                </div>
                <Field id="pay-or" label="OR Number">
                  <input id="pay-or" className="input" maxLength={20} placeholder={isCustomer ? "Receipt no." : "Optional"} value={orNo} onChange={(e) => setOrNo(e.target.value)} />
                </Field>
              </div>
              <div className="work__three pay__check">
                <Field id="pay-bank" label="Bank">
                  <BankSelect id="pay-bank" party={party} value={bank} disabled={mode !== "Check"} offText="Check only" mayAdd={mayAddBank} onPick={pickBank} />
                </Field>
                <Field id="pay-checkno" label="Check Number">
                  <input id="pay-checkno" className="input" disabled={mode !== "Check"} placeholder={mode === "Check" ? "" : "Check only"} maxLength={30} value={mode === "Check" ? checkNo : ""} onChange={(e) => setCheckNo(e.target.value)} />
                </Field>
                <Field id="pay-checkdate" label="Check Date" hint={mode === "Check" && checkDate > date ? "PDC (post-dated)" : undefined}>
                  <input id="pay-checkdate" className="input" type="date" disabled={mode !== "Check"} value={checkDate} onChange={(e) => setCheckDate(e.target.value || today())} />
                </Field>
              </div>
            </div>

            <WorkSay error={error} done={done} />
            <div className="desk__end">
              <div className="work__bar">
                <button type="button" className={`btn${split ? " btn--primary" : ""}`} disabled={busy} onClick={trySave}>
                  {busy ? "Saving…" : "Save"}
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => (dirty ? setAsk("exit") : onExit())}>
                  Exit
                </button>
              </div>
              <dl className="desk__totals">
                <div className="desk__total-main">
                  <dt id="pay-total-label">TOTAL AMOUNT</dt>
                  <dd>
                    <output aria-label="TOTAL AMOUNT" aria-labelledby="pay-total-label">
                      {plain(totalAmount)}
                    </output>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>

      {ask === "save" && (
        <Modal title={`${who} - Payment Entry`} onClose={() => setAsk(null)}>
          <p>Are you sure all detail are correct and final?</p>
          {overTotal > 0 && (
            <p role="alert" style={{ color: "var(--warn)" }}>
              ⚠ {amount(overTotal)} is MORE than the invoice balance:{" "}
              {added
                .map((o, i) => ((overBy[i] ?? 0) > 0 ? `INV REF NO ${o.invRef} owes ${amount(o.balanceCents)} but gets ${amount(split?.[i] ?? 0)}` : null))
                .filter(Boolean)
                .join("; ")}
              . The {who.toLowerCase()} will be in credit. This is saved in the Activity Log.
            </p>
          )}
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
