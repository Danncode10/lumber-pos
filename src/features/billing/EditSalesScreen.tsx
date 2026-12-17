import { useEffect, useRef, useState } from "react";
import { customersApi, saleEditApi, salesApi, type EditInvoice, type EditLine, type InvType, type Paper } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { qty as showQty, toCents, today } from "../../lib/format";
import { AddPartyDialog } from "../parties/AddPartyDialog";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { ChosenPapers, PaperFinder, useBalance } from "../../components/PaperFinder";
import { WorkSay } from "../../components/Work";
import { amount } from "./format";
import { CHARGE_TERMS } from "../../lib/terms";

function ymd(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const plain = (cents: number) => amount(cents).replace("₱", "");

type Ask = { kind: "update" | "deleteItem" | "deleteAll" | "header" | "exit"; text: string };

/**
 * Transaction → Edit/Delete Cust. Sales Entry (the old Edit Delete Sales Entry, `edcntry1`), modern look: the saved invoices
 * on the left, found by number, customer or item (PaperFinder); the picked one on the right. Click an item → a small box with
 * its Qty and S-Price, Update and Delete Item. Date, Customer, Inv. Type and Terms have their own Update; Sales Agent saves at
 * once; Delete All deletes the invoice. Unlike theirs, stock always follows.
 */
export function EditSalesScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [p, setP] = useState<EditInvoice | null>(null);
  const balance = useBalance("sale", p?.saleId, p);
  /** Selected in the list: the right side only shows them. */
  const [chosen, setChosen] = useState<Paper[]>([]);
  const selecting = chosen.length > 0;
  /** Goes up after each change, so the list reads again. */
  const [version, setVersion] = useState(0);
  const [picked, setPicked] = useState<EditLine | null>(null);
  const [editingLine, setEditingLine] = useState(false);
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [editingHead, setEditingHead] = useState(false);
  const [date, setDate] = useState("");
  const [customer, setCustomer] = useState("");
  const [customers, setCustomers] = useState<string[]>([]);
  const [invType, setInvType] = useState<InvType>("CASH");
  const [terms, setTerms] = useState("");
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [tip, setTip] = useState<string | null>(null);
  /** What is wrong in the item's box. */
  const [lineError, setLineError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const qtyBox = useRef<HTMLInputElement>(null);

  /** Sales Agent: who was logged on when the sale was saved. It can be changed, to current staff only. */
  const [agents, setAgents] = useState<string[]>([]);
  useEffect(() => {
    salesApi
      .people()
      .then((x) => setAgents(x.staff))
      .catch(() => setAgents([]));
  }, []);

  const dirty = editingLine || editingHead;
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  useEffect(() => {
    if (!editingHead) return;
    const t = window.setTimeout(() => {
      customersApi
        .search(customer)
        .then((found) => setCustomers(found.map((c) => c.name)))
        .catch(() => setCustomers([]));
    }, 150);
    return () => window.clearTimeout(t);
  }, [customer, editingHead]);

  const show = (next: EditInvoice | null) => {
    setP(next);
    setPicked(null);
    setEditingLine(false);
    setEditingHead(false);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e as AppError);
      closeItem(); // refused: the reason is above the buttons, the line is as it was
    } finally {
      setBusy(false);
    }
  };

  /** An invoice half changed is never dropped: say what to do first. */
  const halfDone = () => {
    if (!editingHead) return false;
    setTip("Press Update to keep the change, or Cancel, before going to another one.");
    return true;
  };
  const open = async (no: string, quiet = false) => {
    if (busy || halfDone()) return true;
    setTip(null);
    setDone(null);
    setBusy(true);
    try {
      const found = await saleEditApi.find(no);
      setError(null);
      show(found);
      return true;
    } catch (e) {
      const why = e as AppError;
      if (!quiet || why.kind !== "not_found") {
        setError(why);
        show(null);
      }
      return false;
    } finally {
      setBusy(false);
    }
  };
  /** The selected ones got a new date or were deleted: read the list again, and the open one too if it is one of them. */
  const doneMany = async (refs: string[], said: string) => {
    if (p && refs.includes(p.invRef)) await open(p.invRef); // deleted: it closes
    setTip(null);
    setError(null);
    setDone(said);
    setVersion((v) => v + 1);
  };

  /** Typing in the picked item's boxes, or in the invoice row, starts the change: no Edit first. One at a time. */
  const editLine = (set: (v: string) => void, v: string) => {
    set(v);
    setEditingLine(true);
    setLineError(null);
    setDone(null);
  };
  const editHead = (set: () => void) => {
    if (!p) return;
    if (!editingHead) {
      setDate(ymd(p.soldAt));
      setCustomer(p.customer);
      setInvType(p.invType === "CHARGE" ? "CHARGE" : "CASH");
      setTerms(p.terms);
      setEditingHead(true);
    }
    set();
    setDone(null);
    setTip(null);
  };
  /** A CHARGE invoice needs a customer from the list; CASH takes any name (a walk-in). */
  const newCustomer = editingHead && invType === "CHARGE" && customer.trim() !== "" && customer !== p?.customer && !customers.some((c) => c.toLowerCase() === customer.trim().toLowerCase());

  /** Picking a SALES AGENT saves it for the whole invoice at once (theirs too), and says so. */
  const pickAgent = (name: string) => {
    if (!p || halfDone()) return;
    void run(async () => {
      show(await saleEditApi.setAgent(p.saleId, name));
      setDone(name ? `SALES AGENT ${name} set for INV REF NO ${p.invRef}.` : `SALES AGENT cleared for INV REF NO ${p.invRef}.`);
    });
  };

  const pick = (l: EditLine) => {
    if (busy || halfDone()) return;
    setError(null);
    setDone(null);
    setLineError(null);
    fill(l);
  };
  const closeItem = () => {
    setPicked(null);
    setEditingLine(false);
    setLineError(null);
  };
  const fill = (l: EditLine) => {
    setPicked(l);
    setQty(String(l.qty));
    setPrice((l.priceCents / 100).toFixed(2));
  };

  const newQty = Number(qty);
  const newPrice = toCents(price);
  const newAmount = picked && Number.isFinite(newQty) && newPrice !== null ? Math.round(newPrice * newQty) - picked.discountCents : null;

  const askUpdate = () => {
    if (!picked) return;
    if (!editingLine) {
      setLineError("Change the Qty or S-Price first.");
      qtyBox.current?.focus();
      return;
    }
    if (!Number.isFinite(newQty) || newQty <= 0) {
      setLineError("Type a Qty above 0 (to take the item off, use Delete Item).");
      qtyBox.current?.focus();
      return;
    }
    if (newPrice === null || newPrice < 0) return setLineError("Type the S-Price.");
    const back = picked.qty - newQty;
    setAsk({
      kind: "update",
      text: back > 0 ? `${showQty(back)} ${picked.unit} goes back to stock.` : back < 0 ? `${showQty(-back)} more ${picked.unit} comes out of stock.` : "Stock stays the same.",
    });
  };

  const confirm = async () => {
    const a = ask;
    setAsk(null);
    if (!a || !p) return;
    if (a.kind === "exit") return onExit();
    await run(async () => {
      if (a.kind === "update" && picked && newPrice !== null) {
        show(await saleEditApi.updateLine(picked.id, newQty, newPrice));
        setDone(`${picked.name} updated.`);
      } else if (a.kind === "deleteItem" && picked) {
        show(await saleEditApi.deleteLine(picked.id));
        setDone(`${picked.name} deleted from the invoice; its Qty is back in stock.`);
      } else if (a.kind === "deleteAll") {
        const no = await saleEditApi.deleteAll(p.saleId);
        show(null);
        setDone(`INV REF NO ${no} deleted; every item is back in stock.`);
        document.getElementById("paper-find")?.focus();
      } else if (a.kind === "header") {
        const sameDay = date === ymd(p.soldAt);
        const soldAt = sameDay ? p.soldAt : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now());
        show(await saleEditApi.updateHeader({ saleId: p.saleId, soldAt, customer, invType, terms: invType === "CASH" ? "CASH" : terms }));
        setDone(`INV REF NO ${p.invRef} updated.`);
      }
      setVersion((v) => v + 1);
    });
  };

  const headDate = editingHead ? date : p ? ymd(p.soldAt) : "";
  const headType = editingHead ? invType : p?.invType;
  const headTerms = headType === "CASH" ? "CASH" : editingHead ? terms : (p?.terms ?? "");

  return (
    <section className="page--desk" aria-labelledby="edsales-title">
      <h1 id="edsales-title" className="sr-only">
        Edit Delete Sales Entry
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk">
          <div className="work__pane">
            <PaperFinder kind="sale" openRef={p?.invRef ?? null} version={version} onOpen={open} mayChange={() => !busy && !halfDone()} onDone={doneMany} onChosen={setChosen} />
          </div>

          <div className="work__pane">
            {selecting ? (
              <ChosenPapers kind="sale" papers={chosen} />
            ) : !p ? (
              <p className="muted">{busy ? "Loading…" : "Click an invoice in the list to fix or delete it."}</p>
            ) : (
              <>
                <div className="work__head">
                  <h2>Inv No. {p.invRef}</h2>
                  <span className={`work__state${editingHead ? " is-changing" : ""}`}>{editingHead ? "Not updated yet" : "Saved invoice"}</span>
                </div>
                <div className="work__three">
                  <Field id="ed-date" label="Date">
                    <input id="ed-date" className="input" type="date" max={today()} disabled={busy} value={headDate} onChange={(e) => editHead(() => setDate(e.target.value || ymd(p.soldAt)))} />
                  </Field>
                  <div className="work__span2">
                    <Field id="ed-customer" label="Customer">
                      <input
                        id="ed-customer"
                        className="input"
                        list="ed-customers"
                        autoComplete="off"
                        disabled={busy}
                        value={editingHead ? customer : p.customer}
                        onChange={(e) => editHead(() => setCustomer(e.target.value))}
                      />
                    </Field>
                    <datalist id="ed-customers">
                      {customers.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>
                  <div className="field">
                    <span id="ed-invtype" className="label">
                      Inv. Type
                    </span>
                    <div className="segmented" role="radiogroup" aria-labelledby="ed-invtype">
                      {(["CASH", "CHARGE"] as const).map((t) => (
                        <label key={t} className={`segmented__item segmented__item--radio${headType === t ? " is-on" : ""}`}>
                          <input
                            type="radio"
                            name="ed-invtype"
                            disabled={busy}
                            checked={headType === t}
                            onChange={() =>
                              editHead(() => {
                                setInvType(t);
                                setTerms(t === "CASH" ? "CASH" : "");
                              })
                            }
                          />
                          {t}
                        </label>
                      ))}
                    </div>
                    <p className="field__hint">{headType === "CASH" ? "Paid now" : "The customer pays later (utang)"}</p>
                  </div>
                  <Field id="ed-terms" label="Terms">
                    <select id="ed-terms" className="input" disabled={busy || headType === "CASH"} value={headTerms} onChange={(e) => editHead(() => setTerms(e.target.value))}>
                      {headType === "CASH" ? <option value="CASH">CASH</option> : <option value="">—</option>}
                      {CHARGE_TERMS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                      {headTerms && headTerms !== "CASH" && !CHARGE_TERMS.includes(headTerms) && <option value={headTerms}>{headTerms}</option>}
                    </select>
                  </Field>
                  {newCustomer ? (
                    <button type="button" className="btn work__beside" onClick={() => setAddingCustomer(true)}>
                      + Add customer
                    </button>
                  ) : (
                    <Field id="ed-agent" label="Sales Agent" hint={p.encodedBy && `Encode by ${p.encodedBy}`}>
                      <select id="ed-agent" className="input" disabled={busy} value={p.agent} onChange={(e) => pickAgent(e.target.value)}>
                        <option value="">{p.agent ? "(none)" : "Not recorded"}</option>
                        {[...new Set([...(p.agent ? [p.agent] : []), ...agents])].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                </div>
                {editingHead && (
                  <div className="work__bar">
                    <button type="button" className="btn btn--primary" disabled={busy} onClick={() => setAsk({ kind: "header", text: "Save the new Date, Customer, Inv. Type and Terms." })}>
                      Update
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setEditingHead(false);
                        setTip(null);
                        setError(null);
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <div className="work__list work__list--dense">
                  <table className="table table--click" aria-label="Invoice items">
                    <thead>
                      <tr>
                        <th>Description</th>
                        <th className="num">Qty</th>
                        <th className="num">Unit Price</th>
                        <th className="num">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.lines.map((l) => (
                        <tr
                          key={l.id}
                          tabIndex={0}
                          title="Click to change or delete it"
                          onClick={() => pick(l)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              pick(l);
                            }
                          }}
                        >
                          <td className="work__name strong">{l.name}</td>
                          <td className="num">
                            {showQty(l.qty)} {l.unit}
                          </td>
                          <td className="num">{plain(l.priceCents)}</td>
                          <td className="num">{plain(l.amountCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted work__count">Click an item to change or delete it.</p>
              </>
            )}

            <WorkSay error={error} tip={tip ? { message: tip, at: null } : null} done={done} />
            <div className="desk__end">
              <div className="work__bar">
                {p && !editingHead && !selecting && (
                  <button
                    type="button"
                    className="btn btn--danger-quiet"
                    disabled={busy}
                    title="Delete the whole invoice"
                    onClick={() => setAsk({ kind: "deleteAll", text: `INV REF NO ${p.invRef} (${amount(p.totalCents)}) is deleted and every item goes back to stock.` })}
                  >
                    Delete All
                  </button>
                )}
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => (dirty ? setAsk({ kind: "exit", text: "The change not updated yet will be lost." }) : onExit())}>
                  Exit
                </button>
              </div>
              {p && !selecting && (
                <dl className="desk__totals">
                  <div>
                    <dt id="ed-remarks">Remarks</dt>
                    <dd>
                      <output aria-labelledby="ed-remarks">{balance === null ? "—" : balance > 0 ? "Unpaid" : "Paid"}</output>
                    </dd>
                  </div>
                  <div>
                    <dt id="ed-balance">Balance</dt>
                    <dd>
                      <output aria-labelledby="ed-balance" title="What the customer still owes on this invoice">
                        {balance === null ? "—" : plain(balance)}
                      </output>
                    </dd>
                  </div>
                  <div className="desk__total-main">
                    <dt id="ed-total">Total Amount</dt>
                    <dd>
                      <output aria-labelledby="ed-total">{amount(p.totalCents)}</output>
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </div>
        </div>
      </div>

      {picked && !ask && !busy && (
        <Modal title={picked.name} onClose={closeItem}>
          <form
            className="lineedit"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              askUpdate();
            }}
          >
            <p className="muted lineedit__all">
              {picked.sku} · {picked.unit}
            </p>
            <Field id="ed-qty" label="Qty">
              <input id="ed-qty" ref={qtyBox} className="input num" inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} value={qty} onChange={(e) => editLine(setQty, e.target.value)} />
            </Field>
            <Field id="ed-sprice" label="S-Price">
              <input id="ed-sprice" className="input num" inputMode="decimal" title="What the customer pays for one" onFocus={(e) => e.target.select()} value={price} onChange={(e) => editLine(setPrice, e.target.value)} />
            </Field>
            <div className="field">
              <span id="ed-amount" className="label">
                Amount
              </span>
              <output className="field__text num strong" aria-labelledby="ed-amount">
                {newAmount !== null && newAmount >= 0 ? plain(newAmount) : "—"}
              </output>
            </div>
            {lineError && (
              <p className="field__error lineedit__all" role="alert">
                {lineError}
              </p>
            )}
            <div className="dialog__actions lineedit__all">
              <button type="button" className="btn btn--danger-quiet dialog__remove" onClick={() => setAsk({ kind: "deleteItem", text: `${picked.name}: ${showQty(picked.qty)} ${picked.unit} goes back to stock.` })}>
                Delete Item
              </button>
              <button type="button" className="btn" onClick={closeItem}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary">
                Update
              </button>
            </div>
          </form>
        </Modal>
      )}
      {addingCustomer && (
        <AddPartyDialog
          party="customer"
          name={customer}
          onClose={() => setAddingCustomer(false)}
          onAdded={(c) => {
            setCustomers((all) => [c.name, ...all]);
            setCustomer(c.name);
            setAddingCustomer(false);
          }}
        />
      )}
      {ask && (
        <Modal title={ask.kind === "exit" ? "Exit without saving?" : ask.kind === "deleteItem" || ask.kind === "deleteAll" ? "Delete Sales Entry" : "Update Sales Entry"} onClose={() => setAsk(null)}>
          <p>
            {ask.kind === "deleteItem"
              ? "Are you sure, you want to delete this item?"
              : ask.kind === "deleteAll"
                ? "Are you sure, you want to delete all item?"
                : ask.kind === "exit"
                  ? "Exit without updating?"
                  : "Are you sure, all detail are correct and final?"}
          </p>
          <p className="muted">{ask.text}</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className={`btn ${ask.kind === "update" || ask.kind === "header" ? "btn--primary" : "btn--danger"}`} onClick={() => void confirm()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
