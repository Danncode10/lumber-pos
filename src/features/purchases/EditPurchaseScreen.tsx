import { useEffect, useRef, useState } from "react";
import { partiesApi, purchaseEditApi, type InvType, type PartyRow, type Purchase, type PurchaseItem } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { qty as showQty, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { AddPartyDialog } from "../parties/AddPartyDialog";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";

function ymd(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const plain = (cents: number) => amount(cents).replace("₱", "");

type Ask = { kind: "update" | "deleteItem" | "deleteAll" | "header" | "exit"; text: string };

/**
 * Transaction → Edit/Delete Purchase, like the old Edit Delete Purchase Entry (`edcntry3`): Ref. Invoice Number →
 * the delivery's items; type over Qty / U-Price / Freight → Update, or Delete Item; the delivery row (Date, Inv No.,
 * Supplier, Total Amount, Inv. Type, Terms) has its own Update; Delete All deletes the delivery. Stock follows.
 */
export function EditPurchaseScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [ref, setRef] = useState("");
  const [p, setP] = useState<Purchase | null>(null);
  const [picked, setPicked] = useState<PurchaseItem | null>(null);
  const [editingLine, setEditingLine] = useState(false);
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [freight, setFreight] = useState("");
  const [editingHead, setEditingHead] = useState(false);
  const [date, setDate] = useState("");
  const [supplier, setSupplier] = useState("");
  const [suppliers, setSuppliers] = useState<PartyRow[]>([]);
  const [invType, setInvType] = useState<InvType>("CHARGE");
  const [days, setDays] = useState("");
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const refBox = useRef<HTMLInputElement>(null);
  const qtyBox = useRef<HTMLInputElement>(null);

  const dirty = editingLine || editingHead;
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  useEffect(() => {
    if (!editingHead) return;
    const t = window.setTimeout(() => {
      partiesApi
        .list("supplier", supplier, 0, 30)
        .then((page) => setSuppliers(page.items))
        .catch(() => setSuppliers([]));
    }, 150);
    return () => window.clearTimeout(t);
  }, [supplier, editingHead]);

  const show = (next: Purchase | null) => {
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
    } finally {
      setBusy(false);
    }
  };

  const find = () =>
    run(async () => {
      setDone(null);
      show(null);
      show(await purchaseEditApi.find(ref));
    });

  /** Typing in the picked item's boxes, or in the delivery row, starts the change: no Edit first. One at a time. */
  const editLine = (set: (v: string) => void, v: string) => {
    set(v);
    setEditingLine(true);
    setDone(null);
  };
  const editHead = (set: () => void) => {
    if (!p) return;
    if (!editingHead) {
      setDate(ymd(p.purchasedAt));
      setSupplier(p.supplier);
      setInvType(p.invType === "CASH" ? "CASH" : "CHARGE");
      setDays(String(p.termsDays || 30));
      setEditingHead(true);
    }
    set();
    setDone(null);
  };
  const lineShut = !picked || editingHead || busy;
  const headShut = !p || editingLine || busy;
  const newSupplier = editingHead && supplier.trim() !== "" && supplier !== p?.supplier && !suppliers.some((s) => s.name.toLowerCase() === supplier.trim().toLowerCase());

  const pick = (l: PurchaseItem) => {
    if (dirty) return setError({ kind: "invalid", message: "Press Update to keep the change, or Cancel, before going to another one." });
    setError(null);
    fill(l);
  };
  const fill = (l: PurchaseItem) => {
    setPicked(l);
    setQty(String(l.qty));
    setPrice((l.unitCostCents / 100).toFixed(2));
    setFreight((l.freightCents / 100).toFixed(2));
  };

  const newQty = Number(qty);
  const newPrice = toCents(price);
  const newFreight = freight.trim() === "" ? 0 : toCents(freight);
  const newAmount = picked && Number.isFinite(newQty) && newPrice !== null ? Math.round(newPrice * newQty) : null;

  const askUpdate = () => {
    if (!picked) return;
    if (!Number.isFinite(newQty) || newQty <= 0) {
      setError({ kind: "invalid", message: "Type a Qty above 0 (to take the item off, use Delete Item)." });
      qtyBox.current?.focus();
      return;
    }
    if (newPrice === null || newPrice < 0) return setError({ kind: "invalid", message: "Type the U-Price." });
    if (newFreight === null || newFreight < 0) return setError({ kind: "invalid", message: "Freight must be an amount (0 for none)." });
    const more = newQty - picked.qty;
    setAsk({
      kind: "update",
      text: more > 0 ? `${showQty(more)} more ${picked.unit} goes into stock.` : more < 0 ? `${showQty(-more)} ${picked.unit} comes back out of stock.` : "Stock stays the same.",
    });
  };

  const confirm = async () => {
    const a = ask;
    setAsk(null);
    if (!a || !p) return;
    if (a.kind === "exit") return onExit();
    await run(async () => {
      if (a.kind === "update" && picked && newPrice !== null && newFreight !== null) {
        show(await purchaseEditApi.updateLine(picked.id, newQty, newPrice, newFreight));
        setDone(`${picked.name} updated.`);
      } else if (a.kind === "deleteItem" && picked) {
        show(await purchaseEditApi.deleteLine(picked.id));
        setDone(`${picked.name} deleted from the delivery; its Qty came back out of stock.`);
      } else if (a.kind === "deleteAll") {
        const no = await purchaseEditApi.deleteAll(p.id);
        show(null);
        setRef("");
        setDone(`Delivery INV REF NO ${no} deleted; its items came back out of stock.`);
        refBox.current?.focus();
      } else if (a.kind === "header") {
        const sameDay = date === ymd(p.purchasedAt);
        const purchasedAt = sameDay ? p.purchasedAt : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now());
        show(await purchaseEditApi.updateHeader({ purchaseId: p.id, purchasedAt, supplier, invType, termsDays: invType === "CASH" ? 0 : Number(days) || 0 }));
        setDone(`Delivery INV REF NO ${p.invRef} updated.`);
      }
    });
  };

  return (
    <section className="page page--wide entry" aria-labelledby="edpur-title">
      <h1 id="edpur-title" className="entry__title">
        Edit Delete Purchase Entry
      </h1>
      <div className="row">
        <label htmlFor="ep-ref" className="strong">
          Ref. Invoice Number
        </label>
        <input
          id="ep-ref"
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
        <table className="table table--dense" aria-label="Delivery items">
          <thead>
            <tr>
              <th>Stock Code</th>
              <th>Description</th>
              <th>Um</th>
              <th className="num">Qty</th>
              <th className="num">Unit Price</th>
              <th className="num">Freight</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {!p && (
              <tr>
                <td colSpan={7} className="muted">
                  {busy ? "Loading…" : "Type the supplier's INV REF NO in Ref. Invoice Number and press Enter."}
                </td>
              </tr>
            )}
            {p?.items.map((l) => (
              <tr key={l.id} className={picked?.id === l.id ? "is-pick" : undefined} aria-selected={picked?.id === l.id} onClick={() => pick(l)}>
                <td>{l.sku}</td>
                <td>{l.name}</td>
                <td>{l.unit}</td>
                <td className="num">{showQty(l.qty)}</td>
                <td className="num">{plain(l.unitCostCents)}</td>
                <td className="num">{l.freightCents ? plain(l.freightCents) : ""}</td>
                <td className="num">{plain(l.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="edsales__item edpur__item">
        <label htmlFor="ep-code">Code</label>
        <label htmlFor="ep-desc">Description</label>
        <label htmlFor="ep-um">UM</label>
        <label htmlFor="ep-qty">Qty</label>
        <label htmlFor="ep-uprice">U-Price</label>
        <label htmlFor="ep-freight">Freight</label>
        <label htmlFor="ep-amount">Amount</label>
        <input id="ep-code" className="input" readOnly value={picked?.sku ?? ""} />
        <input id="ep-desc" className="input" readOnly value={picked?.name ?? ""} />
        <input id="ep-um" className="input" readOnly value={picked?.unit ?? ""} />
        <input id="ep-qty" ref={qtyBox} className="input num" inputMode="decimal" disabled={lineShut} value={picked ? qty : ""} onChange={(e) => editLine(setQty, e.target.value)} />
        <input id="ep-uprice" className="input num" inputMode="decimal" disabled={lineShut} value={picked ? price : ""} onChange={(e) => editLine(setPrice, e.target.value)} />
        <input id="ep-freight" className="input num" inputMode="decimal" disabled={lineShut} value={picked ? freight : ""} onChange={(e) => editLine(setFreight, e.target.value)} />
        <input id="ep-amount" className="input num" readOnly tabIndex={-1} value={picked ? (newAmount !== null && newAmount >= 0 ? plain(newAmount) : "—") : ""} />
      </div>
      <div className="entry__buttons">
        <button type="button" className="btn btn--primary" disabled={!editingLine || busy} onClick={askUpdate}>
          Update
        </button>
        <button
          type="button"
          className="btn btn--danger"
          disabled={!picked || editingLine || editingHead || busy}
          onClick={() => picked && setAsk({ kind: "deleteItem", text: `${picked.name}: ${showQty(picked.qty)} ${picked.unit} comes back out of stock.` })}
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

      <div className="edsales__head">
        <label htmlFor="ep-date">Date</label>
        <label htmlFor="ep-invno">Inv No.</label>
        <label htmlFor="ep-supplier">Supplier</label>
        <label htmlFor="ep-total">Total Amount</label>
        <label htmlFor="ep-invtype">Inv. Type</label>
        <label htmlFor="ep-terms">Terms, Day(s)</label>
        <label htmlFor="ep-remarks">Remarks</label>
        <label htmlFor="ep-balance">Balance</label>
        <input id="ep-date" className="input" type="date" max={today()} disabled={headShut} value={editingHead ? date : p ? ymd(p.purchasedAt) : ""} onChange={(e) => editHead(() => setDate(e.target.value))} />
        <input id="ep-invno" className="input" readOnly value={p?.invRef ?? ""} />
        <input id="ep-supplier" className="input" list="ep-suppliers" autoComplete="off" disabled={headShut} value={editingHead ? supplier : (p?.supplier ?? "")} onChange={(e) => editHead(() => setSupplier(e.target.value))} />
        <datalist id="ep-suppliers">
          {suppliers.map((s) => (
            <option key={s.id} value={s.name} />
          ))}
        </datalist>
        <input id="ep-total" className="input num" readOnly value={p ? plain(p.totalCents) : ""} />
        <select id="ep-invtype" className="input" disabled={headShut} value={editingHead ? invType : (p?.invType ?? "")} onChange={(e) => editHead(() => setInvType(e.target.value as InvType))}>
          {!p && <option value="" />}
          <option value="CASH">CASH (paid now)</option>
          <option value="CHARGE">CHARGE (pay later)</option>
        </select>
        <input
          id="ep-terms"
          className="input num"
          inputMode="numeric"
          disabled={headShut || (editingHead ? invType : p.invType) === "CASH"}
          value={editingHead ? (invType === "CASH" ? "0" : days) : p ? String(p.termsDays) : ""}
          onChange={(e) => editHead(() => setDays(e.target.value))}
        />
        <select id="ep-remarks" className="input" disabled title="Soon (with Payment ▸ Supplier)">
          <option />
        </select>
        <input id="ep-balance" className="input num" readOnly value={p ? "—" : ""} title="Soon (with Payment ▸ Supplier)" />
      </div>
      <div className="entry__buttons">
        {newSupplier && (
          <button type="button" className="btn" onClick={() => setAddingSupplier(true)}>
            + Add supplier
          </button>
        )}
        <button type="button" className="btn btn--primary" disabled={!editingHead || busy} onClick={() => setAsk({ kind: "header", text: "Save the new Date, Supplier, Inv. Type and Terms (the Due date follows)." })}>
          Update
        </button>
        <button
          type="button"
          className="btn btn--danger"
          disabled={!p || editingHead || editingLine || busy}
          onClick={() => p && setAsk({ kind: "deleteAll", text: `Delivery INV REF NO ${p.invRef} (${amount(p.totalCents)}) is deleted and its items come back out of stock.` })}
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

      {addingSupplier && (
        <AddPartyDialog
          party="supplier"
          name={supplier}
          onClose={() => setAddingSupplier(false)}
          onAdded={(s) => {
            setSuppliers((all) => [s, ...all]);
            setSupplier(s.name);
            setAddingSupplier(false);
          }}
        />
      )}
      {ask && (
        <Modal title={ask.kind === "exit" ? "Exit without saving?" : ask.kind === "deleteItem" || ask.kind === "deleteAll" ? "Delete Purchase Entry" : "Update Purchase Entry"} onClose={() => setAsk(null)}>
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
