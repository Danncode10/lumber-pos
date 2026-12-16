import { useCallback, useEffect, useRef, useState } from "react";
import { papersApi, partiesApi, productsApi, purchasesApi, type InvType, type PartyRow, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED_HINT, qty as showQty, stockText, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { AddPartyDialog } from "../parties/AddPartyDialog";
import { AddItem, useNoItem } from "../products/AddItem";
import { PriceHistoryDialog } from "../products/PriceHistoryDialog";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { LeaveDialog, WorkSay, type Tip } from "../../components/Work";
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
  /** A line of the delivery clicked again: its boxes are filled in, and it can be removed. */
  line: Line | undefined;
  /** The Selling Price already typed for this item on another line (one Selling Price per item). */
  startRetailCents: number | undefined;
  onAccept: (l: Omit<Line, "key">) => void;
  onRemove: () => void;
  onCancel: () => void;
};

/**
 * The Qty box (their Container2): Qty, Price (cost), Selling Price, Freight, Total; Accept / Cancel. Laid out like the
 * sales Qty box (the user's request): keep the Retail Price or type a new one, with Price history at the top right.
 */
function QtyBox({ product, line, startRetailCents, onAccept, onRemove, onCancel }: QtyBoxProps) {
  const [qty, setQty] = useState(line ? String(line.qty) : "1");
  const [price, setPrice] = useState(money(line?.costCents ?? product.costCents));
  const startRetail = line?.retailCents ?? startRetailCents ?? product.priceCents;
  const [newPrice, setNewPrice] = useState(startRetail !== product.priceCents);
  const [selling, setSelling] = useState(money(startRetail));
  const [freight, setFreight] = useState(line?.freightCents ? money(line.freightCents) : "0");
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
          {!product.stockCounted && " (not counted yet, so it starts from 0)"}
          {product.location && ` · ${product.location}`}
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
            {newPrice && <small>Saved in Product Entry and Price history when you Save. Old sales keep their price.</small>}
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
          {line && (
            <button type="button" className="btn btn--danger-quiet" onClick={onRemove}>
              Remove Detail
            </button>
          )}
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}

type Box = "invRef" | "days" | "supplier";
type ItemPage = { query: string; items: Product[]; total: number };

/**
 * Transaction → Purchase Entry (the old Product Delivery Entry), modern look: find the item on the left (Enter takes the
 * first one) → Qty box; the delivery's paper on the right: its details, its lines (click one to change or remove it),
 * Total Due / Total FR, and Save, Refresh, Close, always in view.
 */
