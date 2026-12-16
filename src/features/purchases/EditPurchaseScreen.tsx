import { useCallback, useEffect, useRef, useState } from "react";
import { partiesApi, purchaseEditApi, viewsApi, type InvType, type PartyRow, type Purchase, type PurchaseItem } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { qty as showQty, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { AddPartyDialog } from "../parties/AddPartyDialog";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { WorkSay, type Tip } from "../../components/Work";
import { amount } from "../billing/format";

function ymd(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const plain = (cents: number) => amount(cents).replace("₱", "");

const PAGE = 50;
const DAY_MS = 86_400_000;
/** How far back the list goes (about ten years, the most a view reads); older ones open by their number. */
const LIST_DAYS = 3_650;

type Ask = { kind: "update" | "deleteItem" | "deleteAll" | "header" | "exit"; text: string };
type Box = "ref" | "supplier";
/** One saved delivery in the list. */
type Row = { at: number; invRef: string; supplier: string; invType: string; totalCents: number };

/** The saved deliveries, newest first (the same list as Monitoring → History Supplier Purchases). */
async function listDeliveries(supplierId: number | null, offset: number): Promise<{ rows: Row[]; total: number }> {
  const toMs = new Date(`${today()}T00:00:00`).getTime() + 2 * DAY_MS;
  const page = await viewsApi.page({ kind: "historySupplier", fromMs: toMs - LIST_DAYS * DAY_MS, toMs, sort: "date", filter: supplierId === null ? null : String(supplierId) }, offset, PAGE);
  return {
    total: page.totalRows,
    rows: page.rows.map(({ cells: [at, invRef, supplier, invType, , total] }) => ({ at: Number(at), invRef: String(invRef ?? ""), supplier: String(supplier ?? ""), invType: String(invType ?? ""), totalCents: Number(total) })),
  };
}

/** What is still owed on this delivery (0 when paid). */
async function balanceOf(p: Purchase): Promise<number> {
  if (p.invType !== "CHARGE") return 0;
  const page = await viewsApi.page({ kind: "unpaidSupplier", fromMs: p.purchasedAt, toMs: p.purchasedAt + 1, sort: "date", filter: String(p.supplierId) }, 0, PAGE);
  return Number(page.rows.find((r) => r.cells[1] === p.invRef)?.cells[5] ?? 0);
}

/**
 * Transaction → Edit/Delete Purchase (the old Edit Delete Purchase Entry, `edcntry3`), modern look: the saved deliveries on
 * the left (or type the Ref. Invoice Number and Enter); the picked one on the right. Click an item → a small box with its Qty,
 * U-Price and Freight, Update and Delete Item. Date, Supplier, Inv. Type and Terms have their own Update; Delete All deletes
 * the delivery. Stock follows.
 */
export function EditPurchaseScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [ref, setRef] = useState("");
  const [by, setBy] = useState("");
  const [bySuppliers, setBySuppliers] = useState<PartyRow[]>([]);
  const [offset, setOffset] = useState(0);
  const [list, setList] = useState<{ rows: Row[]; total: number } | null>(null);
  const [listError, setListError] = useState<AppError | null>(null);
  const [p, setP] = useState<Purchase | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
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
  const [tip, setTip] = useState<Tip<Box> | null>(null);
  /** What is wrong in the item's box. */
  const [lineError, setLineError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const refBox = useRef<HTMLInputElement>(null);
  const qtyBox = useRef<HTMLInputElement>(null);

  const bySupplier = bySuppliers.find((x) => x.name.toLowerCase() === by.trim().toLowerCase())?.id ?? null;
  const load = useCallback(async () => {
    try {
      setList(await listDeliveries(bySupplier, offset));
      setListError(null);
    } catch (e) {
      setListError(e as AppError);
    }
  }, [bySupplier, offset]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      partiesApi
        .list("supplier", by, 0, 30)
        .then((page) => setBySuppliers(page.items))
        .catch(() => setBySuppliers([]));
    }, 150);
    return () => window.clearTimeout(t);
  }, [by]);

  useEffect(() => {
    setBalance(null);
    if (!p) return;
    let live = true;
    balanceOf(p)
      .then((cents) => live && setBalance(cents))
      .catch(() => {}); // it stays "—": nothing on this screen depends on it
    return () => {
      live = false;
    };
  }, [p]);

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
      closeItem(); // refused (already sold): the reason is above the buttons, the line is as it was
    } finally {
      setBusy(false);
    }
  };

  /** A delivery half changed is never dropped: say what to do first. */
  const halfDone = () => {
    if (!editingHead) return false;
    setTip({ message: "Press Update to keep the change, or Cancel, before going to another one.", at: null });
    return true;
  };
  const openRef = (no: string) => {
    if (busy || halfDone()) return;
    setTip(null);
    setDone(null);
    if (!no.trim()) {
      setTip({ message: "Type the supplier's INV REF NO, or click a delivery in the list.", at: "ref" });
      return refBox.current?.focus();
    }
    void run(async () => {
      show(null);
      show(await purchaseEditApi.find(no));
    });
  };

  /** Typing in the picked item's boxes, or in the delivery row, starts the change: no Edit first. One at a time. */
  const editLine = (set: (v: string) => void, v: string) => {
    set(v);
    setEditingLine(true);
    setLineError(null);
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
    setTip(null);
  };
  const newSupplier = editingHead && supplier.trim() !== "" && supplier !== p?.supplier && !suppliers.some((s) => s.name.toLowerCase() === supplier.trim().toLowerCase());

  const pick = (l: PurchaseItem) => {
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
    if (!editingLine) {
      setLineError("Change the Qty, U-Price or Freight first.");
      qtyBox.current?.focus();
      return;
    }
    if (!Number.isFinite(newQty) || newQty <= 0) {
      setLineError("Type a Qty above 0 (to take the item off, use Delete Item).");
      qtyBox.current?.focus();
      return;
    }
    if (newPrice === null || newPrice < 0) return setLineError("Type the U-Price.");
    if (newFreight === null || newFreight < 0) return setLineError("Freight must be an amount (0 for none).");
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
        setOffset(0);
        setDone(`Delivery INV REF NO ${no} deleted; its items came back out of stock.`);
        refBox.current?.focus();
      } else if (a.kind === "header") {
        const sameDay = date === ymd(p.purchasedAt);
        const purchasedAt = sameDay ? p.purchasedAt : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now());
        show(await purchaseEditApi.updateHeader({ purchaseId: p.id, purchasedAt, supplier, invType, termsDays: invType === "CASH" ? 0 : Number(days) || 0 }));
        setDone(`Delivery INV REF NO ${p.invRef} updated.`);
      }
      await load();
    });
  };

  const headDate = editingHead ? date : p ? ymd(p.purchasedAt) : "";
  const headType = editingHead ? invType : p?.invType;
  const headDays = headType === "CASH" ? "0" : editingHead ? days : String(p?.termsDays ?? "");
  const dueDate = (() => {
    const d = Number(headDays);
    return headDate && Number.isFinite(d) ? new Date(new Date(`${headDate}T12:00:00`).getTime() + d * DAY_MS).toLocaleDateString("en-PH") : "—";
  })();

  return (
    <section className="page--desk" aria-labelledby="edpur-title">
      <h1 id="edpur-title" className="sr-only">
        Edit Delete Purchase Entry
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk">
          <div className="work__pane">
            <div className="work__two">
              <Field id="ep-ref" label="Ref. Invoice Number" error={tip?.at === "ref" ? tip.message : null}>
                <div className="work__find">
                  <input
                    id="ep-ref"
                    ref={refBox}
                    className="input"
                    value={ref}
                    autoFocus
                    maxLength={20}
                    placeholder="On the supplier's paper"
                    aria-describedby={noteId("ep-ref")}
                    onChange={(e) => {
                      setRef(e.target.value);
                      setTip(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        openRef(ref);
                      }
                    }}
                  />
                  <button type="button" className="btn" onClick={() => openRef(ref)}>
                    Find
                  </button>
                </div>
              </Field>
              <Field id="ep-by" label="From supplier">
                <input
                  id="ep-by"
                  className="input"
                  type="search"
                  list="ep-by-list"
                  autoComplete="off"
                  placeholder="All suppliers"
                  value={by}
                  onChange={(e) => {
                    setBy(e.target.value);
                    setOffset(0);
                  }}
                />
                <datalist id="ep-by-list">
                  {bySuppliers.map((x) => (
                    <option key={x.id} value={x.name} />
                  ))}
                </datalist>
              </Field>
            </div>
            {listError && <ErrorBanner error={listError} onRetry={load} />}
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label="Saved deliveries">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Inv No.</th>
                    <th>Supplier</th>
                    <th>Inv. Type</th>
                    <th className="num">Total Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {list === null && !listError && (
                    <tr>
                      <td colSpan={5} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {list?.rows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="muted">
                        {bySupplier === null ? "No deliveries yet. Enter one in Transaction → Purchase Entry." : "No deliveries from this supplier."}
                      </td>
                    </tr>
                  )}
                  {list?.rows.map((d) => {
                    const open = () => {
                      if (editingHead && d.invRef === p?.invRef) return;
                      if (!editingHead) setRef(d.invRef);
                      openRef(d.invRef);
                    };
                    return (
                      <tr
                        key={`${d.at}-${d.invRef}`}
                        tabIndex={0}
                        className={p?.invRef === d.invRef ? "is-pick" : undefined}
                        aria-selected={p?.invRef === d.invRef}
                        onClick={open}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            open();
                          }
                        }}
                      >
                        <td>{new Date(d.at).toLocaleDateString("en-PH")}</td>
                        <td className="strong">{d.invRef}</td>
                        <td className="work__name">{d.supplier}</td>
                        <td>{d.invType}</td>
                        <td className="num">{plain(d.totalCents)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager offset={offset} limit={PAGE} total={list?.total ?? 0} onPage={setOffset} label="Delivery pages" />
          </div>

          <div className="work__pane">
            {!p ? (
              <p className="muted">{busy ? "Loading…" : "Click a delivery in the list to fix or delete it."}</p>
            ) : (
              <>
                <div className="work__head">
                  <h2>Inv No. {p.invRef}</h2>
                  <span className={`work__state${editingHead ? " is-changing" : ""}`}>{editingHead ? "Not updated yet" : "Saved delivery"}</span>
                </div>
                <div className="work__three">
                  <Field id="ep-date" label="Date">
                    <input id="ep-date" className="input" type="date" max={today()} disabled={busy} value={headDate} onChange={(e) => editHead(() => setDate(e.target.value || ymd(p.purchasedAt)))} />
                  </Field>
                  <div className="work__span2">
                    <Field id="ep-supplier" label="Supplier" error={tip?.at === "supplier" ? tip.message : null}>
                      <input
                        id="ep-supplier"
                        className="input"
                        list="ep-suppliers"
                        autoComplete="off"
                        disabled={busy}
                        aria-describedby={noteId("ep-supplier")}
                        value={editingHead ? supplier : p.supplier}
                        onChange={(e) => editHead(() => setSupplier(e.target.value))}
                      />
                    </Field>
                    <datalist id="ep-suppliers">
                      {suppliers.map((x) => (
                        <option key={x.id} value={x.name} />
                      ))}
                    </datalist>
                  </div>
                  <div className="field">
                    <span id="ep-invtype" className="label">
                      Inv. Type
                    </span>
                    <div className="segmented" role="radiogroup" aria-labelledby="ep-invtype">
                      {(["CASH", "CHARGE"] as const).map((t) => (
                        <label key={t} className={`segmented__item segmented__item--radio${headType === t ? " is-on" : ""}`}>
                          <input type="radio" name="ep-invtype" disabled={busy} checked={headType === t} onChange={() => editHead(() => setInvType(t))} />
                          {t}
                        </label>
                      ))}
                    </div>
                    <p className="field__hint">{headType === "CASH" ? "Paid now" : "Pay the supplier later (utang)"}</p>
                  </div>
                  <Field id="ep-terms" label="Terms, Day(s)">
                    <input id="ep-terms" className="input" inputMode="numeric" disabled={busy || headType === "CASH"} value={headDays} onChange={(e) => editHead(() => setDays(e.target.value))} />
                  </Field>
                  {newSupplier ? (
                    <button type="button" className="btn work__beside" onClick={() => setAddingSupplier(true)}>
                      + Add supplier
                    </button>
                  ) : (
                    <div className="field">
                      <span id="ep-due" className="label">
                        Due date
                      </span>
                      <output className="field__text" aria-labelledby="ep-due">
                        {dueDate}
                      </output>
                    </div>
                  )}
                </div>
                {editingHead && (
                  <div className="work__bar">
                    <button type="button" className="btn btn--primary" disabled={busy} onClick={() => setAsk({ kind: "header", text: "Save the new Date, Supplier, Inv. Type and Terms (the Due date follows)." })}>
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
                  <table className="table table--click" aria-label="Delivery items">
                    <thead>
                      <tr>
                        <th>Description</th>
                        <th className="num">Qty</th>
                        <th className="num">Unit Price</th>
                        <th className="num">Freight</th>
                        <th className="num">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.items.map((l) => (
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
                          <td className="num">{plain(l.unitCostCents)}</td>
                          <td className="num">{l.freightCents ? plain(l.freightCents) : ""}</td>
                          <td className="num">{plain(l.amountCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted work__count">Click an item to change or delete it.</p>
              </>
            )}

            <WorkSay error={error} tip={tip} done={done} />
            <div className="desk__end">
              <div className="work__bar">
                {p && !editingHead && (
                  <button
                    type="button"
                    className="btn btn--danger-quiet"
                    disabled={busy}
                    title="Delete the whole delivery"
                    onClick={() => setAsk({ kind: "deleteAll", text: `Delivery INV REF NO ${p.invRef} (${amount(p.totalCents)}) is deleted and its items come back out of stock.` })}
                  >
                    Delete All
                  </button>
                )}
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => (dirty ? setAsk({ kind: "exit", text: "The change not updated yet will be lost." }) : onExit())}>
                  Exit
                </button>
              </div>
              {p && (
                <dl className="desk__totals">
                  <div>
                    <dt id="ep-balance">Balance</dt>
                    <dd>
                      <output aria-labelledby="ep-balance" title="What the store still owes on this delivery">
                        {balance === null ? "—" : plain(balance)}
                      </output>
                    </dd>
                  </div>
                  <div className="desk__total-main">
                    <dt id="ep-total">Total Amount</dt>
                    <dd>
                      <output aria-labelledby="ep-total">{amount(p.totalCents)}</output>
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
            <Field id="ep-qty" label="Qty">
              <input id="ep-qty" ref={qtyBox} className="input num" inputMode="decimal" autoFocus onFocus={(e) => e.target.select()} value={qty} onChange={(e) => editLine(setQty, e.target.value)} />
            </Field>
            <Field id="ep-uprice" label="U-Price">
              <input id="ep-uprice" className="input num" inputMode="decimal" title="What the supplier charged for one" onFocus={(e) => e.target.select()} value={price} onChange={(e) => editLine(setPrice, e.target.value)} />
            </Field>
            <Field id="ep-freight" label="Freight">
              <input id="ep-freight" className="input num" inputMode="decimal" title="For one, 0 for none" onFocus={(e) => e.target.select()} value={freight} onChange={(e) => editLine(setFreight, e.target.value)} />
            </Field>
            <div className="field">
              <span id="ep-amount" className="label">
                Amount
              </span>
              <output className="field__text num strong" aria-labelledby="ep-amount">
                {newAmount !== null && newAmount >= 0 ? plain(newAmount) : "—"}
              </output>
            </div>
            {lineError && (
              <p className="field__error lineedit__all" role="alert">
                {lineError}
              </p>
            )}
            <div className="dialog__actions lineedit__all">
              <button type="button" className="btn btn--danger-quiet dialog__remove" onClick={() => setAsk({ kind: "deleteItem", text: `${picked.name}: ${showQty(picked.qty)} ${picked.unit} comes back out of stock.` })}>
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
