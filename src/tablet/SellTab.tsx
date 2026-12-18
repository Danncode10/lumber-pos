import { useEffect, useState } from "react";
import { useCallback, useRef, type ReactNode } from "react";
import type { CartLine, InvType, PaymentMethod, Product, Quote } from "../lib/api";
import type { AppError } from "../lib/errors";
import { PAYMENT_LABELS, peso, qty as showQty } from "../lib/format";
import { CHARGE_TERMS } from "../lib/terms";
import { ErrorBanner } from "../components/ErrorBanner";
import { tabletApi, type PastCustomer } from "./api";
import { ConfirmClear, ItemFacts, ListState, MoreOnScroll, SearchBox, StockBadge, useItems } from "./items";

const WALK_IN = "Cash / Walk-in";
/** The same MODE OF PAYMENT choices as Customer Sales Entry on the PC. */
const MODES_OF_PAYMENT: PaymentMethod[] = ["Cash", "GCash", "MariBank", "BankTransfer", "Cheque"];

type Line = { product: Product; qty: number };

/**
 * Sell (the cashier's main page) = Customer Sales Entry on the PC, same words and order: find an item (UM, Stock on
 * Hand, Unit Price, Retail Price, Credit Price), tap it, type the Qty (its Unit beside it), Add to invoice. The
 * invoice reads Qty | Unit | Sdesc | Uprc | Tamount, then TOTAL DUE, INV TYPE, INV REF NO, TERMS, P. O. Number,
 * CUSTOMER (Past customers, newest buyer first), ADDRESS, Encode by, MODE OF PAYMENT and REF NO. The PC prices and
 * saves it (same rules, stock down at once).
 */
