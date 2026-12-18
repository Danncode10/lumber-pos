import { useEffect, useState } from "react";
import type { CartLine, InvType, Product, Quote } from "../lib/api";
import type { AppError } from "../lib/errors";
import { peso, qty as showQty } from "../lib/format";
import { CHARGE_TERMS } from "../lib/terms";
import { ErrorBanner } from "../components/ErrorBanner";
import { tabletApi } from "./api";
import { ItemFacts, ListState, MoreOnScroll, SearchBox, StockBadge, useItems } from "./items";

const WALK_IN = "Cash / Walk-in";

type Line = { product: Product; qty: number };

/**
 * Sell (the cashier's main page): find an item, tap it, and it goes on the invoice with Qty 1. Every item shows its
 * UM, Stock on Hand (red when low or out, NaN when not counted), Unit Price and Retail. The PC prices and saves it
 * like Customer Sales Entry (same rules, stock down at once, Encode by = who is logged on).
 */
export function SellTab() {
  const [search, setSearch] = useState("");
  const list = useItems(search);
  const [lines, setLines] = useState<Line[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [invType, setInvType] = useState<InvType>("CASH");
  const [terms, setTerms] = useState("");
  const [customer, setCustomer] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const [invRef, setInvRef] = useState("");
  const [asking, setAsking] = useState(false);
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

  useEffect(() => {
    if (invType !== "CHARGE" || customer.trim().length < 2) return;
    const t = setTimeout(() => {
      tabletApi
        .customers(customer.trim())
        .then((cs) => setNames(cs.map((c) => c.name)))
        .catch(() => setNames([]));
    }, 250);
    return () => clearTimeout(t);
  }, [customer, invType]);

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

  const missing =
    lines.length === 0 ? "Tap an item to add it." : !invRef.trim() ? "Type the INV REF NO (the number on the paper invoice)." : invType === "CHARGE" && !customer.trim() ? "A CHARGE invoice needs the CUSTOMER." : invType === "CHARGE" && !terms ? "Pick the TERMS." : null;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const sale = await tabletApi.checkout({
        lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
        discount: { kind: "none", value: 0 },
        payment: { method: invType === "CASH" ? "Cash" : "Charge", tenderedCents: 0, reference: "" },
        customer: invType === "CASH" ? WALK_IN : customer.trim(),
        withVat: true,
        invoice: { invRef: invRef.trim(), invType, terms: invType === "CASH" ? "CASH" : terms, poNumber: "", address: "", encodedBy: "", soldAt: null },
      });
      setDone(`Saved INV REF NO ${sale.invRef} · ${peso(sale.totals.totalCents)}`);
      setLines([]);
      setInvRef("");
      setCustomer("");
      setInvType("CASH");
      setTerms("");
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
                <th>Description</th>
                <th className="num">Amount</th>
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
                      <small>{q ? `${peso(q.priceCents)} each · tap to change` : "…"}</small>
                    </td>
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
          <div className="tseg" role="radiogroup" aria-label="INV TYPE">
            {(["CASH", "CHARGE"] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={invType === t} className={invType === t ? "is-on" : ""} onClick={() => setInvType(t)}>
                {t}
              </button>
            ))}
          </div>
          <label className="tfield">
            <span>INV REF NO</span>
            <input inputMode="numeric" value={invRef} onChange={(e) => setInvRef(e.target.value)} placeholder="Number on the paper invoice" />
          </label>
          {invType === "CHARGE" && (
            <>
              <label className="tfield">
                <span>CUSTOMER</span>
                <input list="tab-customers" value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Type 2 letters to find" />
                <datalist id="tab-customers">
                  {names.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </label>
              <label className="tfield">
                <span>TERMS</span>
                <select value={terms} onChange={(e) => setTerms(e.target.value)}>
                  <option value="">Pick the terms</option>
                  {CHARGE_TERMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
        {error && <ErrorBanner error={error} />}
        {missing && count > 0 && <p className="tmuted">{missing}</p>}
        <div className="tactions">
          <button type="button" className="tbtn tbtn--ghost" disabled={count === 0 || busy} onClick={() => setLines([])}>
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
          product={picking.product}
          start={picking.qty}
          editing={picking.editing}
          onAdd={(q) => (put(picking.product, q), setPicking(null))}
          onRemove={() => (remove(picking.product.id), setPicking(null))}
          onClose={() => setPicking(null)}
        />
      )}

      {asking && (
        <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="Billing">
          <div className="tpanel tdialog">
            <h2>Billing</h2>
            <p>Are you sure all details are correct and final?</p>
            <p className="tmuted">
              INV REF NO {invRef.trim()} · {invType}
              {invType === "CHARGE" ? ` · ${customer.trim()} · ${terms}` : ""} · TOTAL DUE {peso(total)}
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
function QtySheet({ product, start, editing, onAdd, onRemove, onClose }: { product: Product; start: number; editing: boolean; onAdd: (q: number) => void; onRemove: () => void; onClose: () => void }) {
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
          <StockBadge p={product} />
        </div>
        <div className="tqtysheet__boxes">
          <label className="tfield">
            <span>Qty</span>
            <input
              inputMode="decimal"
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
        <div className="tactions">
          {editing ? (
            <button type="button" className="tbtn tbtn--ghost tbtn--danger" onClick={onRemove}>
              Remove
            </button>
          ) : (
            <button type="button" className="tbtn tbtn--ghost" onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="submit" className="tbtn tbtn--primary tbtn--wide" disabled={!ok}>
            {editing ? "Update" : "Add to invoice"}
          </button>
        </div>
      </form>
    </div>
  );
}
