import { useEffect, useState } from "react";
import { useCallback, useRef, type ReactNode } from "react";
import { invRefApi, salesApi, type RefHelp, type Discount, type InvType, type Level, type LineAdjust, type PaymentMethod, type PriceLevel, type Product, type Quote } from "../lib/api";
import type { AppError } from "../lib/errors";
import { lastInvRef } from "../lib/lastInvRef";
import { PAYMENT_LABELS, peso, qty as showQty, today } from "../lib/format";
import { daysTerms } from "../lib/terms";
import { ErrorBanner } from "../components/ErrorBanner";
import { Icon } from "../components/Icon";
import { TermsBox } from "../components/TermsBox";
import { QtyBox, type QtyOverride } from "../features/billing/QtyBox";
import { InvoiceDiscountBox, type InvoiceDiscount } from "../features/billing/InvoiceDiscountBox";
import { tabletApi, type PastCustomer } from "./api";
import { ConfirmClear, ItemFacts, ListState, MoreOnScroll, SearchBox, StockBadge, useItems } from "./items";

const WALK_IN = "Cash / Walk-in";
/** The same MODE OF PAYMENT choices as Customer Sales Entry on the PC. */
const MODES_OF_PAYMENT: PaymentMethod[] = ["Cash", "GCash", "MariBank", "BankTransfer", "Cheque"];

/** A line of the invoice, as on the PC: the price choice (Retail, Terms 30 / 60 Days) and its override / discount. */
type Line = { product: Product; qty: number; level: PriceLevel; adjust?: LineAdjust };
const toCart = (l: Line) => ({ productId: l.product.id, qty: l.qty, level: l.level, ...(l.adjust ? { adjust: l.adjust } : {}) });
const NO_DISC: Discount = { kind: "none", value: 0 };
const withAdjust = (l: Line, a: LineAdjust | undefined): Line => {
  const empty = !a || (a.overrideCents == null && (!a.discount || a.discount.kind === "none"));
  return { product: l.product, qty: l.qty, level: l.level, ...(empty ? {} : { adjust: a }) };
};

/**
 * Sell (the cashier's main page) = Customer Sales Entry on the PC, same words and order: find an item (UM, Stock on
 * Hand, Unit Price, Retail Price, Credit Price), tap it, type the Qty (its Unit beside it), Add to invoice. The
 * invoice reads Qty | Unit | Sdesc | Uprc | Tamount, then TOTAL DUE, INV TYPE, INV REF NO, TERMS, P. O. Number,
 * CUSTOMER (Past customers, newest buyer first), ADDRESS, Encode by, MODE OF PAYMENT and REF NO. The PC prices and
 * saves it (same rules, stock down at once).
 */
