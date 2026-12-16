import { useEffect, useRef, useState } from "react";
import { saleEditApi, salesApi, type EditInvoice, type EditLine, type InvType } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { qty as showQty, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "./format";
import { CHARGE_TERMS } from "./BillingScreen";

/** "2026-12-07" of a stored moment, in local time. */
function ymd(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Money without the peso sign, like the old boxes. */
const plain = (cents: number) => amount(cents).replace("₱", "");

type Ask = { kind: "update" | "deleteItem" | "deleteAll" | "header" | "exit"; text: string };

/**
 * Transaction → Edit/Delete Cust. Sales Entry, like the old screen (`edcntry1`): type the Ref. Invoice
 * Number, pick an item → type over Qty / S-Price → Update, or Delete Item; type over and Update the
 * invoice row changes Date, Customer, Inv. Type and Terms; Delete All deletes the invoice. Unlike
 * theirs, stock always follows (an item deleted or made smaller goes back to stock).
 */
export function EditSalesScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [ref, setRef] = useState("");
  const [inv, setInv] = useState<EditInvoice | null>(null);
  const [picked, setPicked] = useState<EditLine | null>(null);
  const [editingLine, setEditingLine] = useState(false);
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [editingHead, setEditingHead] = useState(false);
  const [date, setDate] = useState("");
  const [customer, setCustomer] = useState("");
  const [invType, setInvType] = useState<InvType>("CASH");
  const [terms, setTerms] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const refBox = useRef<HTMLInputElement>(null);
  const qtyBox = useRef<HTMLInputElement>(null);
  /** SALES AGENT (8.4): the names to pick from (staff and every name already on a sale). */
  const [agents, setAgents] = useState<string[]>([]);
  useEffect(() => {
    salesApi
      .people()
      .then((p) => setAgents(p.agents))
      .catch(() => setAgents([]));
  }, []);

  /** Picking a SALES AGENT saves it for the whole invoice at once (theirs too), and says so. */
  const pickAgent = (name: string) => {
    if (!inv) return;
    void run(async () => {
      show(await saleEditApi.setAgent(inv.saleId, name));
      setDone(name ? `SALES AGENT ${name} set for INV REF NO ${inv.invRef}.` : `SALES AGENT cleared for INV REF NO ${inv.invRef}.`);
    });
  };

  const dirty = editingLine || editingHead;
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const show = (next: EditInvoice | null) => {
    setInv(next);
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
    } finally {
      setBusy(false);
    }
  };

  const find = () =>
    run(async () => {
      setDone(null);
      show(null);
      show(await saleEditApi.find(ref));
    });

  const pick = (l: EditLine) => {
    if (dirty) return setError({ kind: "invalid", message: "Press Update to keep the change, or Cancel, before going to another one." });
    setError(null);
    fill(l);
  };
  const fill = (l: EditLine) => {
    setPicked(l);
    setQty(String(l.qty));
    setPrice((l.priceCents / 100).toFixed(2));
  };

  const newQty = Number(qty);
  const newPrice = toCents(price);
  const newAmount = picked && Number.isFinite(newQty) && newPrice !== null ? Math.round(newPrice * newQty) - picked.discountCents : null;

  const startHead = () => {
    if (!inv) return;
    setDate(ymd(inv.soldAt));
    setCustomer(inv.customer);
    setInvType(inv.invType === "CHARGE" ? "CHARGE" : "CASH");
    setTerms(inv.terms);
    setEditingHead(true);
  };
  /** Typing in the picked item's boxes, or in the invoice row, starts the change: no Edit first. One at a time. */
  const editLine = (set: (v: string) => void, v: string) => {
    set(v);
    setEditingLine(true);
    setDone(null);
  };
  const editHead = (set: () => void) => {
    if (!editingHead) startHead();
    set();
    setDone(null);
  };
  const headShut = !inv || editingLine || busy;

  const confirm = async () => {
    const a = ask;
    setAsk(null);
    if (!a || !inv) return;
    if (a.kind === "exit") {
      onExit();
      return;
    }
    await run(async () => {
      if (a.kind === "update" && picked && newPrice !== null) {
        show(await saleEditApi.updateLine(picked.id, newQty, newPrice));
        setDone(`${picked.name} updated.`);
      } else if (a.kind === "deleteItem" && picked) {
        show(await saleEditApi.deleteLine(picked.id));
        setDone(`${picked.name} deleted from the invoice; its Qty is back in stock.`);
      } else if (a.kind === "deleteAll") {
        const no = await saleEditApi.deleteAll(inv.saleId);
        show(null);
        setRef("");
        setDone(`INV REF NO ${no} deleted; every item is back in stock.`);
        refBox.current?.focus();
      } else if (a.kind === "header") {
        const sameDay = date === ymd(inv.soldAt);
        const soldAt = sameDay ? inv.soldAt : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now());
        show(await saleEditApi.updateHeader({ saleId: inv.saleId, soldAt, customer, invType, terms: invType === "CASH" ? "CASH" : terms }));
        setDone(`INV REF NO ${inv.invRef} updated.`);
      }
    });
  };

  const askUpdate = () => {
    if (!picked) return;
    if (!Number.isFinite(newQty) || newQty <= 0) {
      setError({ kind: "invalid", message: "Type a Qty above 0 (to take the item off, use Delete Item)." });
      qtyBox.current?.focus();
      return;
    }
    if (newPrice === null || newPrice < 0) {
      setError({ kind: "invalid", message: "Type the S-Price." });
      return;
    }
    const back = picked.qty - newQty;
    setAsk({
      kind: "update",
      text: back > 0 ? `${showQty(back)} ${picked.unit} goes back to stock.` : back < 0 ? `${showQty(-back)} more ${picked.unit} comes out of stock.` : "Stock stays the same.",
    });
  };

  const lineBoxes = !picked || editingHead || busy;

  return (
    <section className="page page--wide entry" aria-labelledby="edsales-title">
      <h1 id="edsales-title" className="entry__title">
        Edit Delete Sales Entry
      </h1>
      <div className="row">
        <label htmlFor="ed-ref" className="strong">
          Ref. Invoice Number
        </label>
        <input
          id="ed-ref"
          ref={refBox}
          className="input entry__code"
          value={ref}
          autoFocus
          maxLength={20}
          disabled={dirty}
          onChange={(e) => setRef(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void find();
            }
          }}
        />
        <button type="button" className="btn" onClick={() => void find()} disabled={busy || dirty || !ref.trim()}>
          Find
        </button>
      </div>
      {error && <ErrorBanner error={error} />}
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}

      <div className="table-wrap entry__grid--short">
        <table className="table table--dense" aria-label="Invoice items">
          <thead>
            <tr>
              <th>Stock Code</th>
              <th>Description</th>
              <th>Um</th>
              <th className="num">Qty</th>
              <th className="num">Unit Price</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {!inv && (
              <tr>
                <td colSpan={6} className="muted">
                  {busy ? "Loading…" : "Type the Ref. Invoice Number (INV REF NO) and press Enter."}
                </td>
              </tr>
            )}
            {inv?.lines.map((l) => (
              <tr key={l.id} className={picked?.id === l.id ? "is-pick" : undefined} aria-selected={picked?.id === l.id} onClick={() => pick(l)}>
                <td>{l.sku}</td>
                <td>{l.name}</td>
                <td>{l.unit}</td>
                <td className="num">{showQty(l.qty)}</td>
                <td className="num">{plain(l.priceCents)}</td>
                <td className="num">{plain(l.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="edsales__item">
        <label htmlFor="ed-code">Code</label>
        <label htmlFor="ed-desc">Description</label>
        <label htmlFor="ed-um">UM</label>
        <label htmlFor="ed-qty">Qty</label>
        <label htmlFor="ed-sprice">S-Price</label>
        <label htmlFor="ed-amount">Amount</label>
        <input id="ed-code" className="input" readOnly value={picked?.sku ?? ""} />
        <input id="ed-desc" className="input" readOnly value={picked?.name ?? ""} />
        <input id="ed-um" className="input" readOnly value={picked?.unit ?? ""} />
        <input id="ed-qty" ref={qtyBox} className="input num" inputMode="decimal" disabled={lineBoxes} value={picked ? qty : ""} onChange={(e) => editLine(setQty, e.target.value)} />
        <input id="ed-sprice" className="input num" inputMode="decimal" disabled={lineBoxes} value={picked ? price : ""} onChange={(e) => editLine(setPrice, e.target.value)} />
        <input id="ed-amount" className="input num" readOnly tabIndex={-1} value={picked ? (newAmount !== null && newAmount >= 0 ? plain(newAmount) : "—") : ""} />
      </div>
      <div className="entry__buttons">
        <button type="button" className="btn" disabled title="Soon">
          Add Item
        </button>
        <button type="button" className="btn btn--primary" disabled={!editingLine || busy} onClick={askUpdate}>
          Update
        </button>
        <button
          type="button"
          className="btn btn--danger"
          disabled={!picked || editingLine || editingHead || busy}
          onClick={() => picked && setAsk({ kind: "deleteItem", text: `${picked.name}: ${showQty(picked.qty)} ${picked.unit} goes back to stock.` })}
        >
          Delete Item
        </button>
        {editingLine && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setEditingLine(false);
              setError(null);
              if (picked) fill(picked);
            }}
          >
            Cancel
          </button>
        )}
      </div>

      <div className="row edsales__people">
        <label htmlFor="ed-agent">SALES AGENT</label>
        <select id="ed-agent" className="input" disabled={!inv || busy || dirty} value={inv?.agent ?? ""} onChange={(e) => pickAgent(e.target.value)}>
          <option value="">(none)</option>
          {[...new Set([...(inv?.agent ? [inv.agent] : []), ...agents])].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <label htmlFor="ed-encoder">Encode by</label>
        <input id="ed-encoder" className="input" readOnly value={inv?.encodedBy ?? ""} />
      </div>

      <div className="edsales__head">
        <label htmlFor="ed-date">Date</label>
        <label htmlFor="ed-invno">Inv No.</label>
        <label htmlFor="ed-customer">Customer</label>
        <label htmlFor="ed-total">Total Amount</label>
        <label htmlFor="ed-invtype">Inv. Type</label>
        <label htmlFor="ed-terms">Terms</label>
        <label htmlFor="ed-remarks">Remarks</label>
        <label htmlFor="ed-balance">Balance</label>
        <input
          id="ed-date"
          className="input"
          type="date"
          max={today()}
          disabled={headShut}
          value={editingHead ? date : inv ? ymd(inv.soldAt) : ""}
          onChange={(e) => editHead(() => setDate(e.target.value))}
        />
        <input id="ed-invno" className="input" readOnly value={inv?.invRef ?? ""} />
        <input id="ed-customer" className="input" disabled={headShut} value={editingHead ? customer : (inv?.customer ?? "")} onChange={(e) => editHead(() => setCustomer(e.target.value))} />
        <input id="ed-total" className="input num" readOnly value={inv ? plain(inv.totalCents) : ""} />
        <select
          id="ed-invtype"
          className="input"
          disabled={headShut}
          value={editingHead ? invType : (inv?.invType ?? "")}
          onChange={(e) => {
            const t = e.target.value as InvType;
            editHead(() => {
              setInvType(t);
              setTerms(t === "CASH" ? "CASH" : "");
            });
          }}
        >
          {!inv && <option value="" />}
          <option value="CASH">CASH (paid now)</option>
          <option value="CHARGE">CHARGE (pay later)</option>
        </select>
        <select id="ed-terms" className="input" disabled={headShut || (editingHead ? invType : inv.invType) === "CASH"} value={editingHead ? terms : (inv?.terms ?? "")} onChange={(e) => editHead(() => setTerms(e.target.value))}>
          <option value="">{inv ? "—" : ""}</option>
          <option value="CASH">CASH</option>
          {CHARGE_TERMS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
          {inv && inv.terms && inv.terms !== "CASH" && !CHARGE_TERMS.includes(inv.terms) && <option value={inv.terms}>{inv.terms}</option>}
        </select>
        <select id="ed-remarks" className="input" disabled title="Soon (with Payment ▸ Customer)">
          <option />
        </select>
        <input id="ed-balance" className="input num" readOnly value={inv ? "—" : ""} title="Soon (with Payment ▸ Customer)" />
      </div>
      <div className="entry__buttons">
        <button type="button" className="btn btn--primary" disabled={!editingHead || busy} onClick={() => setAsk({ kind: "header", text: "Save the new Date, Customer, Inv. Type and Terms." })}>
          Update
        </button>
        <button
          type="button"
          className="btn btn--danger"
          disabled={!inv || editingHead || editingLine || busy}
          onClick={() => inv && setAsk({ kind: "deleteAll", text: `INV REF NO ${inv.invRef} (${amount(inv.totalCents)}) is deleted and every item goes back to stock.` })}
        >
          Delete All
        </button>
        <button type="button" className="btn" disabled={!editingHead} onClick={() => setEditingHead(false)}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => (dirty ? setAsk({ kind: "exit", text: "The change not updated yet will be lost." }) : onExit())}>
          Exit
        </button>
      </div>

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
            <button className={`btn ${ask.kind === "deleteItem" || ask.kind === "deleteAll" || ask.kind === "exit" ? "btn--danger" : "btn--primary"}`} onClick={() => void confirm()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
