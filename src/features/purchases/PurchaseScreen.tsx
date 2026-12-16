import { useCallback, useEffect, useRef, useState } from "react";
import { partiesApi, productsApi, purchasesApi, type InvType, type PartyRow, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED_HINT, qty as showQty, stockText, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { AddPartyDialog } from "../parties/AddPartyDialog";
import { AddItem, useNoItem } from "../products/AddItem";
import { PriceHistoryDialog } from "../products/PriceHistoryDialog";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";

const PAGE = 50;
const DAY_MS = 86_400_000;

/** Money without the peso sign, like the old grid. */
const plain = (cents: number) => amount(cents).replace("₱", "");
/** An amount as typed in a box. */
const money = (cents: number) => (cents / 100).toFixed(2);

/** One line of the delivery (before SAVE). */
type Line = { key: number; product: Product; qty: number; costCents: number; retailCents: number; freightCents: number };

const lineAmount = (l: Line) => Math.round(l.costCents * l.qty);
const lineFreight = (l: Line) => Math.round(l.freightCents * l.qty);

type QtyBoxProps = {
  product: Product;
  /** The Selling Price already typed for this item on another line (one Selling Price per item). */
  startRetailCents: number | undefined;
  onAccept: (l: Omit<Line, "key">) => void;
  onCancel: () => void;
};

/**
 * The Qty box (their Container2): Qty, Price (cost), Selling Price, Freight, Total; Accept / Cancel. Laid out like the
 * sales Qty box (the user's request): keep the Retail Price or type a new one, with Price history at the top right.
 */
function QtyBox({ product, startRetailCents, onAccept, onCancel }: QtyBoxProps) {
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState(money(product.costCents));
  const [newPrice, setNewPrice] = useState(startRetailCents !== undefined && startRetailCents !== product.priceCents);
  const [selling, setSelling] = useState(money(startRetailCents ?? product.priceCents));
  const [freight, setFreight] = useState("0");
  /** Price history open on top (what was typed here stays). */
  const [history, setHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sellingRef = useRef<HTMLInputElement>(null);
  const q = Number(qty);
  const cost = toCents(price);
  const retail = newPrice ? toCents(selling) : product.priceCents;
  const total = Number.isFinite(q) && cost !== null ? Math.round(cost * q) : null;
  const costDiff = cost !== null && cost > 0 && product.costCents > 0 ? cost - product.costCents : 0;
  const earns = cost !== null && cost > 0 && retail !== null && retail > 0 ? retail - cost : null;

  const accept = () => {
    const fr = freight.trim() === "" ? 0 : toCents(freight);
    if (!Number.isFinite(q) || q <= 0) return setError("Type a Qty above 0.");
    if (cost === null || cost < 0) return setError("Type the Price (what the supplier charges per unit).");
    if (retail === null || retail < 0 || (newPrice && retail === 0)) return setError("Type the new Selling Price (above 0).");
    if (fr === null || fr < 0) return setError("Freight must be an amount (0 for none).");
    onAccept({ product, qty: q, costCents: cost, retailCents: retail, freightCents: fr });
  };

  if (history) return <PriceHistoryDialog product={product} onClose={() => setHistory(false)} />;

  return (
    <Modal
      title={product.name}
      onClose={onCancel}
      headerAction={
        <button type="button" className="btn btn--ghost" onClick={() => setHistory(true)} title="Every price change, with a graph, and the prices it was sold at">
          Price history
        </button>
      }
    >
      <form
        className="qtybox"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          accept();
        }}
      >
        <p className="muted qtybox__about">
          {product.sku} · {product.unit} · Stock on Hand {stockText(product)}
        </p>
        <div className="qtybox__left">
          <div className="field">
            <label htmlFor="pq-qty">Qty</label>
            <input id="pq-qty" className="input num" inputMode="decimal" value={qty} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setQty(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pq-price">Price</label>
            <input
              id="pq-price"
              className="input num"
              inputMode="decimal"
              title="What the supplier charges per unit"
              aria-describedby={costDiff ? "pq-price-was" : undefined}
              value={price}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setPrice(e.target.value)}
            />
            {costDiff !== 0 && (
              <small id="pq-price-was" className="muted">
                Was {amount(product.costCents)}, {costDiff > 0 ? "up" : "down"} {amount(Math.abs(costDiff))}
              </small>
            )}
          </div>
          <div className="field">
            <label htmlFor="pq-selling">Selling Price</label>
            <input
              id="pq-selling"
              ref={sellingRef}
              className="input num"
              inputMode="decimal"
              title="Type another price: New price is chosen for you"
              value={newPrice ? selling : money(product.priceCents)}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                setSelling(e.target.value);
                setNewPrice(true);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="pq-freight">Freight</label>
            <input id="pq-freight" className="input num" inputMode="decimal" title="Per unit, 0 for none" value={freight} onFocus={(e) => e.target.select()} onChange={(e) => setFreight(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pq-total">Total</label>
            <input id="pq-total" className="input num" value={total !== null && total >= 0 ? amount(total) : "—"} disabled />
          </div>
        </div>
        <fieldset className="qtybox__prices">
          <legend>Select Selling Price</legend>
          <label className="qtybox__choice">
            <input type="radio" name="pq-kind" checked={!newPrice} onChange={() => setNewPrice(false)} />
            <span>Same Retail Price</span>
            <span className="num">{amount(product.priceCents)}</span>
          </label>
          <label className="qtybox__choice">
            <input
              type="radio"
              name="pq-kind"
              checked={newPrice}
              onChange={() => {
                setSelling(money(product.priceCents));
                setNewPrice(true);
                window.setTimeout(() => sellingRef.current?.focus(), 0);
              }}
            />
            <span>New price</span>
            <span className="muted">type the price</span>
          </label>
          <div className="qtybox__kind">
            {earns !== null && earns > 0 && (
              <p>
                You earn <strong>{amount(earns)}</strong> per {product.unit}
              </p>
            )}
            {earns !== null && earns <= 0 && (
              <p className="field-error" role="status">
                {earns === 0 ? "You earn nothing: it sells for what you pay." : `You lose ${amount(-earns)} per ${product.unit}: it sells below what you pay.`}
              </p>
            )}
            {newPrice && <small>Saved in Product Entry and Price history when you SAVE. Old sales keep their price.</small>}
          </div>
        </fieldset>
        {error && (
          <p className="qtybox__error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog__actions qtybox__actions">
          <button type="submit" className="btn btn--primary">
            Accept
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Transaction → Purchase Entry, like the old Product Delivery Entry: the stock list on top (Description, Code, Um,
 * Cost Price, Retail Price, Stock on Hand, Location), Search Stock Description, the delivery's details, the lines
 * on the right, TOTAL DUE / TOTAL FR, and REFRESH, REMOVE DETAIL, SAVE, CLOSE. Click an item (or Enter) → Qty box.
 */
export function PurchaseScreen({ onClose, onDirty }: { onClose: () => void; onDirty?: (dirty: boolean) => void }) {
  const noItem = useNoItem();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [adding, setAdding] = useState<Product | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [pickedLine, setPickedLine] = useState<number | null>(null);
  const [date, setDate] = useState(today());
  const [invType, setInvType] = useState<InvType>("CHARGE");
  const [invRef, setInvRef] = useState("");
  const [refTaken, setRefTaken] = useState(false);
  const [po, setPo] = useState("");
  const [days, setDays] = useState("30");
  const [supplier, setSupplier] = useState("");
  const [suppliers, setSuppliers] = useState<PartyRow[]>([]);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [ask, setAsk] = useState<"save" | "refresh" | "close" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const keyRef = useRef(1);
  const searchRef = useRef<HTMLInputElement>(null);

  const dirty = lines.length > 0 || invRef.trim() !== "" || supplier.trim() !== "";
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const load = useCallback(async () => {
    try {
      const page = await productsApi.list({ query, offset, limit: PAGE });
      setItems(page.items);
      setTotal(page.total);
      setLoadError(null);
    } catch (e) {
      setLoadError(e as AppError);
    }
  }, [query, offset]);
  useEffect(() => setOffset(0), [query]);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [load]);

  // The SUPPLIER list (Setup → Supplier), filtered by what is typed.
  useEffect(() => {
    const t = window.setTimeout(() => {
      partiesApi
        .list("supplier", supplier, 0, 30)
        .then((p) => setSuppliers(p.items))
        .catch(() => setSuppliers([]));
    }, 150);
    return () => window.clearTimeout(t);
  }, [supplier]);

  const chosen = suppliers.find((s) => s.name.toLowerCase() === supplier.trim().toLowerCase()) ?? null;
  const dueDate = (() => {
    const d = invType === "CASH" ? 0 : Number(days);
    if (!Number.isFinite(d)) return "";
    return new Date(new Date(`${date}T12:00:00`).getTime() + d * DAY_MS).toLocaleDateString("en-PH");
  })();
  const totalDue = lines.reduce((s, l) => s + lineAmount(l), 0);
  const totalFr = lines.reduce((s, l) => s + lineFreight(l), 0);

  const checkRef = () => {
    if (!invRef.trim()) return setRefTaken(false);
    purchasesApi
      .refUsed(invRef)
      .then(setRefTaken)
      .catch(() => setRefTaken(false));
  };

  const reset = () => {
    setLines([]);
    setPickedLine(null);
    setInvRef("");
    setRefTaken(false);
    setPo("");
    setSupplier("");
    setDate(today());
    setError(null);
    searchRef.current?.focus();
  };

  const trySave = () => {
    setSaved(null);
    const invalid = (message: string) => setError({ kind: "invalid", message });
    if (lines.length === 0) return invalid("Add an item first: click it in the list and Accept its Qty.");
    if (!invRef.trim()) return invalid("Type the INV REF NO (the supplier's invoice or delivery receipt number).");
    if (refTaken) return invalid(`INV REF NO ${invRef.trim()} Already Exist.`);
    if (!chosen) return invalid("Choose the SUPPLIER from the list (or press + Add supplier).");
    if (invType === "CHARGE" && !(Number(days) >= 1)) return invalid("Type the TERMS of this CHARGE delivery in Day(s).");
    setError(null);
    setAsk("save");
  };

  const save = async () => {
    setAsk(null);
    setBusy(true);
    try {
      const p = await purchasesApi.save({
        lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty, costCents: l.costCents, retailCents: l.retailCents, freightCents: l.freightCents })),
        invRef,
        invType,
        poNumber: po,
        termsDays: invType === "CASH" ? 0 : Number(days),
        supplier: chosen?.name ?? supplier,
        purchasedAt: date === today() ? null : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now()),
        encodedBy: "",
      });
      reset();
      setSaved(`Saved: INV REF NO ${p.invRef} from ${p.supplier}, TOTAL DUE ${amount(p.totalCents)}. Stock and prices are updated.`);
      await load();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="billing" aria-labelledby="purchase-title">
      <h1 id="purchase-title" className="sr-only">
        Product Delivery Entry
      </h1>
      <div className="billing__items" aria-label="Stock list">
        <table className="billgrid" aria-label="Stock list">
          <thead>
            <tr>
              <th className="billgrid__desc">Description</th>
              <th>Code</th>
              <th>Um</th>
              <th className="num billgrid__hd-red">Cost Price</th>
              <th className="num billgrid__hd-red">Retail Price</th>
              <th className="num">Stock on Hand</th>
              <th>Location</th>
            </tr>
          </thead>
          <tbody>
            {items === null && !loadError && (
              <tr>
                <td colSpan={7} className="billgrid__plain">
                  Loading…
                </td>
              </tr>
            )}
            {items?.length === 0 && (
              <tr>
                <td colSpan={7} className="billgrid__plain">
                  {noItem(query)}
                </td>
              </tr>
            )}
            {items?.map((p) => (
              <tr
                key={p.id}
                tabIndex={0}
                onClick={() => setAdding(p)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setAdding(p);
                }}
              >
                <td className="billgrid__desc">{p.name}</td>
                <td>{p.sku}</td>
                <td>{p.unit}</td>
                <td className="num">{plain(p.costCents)}</td>
                <td className="num">{plain(p.priceCents)}</td>
                <td className={`num${p.stockCounted ? "" : " is-nan"}`} title={p.stockCounted ? undefined : NOT_COUNTED_HINT}>
                  {stockText(p)}
                </td>
                <td>{p.location}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {loadError && <ErrorBanner error={loadError} onRetry={load} />}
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
      </div>

      <div className="billing__bottom purchase__bottom">
        <div className="purchase__form">
          <label htmlFor="pur-search">Search Stock Description</label>
          <div className="row">
            <input id="pur-search" ref={searchRef} className="input" value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
            <AddItem
              name={query}
              note="This delivery adds its Qty to the stock, so leave Stock on Hand empty."
              onAdded={(p) => {
                setQuery(p.name);
                setAdding(p);
              }}
            />
          </div>
          <div className="purchase__fields">
            <label htmlFor="pur-date">Date</label>
            <input id="pur-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
            <span />
            <span />
            <label htmlFor="pur-invtype">INV TYPE</label>
            <select
              id="pur-invtype"
              className="input"
              value={invType}
              onChange={(e) => {
                setInvType(e.target.value as InvType);
                if (e.target.value === "CHARGE" && !days) setDays("30");
              }}
            >
              <option value="CASH">CASH</option>
              <option value="CHARGE">CHARGE</option>
            </select>
            <label htmlFor="pur-invref" className="strong">
              INV REF NO
            </label>
            <input
              id="pur-invref"
              className="input"
              maxLength={20}
              value={invRef}
              aria-invalid={refTaken}
              onChange={(e) => {
                setInvRef(e.target.value);
                setRefTaken(false);
              }}
              onBlur={checkRef}
            />
            <label htmlFor="pur-days">TERMS</label>
            <span className="row">
              <input id="pur-days" className="input purchase__days" inputMode="numeric" disabled={invType === "CASH"} value={invType === "CASH" ? "0" : days} onChange={(e) => setDays(e.target.value)} />
              Day(s)
            </span>
            <label htmlFor="pur-po">P. O. Number</label>
            <input id="pur-po" className="input" maxLength={30} value={po} onChange={(e) => setPo(e.target.value)} />
            <span />
            <span />
            <label htmlFor="pur-due">Due date</label>
            <input id="pur-due" className="input" readOnly tabIndex={-1} value={dueDate} />
          </div>
          {refTaken && (
            <p className="field-error" role="alert">
              INV REF NO {invRef.trim()} Already Exist.
            </p>
          )}
          <label htmlFor="pur-supplier">SUPPLIER</label>
          <div className="row">
            <input id="pur-supplier" className="input" list="pur-suppliers" value={supplier} autoComplete="off" onChange={(e) => setSupplier(e.target.value)} />
            {!chosen && (
              <button type="button" className="btn" onClick={() => setAddingSupplier(true)}>
                + Add supplier
              </button>
            )}
          </div>
          <datalist id="pur-suppliers">
            {suppliers.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
          <label htmlFor="pur-address">ADDRESS</label>
          <input id="pur-address" className="input" readOnly tabIndex={-1} value={chosen?.address ?? ""} />
        </div>

        <div className="purchase__lines">
          <table className="table table--dense" aria-label="Delivery details">
            <thead>
              <tr>
                <th>Description</th>
                <th className="num">Qty</th>
                <th className="num">Price</th>
                <th className="num">Amount</th>
                <th className="num">Selling Price</th>
                <th className="num">Freight</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    Click an item in the list (or press Enter on it) to add it.
                  </td>
                </tr>
              )}
              {lines.map((l) => (
                <tr key={l.key} className={pickedLine === l.key ? "is-pick" : undefined} aria-selected={pickedLine === l.key} onClick={() => setPickedLine(l.key)}>
                  <td>{l.product.name}</td>
                  <td className="num">
                    {showQty(l.qty)} {l.product.unit}
                  </td>
                  <td className="num">{plain(l.costCents)}</td>
                  <td className="num">{plain(lineAmount(l))}</td>
                  <td className="num">{plain(l.retailCents)}</td>
                  <td className="num">{l.freightCents ? plain(l.freightCents) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="purchase__totals">
            <span className="billing__total-label">TOTAL DUE</span>
            <output className="billing__total" aria-label="TOTAL DUE">
              {plain(totalDue)}
            </output>
            <span className="billing__total-label">TOTAL FR</span>
            <output className="billing__total" aria-label="TOTAL FR">
              {plain(totalFr)}
            </output>
          </div>
        </div>

        <div className="purchase__msgs">
          {error && <ErrorBanner error={error} />}
          {saved && (
            <p className="banner banner--ok" role="status">
              {saved}
            </p>
          )}
        </div>
        <div className="entry__buttons purchase__buttons">
          <button type="button" className="btn" disabled={busy} onClick={() => (dirty ? setAsk("refresh") : reset())}>
            REFRESH
          </button>
          <button
            type="button"
            className="btn"
            disabled={pickedLine === null || busy}
            onClick={() => {
              setLines((ls) => ls.filter((l) => l.key !== pickedLine));
              setPickedLine(null);
            }}
          >
            REMOVE DETAIL
          </button>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={trySave}>
            {busy ? "Saving…" : "SAVE"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => (dirty ? setAsk("close") : onClose())}>
            CLOSE
          </button>
        </div>
      </div>

      {adding && (
        <QtyBox
          product={adding}
          startRetailCents={lines.filter((l) => l.product.id === adding.id).at(-1)?.retailCents}
          onCancel={() => setAdding(null)}
          onAccept={(l) => {
            setLines((ls) => [...ls, { ...l, key: keyRef.current++ }]);
            setAdding(null);
            setSaved(null);
            searchRef.current?.focus();
          }}
        />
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
            setError(null);
          }}
        />
      )}
      {ask === "save" && (
        <Modal title="Product Delivery Entry" onClose={() => setAsk(null)}>
          <p>Are you sure all detail are correct and final?</p>
          <p className="muted">
            INV REF NO {invRef.trim()} · {invType} · {chosen?.name} · {lines.length} {lines.length === 1 ? "item" : "items"} · TOTAL DUE {amount(totalDue)}
            {totalFr > 0 && ` · TOTAL FR ${amount(totalFr)}`}
          </p>
          <p className="muted">Stock goes up, and each item's Cost Price and Retail Price become the ones typed.</p>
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
      {(ask === "refresh" || ask === "close") && (
        <Modal title={ask === "close" ? "Close without saving?" : "Start over?"} onClose={() => setAsk(null)}>
          <p>The delivery not saved yet will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              Keep working
            </button>
            <button
              className="btn btn--danger"
              onClick={() => {
                const was = ask;
                setAsk(null);
                if (was === "close") onClose();
                else reset();
              }}
            >
              {ask === "close" ? "Close without saving" : "Start over"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