export function SellTab({ encoder }: { encoder: string }) {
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
  const [asking, setAsking] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);
  /** The Qty window: an item from the list (new line) or a line already on the invoice (change it). */
  const [picking, setPicking] = useState<{ product: Product; qty: number; editing: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Prices and totals always come from the PC's database.
  useEffect(() => {
    if (lines.length === 0) {
      setQuote(null);
      return;
    }
    const cart: CartLine[] = lines.map((l) => ({ productId: l.product.id, qty: l.qty }));
    let live = true;
    tabletApi
      .quote(cart)
      .then((q) => live && setQuote(q))
      .catch((e: AppError) => live && setError(e));
    return () => {
      live = false;
    };
  }, [lines]);


  const inCart = (id: number) => lines.find((l) => l.product.id === id)?.qty ?? 0;
  /** Tap an item: the Qty window opens (Qty 1, or what is already on the invoice). */
  const pick = (p: Product) => {
    setDone(null);
    const on = lines.find((l) => l.product.id === p.id);
    setPicking({ product: p, qty: on?.qty ?? 1, editing: !!on });
  };
  const put = (p: Product, q: number) =>
    setLines((ls) => (ls.some((l) => l.product.id === p.id) ? ls.map((l) => (l.product.id === p.id ? { ...l, qty: q } : l)) : [...ls, { product: p, qty: q }]));
  const remove = (id: number) => setLines((ls) => ls.filter((l) => l.product.id !== id));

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
    setInvRef("");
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
        lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
        discount: { kind: "none", value: 0 },
        payment: { method: invType === "CASH" ? mop : "Charge", tenderedCents: 0, reference: invType === "CASH" && mop !== "Cash" ? refNo.trim() : "" },
        customer: isWalkIn ? WALK_IN : customer.trim(),
        withVat: true,
        invoice: { invRef: invRef.trim(), invType, terms: invType === "CASH" ? "CASH" : terms, poNumber: poNumber.trim(), address: address.trim(), encodedBy: "", soldAt: null },
      });
      setDone(`Saved INV REF NO ${sale.invRef} · ${peso(sale.totals.totalCents)}`);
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

  const priced = (id: number) => quote?.lines.find((l) => l.productId === id);
  const total = quote?.totals.totalCents ?? 0;
  const count = lines.length;

  return (
    <div className={`tsell${showInvoice ? " is-invoice" : ""}`}>
      <section className="tsell__items" aria-label="Items">
        <SearchBox value={search} onChange={setSearch} label="Search items" />
        {done && (
          <p className="tdone" role="status">
            ✓ {done}
          </p>
        )}
        <ListState items={list.items} error={list.error} onRetry={list.reload} empty="No item matches. Try fewer letters or the item code." />
        <ul className="tlist">
          {list.items?.map((p) => {
            const n = inCart(p.id);
            return (
              <li key={p.id}>
                <button type="button" className={`titem${n > 0 ? " is-picked" : ""}`} onClick={() => pick(p)} aria-label={`Add ${p.name}`}>
                  <span className="titem__main">
                    <strong className="titem__name">{p.name}</strong>
                    <span className="titem__code">
                      {p.sku}
                      {p.location ? ` · Stante ${p.location}` : ""}
                    </span>
                    <ItemFacts p={p} />
                  </span>
                  <span className="titem__side">
                    <StockBadge p={p} />
                    {n > 0 && (
                      <span className="titem__add" aria-hidden="true">
                        {showQty(n)} {p.unit} on invoice
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {list.items && <MoreOnScroll shown={list.items.length} total={list.total} busy={list.more} onMore={list.next} />}
      </section>

      <section className="tsell__invoice tpanel" aria-label="Invoice">
        <div className="tpanel__head">
          <h2>Invoice</h2>
          <button type="button" className="tbtn tbtn--ghost tsell__back" onClick={() => setShowInvoice(false)}>
            ‹ Items
          </button>
        </div>
        {count === 0 ? (
          <p className="tmuted">Tap an item, type the Qty, then Add to invoice.</p>
        ) : (
          <table className="tlines tlines--invoice">
            <thead>
              <tr>
                <th className="num">Qty</th>
                <th>Unit</th>
                <th>Sdesc</th>
                <th className="num">Uprc</th>
                <th className="num">Tamount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const q = priced(l.product.id);
                return (
                  <tr key={l.product.id} onClick={() => setPicking({ product: l.product, qty: l.qty, editing: true })} aria-label={`Change ${l.product.name}`}>
                    <td className="num tlines__qty">{showQty(l.qty)}</td>
                    <td className="tlines__unit">{l.product.unit}</td>
                    <td>
                      {l.product.name}
                      <small>tap to change or remove</small>
                    </td>
                    <td className="num">{q ? peso(q.priceCents) : "…"}</td>
                    <td className="num tlines__amt">{q ? peso(q.lineTotalCents) : "…"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
              <input inputMode="numeric" value={invRef} maxLength={20} onChange={(e) => setInvRef(e.target.value)} placeholder="Number on the paper invoice" />
            </label>
            <label className="tfield">
              <span>TERMS</span>
              <select value={invType === "CASH" ? "CASH" : terms} disabled={invType === "CASH"} onChange={(e) => setTerms(e.target.value)}>
                {invType === "CASH" ? (
                  <option value="CASH">CASH</option>
                ) : (
                  <>
                    <option value="">Pick the terms</option>
                    {CHARGE_TERMS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </label>
          </div>
          <label className="tfield">
            <span>P. O. Number</span>
            <input value={poNumber} maxLength={30} onChange={(e) => setPoNumber(e.target.value)} />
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
        <QtySheet
          key={picking.product.id}
          item={picking.product}
          badge={<StockBadge p={picking.product} />}
          start={picking.qty}
          editing={picking.editing}
          onAdd={(q) => (put(picking.product, q), setPicking(null))}
          onRemove={() => (remove(picking.product.id), setPicking(null))}
          onClose={() => setPicking(null)}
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
              INV REF NO {invRef.trim()} · {invType}
              {invType === "CHARGE" ? ` · ${customer.trim()} · ${terms}` : ` · ${PAYMENT_LABELS[mop]}${refNo.trim() ? ` ${refNo.trim()}` : ""}`} · TOTAL DUE {peso(total)}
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

const PAD = ["7", "8", "9", "4", "5", "6", "1", "2", "3", ".", "0", "⌫"];

/**
 * The Qty window (like the PC's item window): the item, its Stock on Hand and Retail, a **Qty** box and a separate
 * **Unit** box, a number pad, the Amount, and **Add to invoice** (or **Update** / **Remove** for a line already on it).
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
  const [fresh, setFresh] = useState(true);
  const n = Number(text);
  const ok = text !== "" && Number.isFinite(n) && n > 0;
  const press = (k: string) => {
    if (k === "⌫") return (setText((t) => t.slice(0, -1)), setFresh(false));
    if (k === "." && text.includes(".") && !fresh) return;
    setText((t) => (fresh ? (k === "." ? "0." : k) : t === "0" && k !== "." ? k : t + k));
    setFresh(false);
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
              {product.sku} · Retail {peso(product.priceCents)} per {product.unit}
            </span>
          </div>
          {badge}
        </div>
        <div className="tqtysheet__boxes">
          <label className="tfield">
            <span>Qty</span>
            <input
              inputMode="none"
              autoFocus
              value={text}
              aria-label="Qty"
              onFocus={(e) => e.target.select()}
              onChange={(e) => (setText(e.target.value.replace(/[^0-9.]/g, "")), setFresh(false))}
            />
          </label>
          <label className="tfield">
            <span>Unit</span>
            <input value={product.unit} readOnly tabIndex={-1} aria-label="Unit" />
          </label>
        </div>
        <div className="tpad" aria-label="Number pad">
          {PAD.map((k) => (
            <button key={k} type="button" className="tbtn" onClick={() => press(k)} aria-label={k === "⌫" ? "Delete one" : k}>
              {k}
            </button>
          ))}
        </div>
        <p className="ttotal">
          <span>Amount</span>
          <strong>{ok ? peso(Math.round(n * product.priceCents)) : "—"}</strong>
        </p>
        {error && <ErrorBanner error={error} />}
        <div className="tactions">
          {editing ? (
            <button type="button" className="tbtn tbtn--ghost tbtn--danger" disabled={busy} onClick={onRemove}>
              Remove
            </button>
          ) : (
            <button type="button" className="tbtn tbtn--ghost" onClick={onClose}>
              Cancel
            </button>
          )}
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
              <button type="button" className="tpicker__row tpicker__row--new" onClick={() => onPick({ name: typed, address: "" })}>
                <strong>+ New customer: {typed}</strong>
                <span className="tmuted">Added to the list when you SAVE</span>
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