export function SellTab({ encoder, level }: { encoder: string; level: Level }) {
  const [search, setSearch] = useState("");
  const list = useItems(search);
  const [lines, setLines] = useState<Line[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [invType, setInvType] = useState<InvType>("CASH");
  const [terms, setTerms] = useState("");
  const [customer, setCustomer] = useState(WALK_IN);
  const [address, setAddress] = useState("");
  const [poNumber, setPoNumber] = useState("");
  const [mop, setMop] = useState<PaymentMethod>("Cash");
  const [refNo, setRefNo] = useState("");
  const [choosingCustomer, setChoosingCustomer] = useState(false);
  const [invRef, setInvRef] = useState("");
  /** The typed INV REF NO is already used: the free marked versions (`19103/`, `19103dr//`); SAVE uses the first. */
  const [refHelp, setRefHelp] = useState<RefHelp | null>(null);
  /** Put the next INV REF NO in the box (after the one saved last on this tablet, same mark), if nothing is typed yet. */
  const fillNextRef = useCallback(() => {
    if (!lastInvRef.get()) return;
    invRefApi
      .next(lastInvRef.get())
      .then((n) => setInvRef((cur) => (cur === "" ? n : cur)))
      .catch(() => {});
  }, []);
  useEffect(fillNextRef, [fillNextRef]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      invRefApi
        .help(invRef)
        .then((h) => live && setRefHelp(h.taken ? h : null))
        .catch(() => live && setRefHelp(null));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [invRef]);
  /** What SAVE writes: the typed INV REF NO, or its first free marked version when the typed one is used. */
  const saveRef = refHelp?.free[0] ?? invRef.trim();
  const [asking, setAsking] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);
  /** The PC's Qty box: an item from the list (a new line) or a line of the invoice (`edit` = its place). */
  const [picking, setPicking] = useState<{ product: Product; edit?: number } | null>(null);
  /** Discount on the whole invoice (the PC's Discount under TOTAL DUE). */
  const [invDisc, setInvDisc] = useState<InvoiceDiscount | undefined>(undefined);
  const [invDiscOpen, setInvDiscOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // A "yes, below cost" for the invoice discount was for the lines it was given on: ask again after a change.
  useEffect(() => setInvDisc((d) => (d?.belowCostOk ? { ...d, belowCostOk: false } : d)), [lines]);

  // Prices and totals always come from the PC's database (the same rule SAVE uses).
  useEffect(() => {
    if (lines.length === 0) {
      setQuote(null);
      return;
    }
    let live = true;
    salesApi
      .quote(lines.map(toCart), invDisc?.discount ?? NO_DISC, true, invDisc?.belowCostOk ?? false)
      .then((q) => live && (setQuote(q), setError(null)))
      .catch((e: AppError) => live && setError(e));
    return () => {
      live = false;
    };
  }, [lines, invDisc]);


  const inCart = (id: number) => lines.reduce((n, l) => (l.product.id === id ? n + l.qty : n), 0);
  const lastIndexOf = (id: number) => {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i]?.product.id === id) return i;
    }
    return -1;
  };
  /** Tap an item: the PC's Qty box opens (Qty 1, or edits the line already on the invoice). */
  const pick = (p: Product) => {
    setDone(null);
    const idx = lastIndexOf(p.id);
    setPicking(idx >= 0 ? { product: p, edit: idx } : { product: p });
  };
  /** Quick − / + on the item list: add 1 or adjust the qty right there without opening the window or going to Invoice. */
  const bumpItem = (p: Product, delta: number) => {
    setDone(null);
    setError(null);
    setLines((ls) => {
      let idx = -1;
      for (let i = ls.length - 1; i >= 0; i--) {
        if (ls[i]?.product.id === p.id) {
          idx = i;
          break;
        }
      }
      if (idx < 0) return delta > 0 ? [...ls, { product: p, qty: delta, level: "retail" }] : ls;
      const cur = ls[idx]!;
      const next = Math.round((cur.qty + delta) * 1000) / 1000;
      return next <= 0 ? ls.filter((_, i) => i !== idx) : ls.map((l, i) => (i === idx ? { ...l, qty: next } : l));
    });
  };
  const remove = (at: number) => setLines((ls) => ls.filter((_, i) => i !== at));

  /** The Qty box's Accept, as on the PC: the line with its price choice, override and discount. */
  const accept = (q: number, lvl: PriceLevel, ov: QtyOverride | null, more: { discount: Discount; belowCostOk: boolean; termsDays: number | null }) => {
    if (!picking) return;
    const { product, edit } = picking;
    const adjust: LineAdjust = {
      overrideCents: ov ? ov.cents : null,
      discount: more.discount,
      reason: ov ? ov.reason : "",
      belowCostOk: more.belowCostOk,
      ...(ov?.newRetail ? { newRetailPrice: true } : {}),
      ...(ov?.newRetail && ov.newCostCents !== null ? { newCostCents: ov.newCostCents } : {}),
    };
    setLines((ls) =>
      edit === undefined ? [...ls, withAdjust({ product, qty: q, level: lvl }, adjust)] : ls.map((l, i) => (i === edit ? withAdjust({ ...l, qty: q, level: lvl }, adjust) : l)),
    );
    // A terms price is paid later: the invoice turns CHARGE with those TERMS.
    if (more.termsDays !== null) {
      if (invType !== "CHARGE") {
        setInvType("CHARGE");
        setCustomer((c) => (c === WALK_IN ? "" : c));
        setMop("Cash");
        setRefNo("");
      }
      setTerms(daysTerms(more.termsDays));
    }
    setPicking(null);
    setError(null);
  };
  /** A price changed with a pencil in the Qty box: the open box and this item's lines show it. */
  const priceSaved = (id: number, field: "credit" | "priceA", cents: number) => {
    const update = (p: Product): Product => (p.id !== id ? p : { ...p, levels: { ...p.levels, [field === "credit" ? "creditCents" : "priceACents"]: cents } });
    setPicking((f) => f && { ...f, product: update(f.product) });
    setLines((ls) => ls.map((l) => ({ ...l, product: update(l.product) })));
  };

  const isWalkIn = !customer.trim() || customer.trim() === WALK_IN;
  const missing =
    lines.length === 0
      ? "Tap an item to add it."
      : !invRef.trim()
        ? "Type the INV REF NO (the number on the paper invoice)."
        : invType === "CHARGE" && isWalkIn
          ? "A CHARGE invoice needs the CUSTOMER."
          : invType === "CHARGE" && !terms
            ? "Pick the TERMS."
            : invType === "CASH" && mop !== "Cash" && !refNo.trim()
              ? mop === "Cheque"
                ? "Type the cheque number in REF NO."
                : `Type the REF NO. of the ${PAYMENT_LABELS[mop]} payment.`
              : null;
  const changeInvType = (t: InvType) => {
    setInvType(t);
    if (t === "CHARGE" && isWalkIn) setCustomer("");
    if (t === "CASH" && !customer.trim()) setCustomer(WALK_IN);
  };
  const clearAll = () => {
    setLines([]);
    setInvDisc(undefined);
    setInvRef("");
    fillNextRef();
    setCustomer(WALK_IN);
    setAddress("");
    setPoNumber("");
    setInvType("CASH");
    setTerms("");
    setMop("Cash");
    setRefNo("");
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const sale = await tabletApi.checkout({
        lines: lines.map(toCart),
        discount: invDisc?.discount ?? NO_DISC,
        discountBelowCostOk: invDisc?.belowCostOk ?? false,
        payment: { method: invType === "CASH" ? mop : "Charge", tenderedCents: 0, reference: invType === "CASH" && mop !== "Cash" ? refNo.trim() : "" },
        customer: isWalkIn ? WALK_IN : customer.trim(),
        withVat: true,
        invoice: { invRef: saveRef, invType, terms: invType === "CASH" ? "CASH" : terms, poNumber: poNumber.trim(), address: address.trim(), encodedBy: "", soldAt: null },
      });
      setDone(`Saved INV REF NO ${sale.invRef} · ${peso(sale.totals.totalCents)}`);
      lastInvRef.set(sale.invRef);
      clearAll();
      setAsking(false);
      setShowInvoice(false);
      list.reload();
    } catch (e) {
      setError(e as AppError);
      setAsking(false);
    } finally {
      setBusy(false);
    }
  };

  const total = quote?.totals.totalCents ?? 0;
  const subtotal = quote?.totals.subtotalCents ?? 0;
  const invDiscCents = quote?.totals.discountCents ?? 0;
  const costOfLines = lines.reduce((sum, l) => sum + Math.round(l.product.costCents * l.qty), 0);
  const editing = picking?.edit !== undefined ? lines[picking.edit] : undefined;
  const count = lines.length;

  return (
    <div className={`tsell${showInvoice ? " is-invoice" : ""}`}>
      <section className="tsell__items" aria-label="Items">
        <SearchBox value={search} onChange={setSearch} label="Search items" />
        {done && (
          <p className="tdone" role="status">
            <Icon name="check" size={18} /> {done}
          </p>
        )}
        <ListState items={list.items} error={list.error} onRetry={list.reload} empty="No item matches. Try fewer letters or the item code." />
        <ul className="tlist">
          {list.items?.map((p) => {
            const n = inCart(p.id);
            return (
              <li key={p.id}>
                <div className={`titem titem--row${n > 0 ? " is-picked" : ""}`}>
                  <button type="button" className="titem__hit" onClick={() => pick(p)} aria-label={`Add ${p.name}`}>
                    <span className="titem__main">
                      <strong className="titem__name">{p.name}</strong>
                      <span className="titem__code">
                        {p.sku}
                        {p.location ? ` · Stante ${p.location}` : ""}
                      </span>
                      <ItemFacts p={p} />
                    </span>
                    <StockBadge p={p} />
                  </button>
                  <div className="titem__ctrl">
                    {n > 0 ? (
                      <div className="tstep" role="group" aria-label={`Qty of ${p.name} on invoice`}>
                        <button type="button" className="tstep__btn" aria-label={`One less ${p.name}`} onClick={() => bumpItem(p, -1)}>
                          −
                        </button>
                        <button type="button" className="tstep__qty" aria-label={`Edit qty of ${p.name}`} onClick={() => pick(p)}>
                          {showQty(n)} <small>{p.unit}</small>
                        </button>
                        <button type="button" className="tstep__btn" aria-label={`One more ${p.name}`} onClick={() => bumpItem(p, 1)}>
                          +
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="tstep__add" aria-label="Add 1 to invoice" title="Add 1 right away" onClick={() => bumpItem(p, 1)}>
                        + 1
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {list.items && <MoreOnScroll shown={list.items.length} total={list.total} busy={list.more} onMore={list.next} />}
      </section>

      <section className="tsell__invoice tpanel" aria-label="Invoice">
        <div className="tpanel__head">
          <h2>Invoice</h2>
          <button type="button" className="tbtn tbtn--primary tsell__back" onClick={() => setShowInvoice(false)}>
            <Icon name="back" size={22} /> Back to items
          </button>
        </div>
        {count === 0 ? (
          <p className="tmuted">Tap an item, type the Qty, then Accept.</p>
        ) : (
          <table className="tlines tlines--invoice">
            <thead>
              <tr>
                <th className="num">Qty</th>
                <th>Unit</th>
                <th>Sdesc</th>
                <th className="num">Uprc</th>
                <th className="num">Tamount</th>
                <th className="num">Discount</th>
                <th aria-label="Remove" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const q = quote?.lines[i];
                const changed = l.adjust?.overrideCents != null;
                return (
                  <tr key={i} onClick={() => setPicking({ product: l.product, edit: i })} aria-label={`Change ${l.product.name}`}>
                    <td className="num tlines__qty">{showQty(l.qty)}</td>
                    <td className="tlines__unit">{l.product.unit}</td>
                    <td>
                      {l.product.name}
                      <small>
                        {l.level === "terms30" ? "Terms 30 Days · " : l.level === "terms60" ? "Terms 60 Days · " : ""}
                        {changed ? `Override${l.adjust?.reason ? `: ${l.adjust.reason}` : ""} · ` : ""}tap to change
                      </small>
                    </td>
                    <td className={`num${changed ? " tlines__changed" : ""}`}>{q ? peso(q.priceCents) : "…"}</td>
                    <td className="num tlines__amt">{q ? peso(q.lineTotalCents) : "…"}</td>
                    <td className="num">{q && q.discountCents > 0 ? peso(q.discountCents) : ""}</td>
                    <td>
                      <button
                        type="button"
                        className="tbtn tbtn--ghost tbtn--small"
                        aria-label={`Remove ${l.product.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          remove(i);
                        }}
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {count > 0 && (
          <div className="tsubtotal">
            <div className="tsubtotal__nums">
              <span>Subtotal {peso(subtotal)}</span>
              {invDiscCents > 0 && <strong className="tsubtotal__disc">Invoice discount −{peso(invDiscCents)}</strong>}
            </div>
            <button
              type="button"
              className={`tbtn tbtn--icon tdiscbtn${invDiscCents > 0 ? " is-on" : ""}`}
              onClick={() => setInvDiscOpen(true)}
            >
              <Icon name="tag" size={16} />
              {invDiscCents > 0 ? "Change invoice discount" : "Discount on the whole invoice"}
            </button>
          </div>
        )}
        <p className="ttotal">
          <span>TOTAL DUE</span>
          <strong aria-label="TOTAL DUE">{peso(total)}</strong>
        </p>

        <div className="tform">
          <div className="tfield">
            <span>INV TYPE</span>
            <div className="tseg" role="radiogroup" aria-label="INV TYPE">
              {(["CASH", "CHARGE"] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={invType === t} aria-label={t} className={invType === t ? "is-on" : ""} onClick={() => changeInvType(t)}>
                  {t}
                  <small>{t === "CASH" ? "paid now" : "pay later"}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="tform__two">
            <label className="tfield">
              <span>INV REF NO</span>
              <input value={invRef} maxLength={20} autoCapitalize="characters" onChange={(e) => setInvRef(e.target.value)} placeholder="Number on the paper invoice" />
              {refHelp && (
                <span className="tnote" role="status" aria-label="INV REF NO already used">
                  <span className="is-low">{invRef.trim()} is already used.</span>
                  {refHelp.free.length > 0 && ` SAVE will use ${refHelp.free[0]}. Or tap one:`}
                  {refHelp.free.slice(1).map((f) => (
                    <button key={f} type="button" className="tbtn tbtn--small tbtn--ghost" onClick={() => setInvRef(f)}>
                      {f}
                    </button>
                  ))}
                </span>
              )}
            </label>
            <div className="tfield">
              <span aria-hidden="true">TERMS</span>
              <TermsBox value={invType === "CASH" ? "CASH" : terms} cash={invType === "CASH"} date={today()} onChange={setTerms} />
            </div>
          </div>
          <label className="tfield">
            <span>P. O. Number</span>
            <input value={poNumber} maxLength={30} placeholder="Optional: leave blank if none" onChange={(e) => setPoNumber(e.target.value)} />
          </label>
          <div className="tfield">
            <span id="tab-customer-label">CUSTOMER</span>
            <button type="button" className="tpickbox" aria-labelledby="tab-customer-label" aria-describedby="tab-customer-now" onClick={() => setChoosingCustomer(true)}>
              <span id="tab-customer-now" className={isWalkIn && invType === "CHARGE" ? "tmuted" : ""}>
                {customer.trim() || "Tap to pick a past customer"}
              </span>
              <span className="tpickbox__go">Past customers ›</span>
            </button>
          </div>
          <label className="tfield">
            <span>ADDRESS</span>
            <input value={address} maxLength={120} onChange={(e) => setAddress(e.target.value)} />
          </label>
          <label className="tfield">
            <span>Encode by:</span>
            <input value={encoder} readOnly tabIndex={-1} />
          </label>
          <div className="tform__two">
            <label className="tfield">
              <span>MODE OF PAYMENT</span>
              <select
                value={invType === "CASH" ? mop : ""}
                disabled={invType === "CHARGE"}
                onChange={(e) => {
                  const m = e.target.value as PaymentMethod;
                  setMop(m);
                  if (m === "Cash") setRefNo("");
                }}
              >
                {invType === "CHARGE" ? (
                  <option value="">Paid later (CHARGE)</option>
                ) : (
                  MODES_OF_PAYMENT.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_LABELS[m]}
                    </option>
                  ))
                )}
              </select>
            </label>
            <label className="tfield">
              <span>{mop === "Cheque" ? "REF NO. (Cheque no.)" : "REF NO."}</span>
              <input
                value={refNo}
                maxLength={60}
                disabled={invType === "CHARGE" || mop === "Cash"}
                placeholder={invType === "CASH" && mop !== "Cash" ? "Required" : undefined}
                onChange={(e) => setRefNo(e.target.value)}
              />
            </label>
          </div>
        </div>
        {error && <ErrorBanner error={error} />}
        {missing && count > 0 && <p className="tmuted">{missing}</p>}
        <div className="tactions">
          <button type="button" className="tbtn tbtn--ghost" disabled={busy || (count === 0 && !invRef.trim() && isWalkIn)} onClick={() => setClearing(true)}>
            Clear
          </button>
          <button type="button" className="tbtn tbtn--primary tbtn--wide" disabled={missing !== null || busy} onClick={() => setAsking(true)}>
            SAVE
          </button>
        </div>
      </section>

      {/* Phones and narrow tablets: the invoice is one tap away at the bottom. */}
      {count > 0 && !showInvoice && (
        <button type="button" className="tcartbar" onClick={() => setShowInvoice(true)}>
          <span>
            {count} {count === 1 ? "item" : "items"}
          </span>
          <strong>{peso(total)}</strong>
          <span>Invoice ›</span>
        </button>
      )}

      {picking && (
        <QtyBox
          key={`${picking.product.id}-${picking.edit ?? "new"}`}
          product={picking.product}
          {...(editing
            ? {
                start: {
                  qty: editing.qty,
                  level: editing.level,
                  override:
                    editing.adjust?.overrideCents != null
                      ? {
                          cents: editing.adjust.overrideCents,
                          reason: editing.adjust.reason ?? "",
                          belowCostOk: editing.adjust.belowCostOk ?? false,
                          newRetail: editing.adjust.newRetailPrice ?? false,
                          newCostCents: editing.adjust.newCostCents ?? null,
                        }
                      : null,
                  ...(editing.adjust?.discount ? { discount: editing.adjust.discount } : {}),
                },
              }
            : {})}
          date={today()}
          mayEditPrices={level !== "cashier"}
          simple
          onPriceSaved={(field, cents) => priceSaved(picking.product.id, field, cents)}
          onAccept={accept}
          onCancel={() => setPicking(null)}
        />
      )}

      {invDiscOpen && (
        <InvoiceDiscountBox
          subtotalCents={subtotal}
          costCents={costOfLines}
          start={invDisc}
          onAccept={(d) => {
            setInvDisc(d);
            setInvDiscOpen(false);
          }}
          onCancel={() => setInvDiscOpen(false)}
        />
      )}

      {clearing && (
        <ConfirmClear
          what={`The invoice${count > 0 ? ` (${count} ${count === 1 ? "item" : "items"}, ${peso(total)})` : ""} and everything typed on it will be cleared. Nothing is saved.`}
          onYes={() => (clearAll(), setClearing(false))}
          onNo={() => setClearing(false)}
        />
      )}

      {choosingCustomer && (
        <CustomerPicker
          walkIn={invType === "CASH"}
          onPick={(c) => {
            setCustomer(c.name);
            if (c.address) setAddress(c.address);
            else if (c.name === WALK_IN) setAddress("");
            setChoosingCustomer(false);
          }}
          onClose={() => setChoosingCustomer(false)}
        />
      )}

      {asking && (
        <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="Billing">
          <div className="tpanel tdialog">
            <h2>Billing</h2>
            <p>Are you sure all details are correct and final?</p>
            <p className="tmuted">
              INV REF NO {saveRef}
              {saveRef !== invRef.trim() && ` (${invRef.trim()} is already used)`} · {invType}
              {invType === "CHARGE" ? ` · ${customer.trim()} · ${terms}` : ` · ${PAYMENT_LABELS[mop]}${refNo.trim() ? ` ${refNo.trim()}` : ""}`}
              {invDiscCents > 0 && ` · Subtotal ${peso(subtotal)} less Discount ${peso(invDiscCents)}`} · TOTAL DUE {peso(total)}
            </p>
            <div className="tactions">
              <button type="button" className="tbtn tbtn--ghost" disabled={busy} onClick={() => setAsking(false)}>
                No
              </button>
              <button type="button" className="tbtn tbtn--primary tbtn--wide" disabled={busy} onClick={() => void save()}>
                {busy ? "Saving…" : "Yes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The Qty window for fixing a line on a saved invoice (Invoices tab): Qty (with − / + and the tablet's own number
 * keyboard, no second pad) and Unit side by side, Amount, and Update / Remove / Cancel.
 */
export function QtySheet({
  item: product,
  badge,
  start,
  editing,
  busy = false,
  error = null,
  onAdd,
  onRemove,
  onClose,
}: {
  item: { name: string; sku: string; unit: string; priceCents: number };
  badge?: ReactNode;
  start: number;
  editing: boolean;
  busy?: boolean;
  error?: AppError | null;
  onAdd: (q: number) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(showQty(start).replace(/,/g, ""));
  const n = Number(text);
  const ok = text.trim() !== "" && Number.isFinite(n) && n > 0;
  const step = (delta: number) => {
    const cur = Number.isFinite(n) ? n : 0;
    const next = Math.max(1, Math.round((cur + delta) * 1000) / 1000);
    setText(showQty(next).replace(/,/g, ""));
  };
  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label={`Qty of ${product.name}`} onClick={onClose}>
      <form
        className="tpanel tqtysheet"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onAdd(n);
        }}
      >
        <div className="tpanel__head">
          <div>
            <h2>{product.name}</h2>
            <span className="titem__code">
              {product.sku} · {peso(product.priceCents)} per {product.unit}
            </span>
          </div>
          {badge}
        </div>
        <div className="tqtysheet__boxes">
          <div className="tfield">
            <label htmlFor="tqty-input">Qty</label>
            <div className="tqtysheet__step">
              <button type="button" className="tbtn tstep__btn" aria-label="One less" disabled={busy || (Number.isFinite(n) && n <= 1)} onClick={() => step(-1)}>
                −
              </button>
              <input
                id="tqty-input"
                inputMode="decimal"
                autoFocus
                value={text}
                aria-label="Qty"
                onFocus={(e) => e.target.select()}
                onChange={(e) => setText(e.target.value.replace(/[^0-9.]/g, ""))}
              />
              <button type="button" className="tbtn tstep__btn" aria-label="One more" disabled={busy} onClick={() => step(1)}>
                +
              </button>
            </div>
          </div>
          <label className="tfield">
            <span>Unit</span>
            <input value={product.unit} readOnly tabIndex={-1} aria-label="Unit" />
          </label>
        </div>
        <p className="ttotal">
          <span>Amount</span>
          <strong>{ok ? peso(Math.round(n * product.priceCents)) : "—"}</strong>
        </p>
        {error && <ErrorBanner error={error} />}
        <div className="tactions">
          {editing && (
            <button type="button" className="tbtn tbtn--ghost tbtn--danger" disabled={busy} onClick={onRemove}>
              Remove
            </button>
          )}
          <button type="button" className="tbtn tbtn--ghost" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="tbtn tbtn--primary tbtn--wide" disabled={!ok || busy}>
            {busy ? "Saving…" : editing ? "Update" : "Add to invoice"}
          </button>
        </div>
      </form>
    </div>
  );
}

const lastBought = (ms: number | null) =>
  ms === null ? "No invoice yet" : `Last bought ${new Date(ms).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" })}`;

/**
 * CUSTOMER: the store's past customers, who bought most recently first, 30 at a time (more as you scroll);
 * typing finds them by name. A name that isn't there yet can be used as is (it is added on SAVE, like the PC).
 */
function CustomerPicker({ walkIn, onPick, onClose }: { walkIn: boolean; onPick: (c: { name: string; address: string }) => void; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<PastCustomer[] | null>(null);
  const [end, setEnd] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const req = useRef(0);

  const load = useCallback((text: string) => {
    const n = ++req.current;
    setError(null);
    tabletApi
      .pastCustomers(text.trim())
      .then((r) => {
        if (n !== req.current) return;
        setRows(r);
        setEnd(r.length < 30);
      })
      .catch((e: AppError) => n === req.current && setError(e));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(search), search ? 250 : 0);
    return () => clearTimeout(t);
  }, [search, load]);
  const next = () => {
    if (!rows || end || more) return;
    setMore(true);
    tabletApi
      .pastCustomers(search.trim(), rows.length)
      .then((r) => {
        setRows((old) => [...(old ?? []), ...r]);
        setEnd(r.length < 30);
      })
      .catch((e: AppError) => setError(e))
      .finally(() => setMore(false));
  };
  const typed = search.trim().replace(/\s+/g, " ").toUpperCase();
  const known = !!rows?.some((c) => c.name.trim().toUpperCase() === typed);
  /** + New customer: the Add a customer form (their Address and Contact no.), or just the name. */
  const [adding, setAdding] = useState(false);

  if (adding) return <AddCustomer name={typed} onAdded={onPick} onClose={() => setAdding(false)} />;

  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="Past customers" onClick={onClose}>
      <div className="tpanel tpicker" onClick={(e) => e.stopPropagation()}>
        <div className="tpanel__head">
          <h2>Past customers</h2>
          <button type="button" className="tbtn tbtn--ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <SearchBox value={search} onChange={setSearch} label="Search customers" placeholder="Type a name to find" />
        <ul className="tpicker__list">
          {walkIn && !typed && (
            <li>
              <button type="button" className="tpicker__row" onClick={() => onPick({ name: WALK_IN, address: "" })}>
                <strong>{WALK_IN}</strong>
                <span className="tmuted">No name (CASH only)</span>
              </button>
            </li>
          )}
          {typed && !known && (
            <li>
              <button type="button" className="tpicker__row tpicker__row--new" onClick={() => setAdding(true)}>
                <strong>+ New customer: {typed}</strong>
                <span className="tmuted">Add their address and contact no., or just the name</span>
              </button>
            </li>
          )}
          {rows?.map((c) => (
            <li key={c.name}>
              <button type="button" className="tpicker__row" onClick={() => onPick(c)}>
                <strong>{c.name}</strong>
                <span className="tmuted">
                  {c.address ? `${c.address} · ` : ""}
                  {lastBought(c.lastSaleMs)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {error && <ErrorBanner error={error} onRetry={() => load(search)} />}
        {!rows && !error && <p className="tmuted tcenter">Loading customers…</p>}
        {rows?.length === 0 && !typed && <p className="tmuted tcenter">No customers yet.</p>}
        {rows && !end && (
          <button type="button" className="tbtn" disabled={more} onClick={next}>
            {more ? "Loading…" : "Show more customers"}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * + New customer → **Add a customer** (like the PC's Add a customer window): Company, Address, Contact no. Add customer
 * saves them in the list now (Activity Log: Customer added); **Just the name** keeps the old way (added on SAVE).
 */
function AddCustomer({ name: start, onAdded, onClose }: { name: string; onAdded: (c: { name: string; address: string }) => void; onClose: () => void }) {
  const [name, setName] = useState(start);
  const [address, setAddress] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const company = name.trim().replace(/\s+/g, " ").toUpperCase();
  const add = () => {
    if (!company) return;
    setBusy(true);
    setError(null);
    tabletApi
      .addCustomer(company, address.trim(), contact.trim())
      .then((c) => onAdded({ name: c.name, address: c.address }))
      .catch((e: AppError) => setError(e))
      .finally(() => setBusy(false));
  };
  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="Add a customer" onClick={busy ? undefined : onClose}>
      <form
        className="tpanel tpicker titemform"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <div className="tpanel__head">
          <h2>Add a customer</h2>
          <button type="button" className="tbtn tbtn--ghost" disabled={busy} onClick={onClose}>
            Back
          </button>
        </div>
        <div className="tform">
          <label className="tfield">
            <span>Company</span>
            <input value={name} maxLength={120} autoCapitalize="characters" onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="tfield">
            <span>Address</span>
            <input value={address} maxLength={200} placeholder="Optional" onChange={(e) => setAddress(e.target.value)} />
          </label>
          <label className="tfield">
            <span>Contact no.</span>
            <input value={contact} maxLength={60} inputMode="tel" placeholder="Optional" onChange={(e) => setContact(e.target.value)} />
          </label>
          <p className="tmuted">The Code is given by itself. Credit Limit is set on the PC (Setup → Customer).</p>
        </div>
        {error && <ErrorBanner error={error} />}
        <div className="tactions">
          <button type="button" className="tbtn tbtn--ghost" disabled={busy || !company} onClick={() => onAdded({ name: company, address: address.trim() })}>
            Just the name
          </button>
          <button type="submit" className="tbtn tbtn--primary tbtn--wide" disabled={busy || !company}>
            {busy ? "Adding…" : "Add customer"}
          </button>
        </div>
      </form>
    </div>
  );
}