export function PurchaseScreen({ onClose, onDirty }: { onClose: () => void; onDirty?: (dirty: boolean) => void }) {
  const noItem = useNoItem();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<ItemPage | null>(null);
  const [offset, setOffset] = useState(0);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  /** The Qty box: an item to add, or a line clicked again. */
  const [open, setOpen] = useState<{ product: Product; line?: Line } | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [date, setDate] = useState(today());
  const [invType, setInvType] = useState<InvType>("CASH");
  const [invRef, setInvRef] = useState("");
  const [refTaken, setRefTaken] = useState(false);
  const [po, setPo] = useState("");
  const [days, setDays] = useState("30");
  const [supplier, setSupplier] = useState("");
  const [suppliers, setSuppliers] = useState<PartyRow[]>([]);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [ask, setAsk] = useState<"save" | "refresh" | "close" | null>(null);
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState<Tip<Box> | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  /** The INV REF NO saved last, under the box: to see where the last person stopped. */
  const [lastRef, setLastRef] = useState("");
  useEffect(() => {
    papersApi
      .lastRef("purchase")
      .then(setLastRef)
      .catch(() => {}); // only a hint
  }, [saved]);
  const keyRef = useRef(1);
  const searchRef = useRef<HTMLInputElement>(null);
  const boxRefs = { invRef: useRef<HTMLInputElement>(null), days: useRef<HTMLInputElement>(null), supplier: useRef<HTMLInputElement>(null) };

  const dirty = lines.length > 0 || invRef.trim() !== "" || supplier.trim() !== "" || po.trim() !== "";
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const load = useCallback(async () => {
    try {
      const found = await productsApi.list({ query, offset, limit: PAGE });
      setPage({ query, items: found.items, total: found.total });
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

  // The Supplier list (Setup → Supplier), filtered by what is typed.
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

  /** Back to Find with its text picked, so the next item can be typed right away. */
  const findNext = () => {
    searchRef.current?.focus();
    searchRef.current?.select();
  };

  const reset = () => {
    setLines([]);
    setInvRef("");
    setRefTaken(false);
    setPo("");
    setSupplier("");
    setInvType("CASH");
    setDays("30");
    setDate(today());
    setTip(null);
    setError(null);
    findNext();
  };

  const trySave = () => {
    setSaved(null);
    setError(null);
    const say = (message: string, at: Box | null) => {
      setTip({ message, at });
      (at ? boxRefs[at] : searchRef).current?.focus();
    };
    if (lines.length === 0) return say("Add an item first: click it in the list and Accept its Qty.", null);
    if (!invRef.trim()) return say("Type the supplier's invoice or DR number.", "invRef");
    if (refTaken) return say(`INV REF NO ${invRef.trim()} Already Exist.`, "invRef");
    if (invType === "CHARGE" && !(Number(days) >= 1)) return say("Type the Terms of this CHARGE delivery in days.", "days");
    if (!chosen) return say("Choose the Supplier from the list (or press + Add supplier).", "supplier");
    setTip(null);
    setAsk("save");
  };
  const tipAt = (box: Box) => (tip?.at === box ? tip.message : null);
  const refError = refTaken ? `INV REF NO ${invRef.trim()} Already Exist.` : tipAt("invRef");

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
    <section className="page--desk" aria-labelledby="purchase-title">
      <h1 id="purchase-title" className="sr-only">
        Product Delivery Entry
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk">
          <div className="work__pane">
            <div className="work__find">
              <label htmlFor="pur-search" className="label">
                Find
              </label>
              <input
                id="pur-search"
                ref={searchRef}
                className="input"
                type="search"
                placeholder="Search Stock Description"
                value={query}
                autoFocus
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  // Only a list that already answers what is typed: never the first item of the search before.
                  const first = page?.query === query ? page.items[0] : undefined;
                  if (e.key === "Enter" && query.trim() && first) {
                    e.preventDefault();
                    setOpen({ product: first });
                  }
                }}
              />
              <AddItem
                name={query}
                note="This delivery adds its Qty to the stock, so leave Stock on Hand empty."
                onAdded={(p) => {
                  setQuery(p.name);
                  setOpen({ product: p });
                }}
              />
            </div>
            {loadError && <ErrorBanner error={loadError} onRetry={load} />}
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label="Stock list">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th className="desk__code">Code</th>
                    <th>Um</th>
                    <th className="num hd-mark">Cost Price</th>
                    <th className="num hd-mark">Retail Price</th>
                    <th className="num">Stock on Hand</th>
                    <th className="desk__location">Location</th>
                  </tr>
                </thead>
                <tbody>
                  {page === null && !loadError && (
                    <tr>
                      <td colSpan={7} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {page?.items.length === 0 && (
                    <tr>
                      <td colSpan={7} className="muted">
                        {noItem(query)}
                      </td>
                    </tr>
                  )}
                  {page?.items.map((p) => (
                    <tr
                      key={p.id}
                      tabIndex={0}
                      onClick={() => setOpen({ product: p })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          setOpen({ product: p });
                        }
                      }}
                    >
                      <td className="work__name strong">{p.name}</td>
                      <td className="desk__code">{p.sku}</td>
                      <td>{p.unit}</td>
                      <td className="num">{plain(p.costCents)}</td>
                      <td className="num">{plain(p.priceCents)}</td>
                      <td className={`num${p.stockCounted ? "" : " is-nan"}`} title={p.stockCounted ? undefined : NOT_COUNTED_HINT}>
                        {stockText(p)}
                      </td>
                      <td className="desk__location">{p.location}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager offset={offset} limit={PAGE} total={page?.total ?? 0} onPage={setOffset} label="Item pages" />
          </div>

          <div className="work__pane">
            <div className="work__three">
              <Field id="pur-date" label="Date">
                <input id="pur-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
              </Field>
              <div className="field">
                <span id="pur-invtype" className="label">
                  Inv Type
                </span>
                <div className="segmented" role="radiogroup" aria-labelledby="pur-invtype">
                  {(["CASH", "CHARGE"] as const).map((t) => (
                    <label key={t} className={`segmented__item segmented__item--radio${invType === t ? " is-on" : ""}`}>
                      <input
                        type="radio"
                        name="pur-invtype"
                        checked={invType === t}
                        onChange={() => {
                          setInvType(t);
                          if (t === "CHARGE" && !days) setDays("30");
                        }}
                      />
                      {t}
                    </label>
                  ))}
                </div>
                <p className="field__hint">{invType === "CASH" ? "Paid now" : "Pay the supplier later (utang)"}</p>
              </div>
              <Field id="pur-invref" label="Inv Ref No" error={refError} hint={lastRef && `Last saved: ${lastRef}`}>
                <input
                  id="pur-invref"
                  ref={boxRefs.invRef}
                  className="input"
                  maxLength={20}
                  value={invRef}
                  aria-describedby={noteId("pur-invref")}
                  aria-invalid={Boolean(refError)}
                  onChange={(e) => {
                    setInvRef(e.target.value);
                    setRefTaken(false);
                    setTip(null);
                  }}
                  onBlur={checkRef}
                />
              </Field>
              <Field id="pur-days" label="Terms, Day(s)" error={tipAt("days")}>
                <input
                  id="pur-days"
                  ref={boxRefs.days}
                  className="input"
                  inputMode="numeric"
                  disabled={invType === "CASH"}
                  value={invType === "CASH" ? "0" : days}
                  aria-describedby={noteId("pur-days")}
                  aria-invalid={Boolean(tipAt("days"))}
                  onChange={(e) => {
                    setDays(e.target.value);
                    setTip(null);
                  }}
                />
              </Field>
              <Field id="pur-po" label="P. O. Number">
                <input id="pur-po" className="input" maxLength={30} value={po} onChange={(e) => setPo(e.target.value)} />
              </Field>
              <div className="field">
                <span id="pur-due" className="label">
                  Due date
                </span>
                <output className="field__text" aria-labelledby="pur-due">
                  {dueDate}
                </output>
              </div>
              <div className="work__span2">
                <Field id="pur-supplier" label="Supplier" error={tipAt("supplier")}>
                  <input
                    id="pur-supplier"
                    ref={boxRefs.supplier}
                    className="input"
                    list="pur-suppliers"
                    value={supplier}
                    autoComplete="off"
                    aria-describedby={noteId("pur-supplier")}
                    aria-invalid={Boolean(tipAt("supplier"))}
                    onChange={(e) => {
                      setSupplier(e.target.value);
                      setTip(null);
                    }}
                  />
                </Field>
                <datalist id="pur-suppliers">
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
              {chosen ? (
                <div className="field">
                  <span id="pur-address" className="label">
                    Address
                  </span>
                  <output className="field__text" aria-labelledby="pur-address" title={chosen.address}>
                    {chosen.address || "Not set"}
                  </output>
                </div>
              ) : (
                <button type="button" className="btn work__beside" onClick={() => setAddingSupplier(true)}>
                  + Add supplier
                </button>
              )}
            </div>

            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label="Delivery details">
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
                        Click an item in the list to add it to this delivery.
                      </td>
                    </tr>
                  )}
                  {lines.map((l) => (
                    <tr
                      key={l.key}
                      tabIndex={0}
                      title="Click to change or remove it"
                      onClick={() => setOpen({ product: l.product, line: l })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          setOpen({ product: l.product, line: l });
                        }
                      }}
                    >
                      <td className="work__name strong">{l.product.name}</td>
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
            </div>

            <WorkSay error={error} tip={tip} done={saved} />
            <div className="desk__end">
              <div className="work__bar">
                <button type="button" className="btn btn--primary" disabled={busy} onClick={trySave}>
                  {busy ? "Saving…" : "Save"}
                </button>
                {dirty && (
                  <button type="button" className="btn" disabled={busy} title="Empty the boxes and start over" onClick={() => setAsk("refresh")}>
                    Refresh
                  </button>
                )}
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => (dirty ? setAsk("close") : onClose())}>
                  Close
                </button>
              </div>
              <dl className="desk__totals">
                <div>
                  <dt id="pur-fr">Total FR</dt>
                  <dd>
                    <output aria-labelledby="pur-fr">{plain(totalFr)}</output>
                  </dd>
                </div>
                <div className="desk__total-main">
                  <dt id="pur-total">Total Due</dt>
                  <dd>
                    <output aria-labelledby="pur-total">{amount(totalDue)}</output>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>

      {open && (
        <QtyBox
          product={open.product}
          line={open.line}
          startRetailCents={lines.filter((l) => l.product.id === open.product.id).at(-1)?.retailCents}
          onCancel={() => setOpen(null)}
          onRemove={() => {
            setLines((ls) => ls.filter((l) => l.key !== open.line?.key));
            setOpen(null);
            findNext();
          }}
          onAccept={(l) => {
            const was = open.line;
            setLines((ls) => (was ? ls.map((x) => (x.key === was.key ? { ...l, key: was.key } : x)) : [...ls, { ...l, key: keyRef.current++ }]));
            setOpen(null);
            setSaved(null);
            setTip(null);
            findNext();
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
            setTip(null);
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
      {ask === "close" && <LeaveDialog verb="Close" text="The delivery not saved yet will be lost." onStay={() => setAsk(null)} onLeave={onClose} />}
      {ask === "refresh" && (
        <Modal title="Start over?" onClose={() => setAsk(null)}>
          <p>The delivery not saved yet will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              Keep working
            </button>
            <button
              className="btn btn--danger"
              onClick={() => {
                setAsk(null);
                reset();
              }}
            >
              Start over
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
