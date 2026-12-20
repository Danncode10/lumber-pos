import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { bookletsApi, customersApi, invRefApi, type RefHelp, pricesApi, productsApi, salesApi, type DatedPrices, type Discount, type BookletOf, type Customer, type InvType, type LineAdjust, type PaymentMethod, type PriceLevel, type Product, type Quote, type Sale, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { lastInvRef } from "../../lib/lastInvRef";
import { NOT_COUNTED_HINT, PAYMENT_LABELS, qty as showQty, stockText, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { AddItem, useNoItem } from "../products/AddItem";
import { Modal } from "../../components/Modal";
import { ReceiptDialog } from "../sales/ReceiptDialog";
import { QtyBox, priceOf, type QtyOverride } from "./QtyBox";
import { PriceEditBox } from "./PriceEditBox";
import { GridPriceBox, GRID_PRICE_LABEL, type GridPriceField } from "./GridPriceBox";
import { Icon } from "../../components/Icon";
import { TermsBox } from "../../components/TermsBox";
import { InvoiceDiscountBox, type InvoiceDiscount } from "./InvoiceDiscountBox";
import { StockMovementScreen } from "../stock/StockMovementScreen";
import { amount } from "./format";
import { lineMath, parseDisc, parseQty } from "./lineMath";
import { useUser } from "../auth/AuthGate";

/** "Thu, Dec 3, 2026" for a "YYYY-MM-DD" date. */
export function longDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

/** Rows shown in the item grid at once (the old grid listed every match; type more to narrow it). */
const ROWS = 200;
const WALK_IN = "Cash / Walk-in";
/** TERMS for a CHARGE invoice: the old TERMS table, in its order (CASH is the CASH invoice's own). */
/** Mode of Payment of a CASH invoice (owner, 2026-12-07), in the owner's order. A CHARGE invoice is paid later. */
export const MODES_OF_PAYMENT: PaymentMethod[] = ["Cash", "GCash", "MariBank", "BankTransfer", "Cheque"];
export { CHARGE_TERMS } from "../../lib/terms";
import { daysTerms } from "../../lib/terms";

/** A line of Customer Query Details; `adjust` = override / discount typed in its Uprc or Discount (or Override in the Qty box). */
type Line = { product: Product; qty: number; level: PriceLevel; adjust?: LineAdjust };
const toCart = (l: Line) => ({ productId: l.product.id, qty: l.qty, level: l.level, ...(l.adjust ? { adjust: l.adjust } : {}) });
const NO_DISC = { kind: "none", value: 0 } as const;
/** The line with this override / discount (none left = back to the list price). */
const withAdjust = (l: Line, a: LineAdjust | undefined): Line => {
  const empty = !a || (a.overrideCents == null && (!a.discount || a.discount.kind === "none"));
  return { product: l.product, qty: l.qty, level: l.level, ...(empty ? {} : { adjust: a }) };
};

/**
 * A cell of Customer Query Details staff type in (owner: the grid must be editable). Enter or
 * leaving the cell applies it; Esc puts back what it showed.
 */
function CellInput({ value, label, changed, title, onCommit, onFocus }: { value: string; label: string; changed?: boolean; title?: string; onCommit: (text: string) => void; onFocus?: () => void }) {
  /** What is being typed; null when the cell isn't being edited (it then shows `value`). */
  const [text, setText] = useState<string | null>(null);
  const cancelled = useRef(false);
  return (
    <input
      className={`billing__cellinput${changed ? " is-changed" : ""}`}
      style={{ minWidth: `${value.length + 2}ch` }}
      aria-label={label}
      title={title}
      value={text ?? value}
      inputMode="decimal"
      autoComplete="off"
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => {
        onFocus?.();
        e.target.select();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        const typed = text;
        setText(null);
        if (cancelled.current) {
          cancelled.current = false;
          return;
        }
        if (typed !== null && typed.trim() !== value.trim()) onCommit(typed);
      }}
    />
  );
}

type Props = {
  store: StoreSettings | null;
  onClose: () => void;
  /** Told whenever Customer Query Details gets or loses its items, so leaving through a menu can ask first. */
  onDirty?: (dirty: boolean) => void;
};

/**
 * Transaction → Customer Sales Entry: a copy of the old program's Customer Query & Billing Window
 * (rtl04). Same fields, columns, buttons and keyboard flow: INV TYPE → INV REF NO → Enter → Search
 * Stock Description → ↑↓ → Enter → Qty box → Enter → back to the search. SAVE re-prices on the
 * database side and prints the slip.
 */
export function BillingScreen({ store, onClose, onDirty }: Props) {
  const encoder = useUser();
  /** What was typed: filters the grid. */
  const [search, setSearch] = useState("");
  /** What the box shows: the typed text, or the picked item's description (like the old screen; it doesn't re-filter). */
  const [searchText, setSearchText] = useState("");
  const [items, setItems] = useState<Product[] | null>(null);
  /** The pencil on a price in the list: which item and price is being changed. */
  const [gridEdit, setGridEdit] = useState<{ product: Product; field: GridPriceField } | null>(null);
  const [matches, setMatches] = useState(0);
  const [pick, setPick] = useState(0);
  const [loadError, setLoadError] = useState<AppError | null>(null);

  const [lines, setLines] = useState<Line[]>([]);
  const [lineSel, setLineSel] = useState<number | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<AppError | null>(null);

  const [invType, setInvType] = useState<InvType>("CASH");
  const [invRef, setInvRef] = useState("");
  /** The typed INV REF NO is already used: the free marked versions of it (`19103*`, `19103dr//`). */
  const [refHelp, setRefHelp] = useState<RefHelp | null>(null);
  /** Save found the INV REF NO already used: the free marked one it saves instead (`19103/`, `19103dr//`). */
  const [saveAs, setSaveAs] = useState<string | null>(null);
  const [booklet, setBooklet] = useState<BookletOf | null>(null);
  const [terms, setTerms] = useState("CASH");
  const [poNumber, setPoNumber] = useState("");
  const [customer, setCustomer] = useState(WALK_IN);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerEpoch, setCustomerEpoch] = useState(0);
  const [address, setAddress] = useState("");
  const [date, setDate] = useState(today());
  /** Mode of Payment and its Ref No. (GCash / bank reference, cheque number); CASH invoices only. */
  const [mop, setMop] = useState<PaymentMethod>("Cash");
  const [refNo, setRefNo] = useState("");

  const [qtyFor, setQtyFor] = useState<{ product: Product; edit?: number } | null>(null);
  const [asking, setAsking] = useState<"save" | "close" | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<AppError | null>(null);
  const [sale, setSale] = useState<Sale | null>(null);
  /** Stock Movement open on top of the invoice (nothing typed is lost): the item it shows. */
  const [ledgerOf, setLedgerOf] = useState<number | null>(null);
  /** Change price box open for this line of Customer Query Details. */
  const [priceFor, setPriceFor] = useState<number | null>(null);
  const [priceFocus, setPriceFocus] = useState<"price" | "disc" | "reason">("price");
  /** A change typed in the grid that needs the Change price box first (a reason, or the below-cost tick). */
  const [priceDraft, setPriceDraft] = useState<LineAdjust | undefined>(undefined);
  /** Discount on the whole invoice (Discount under TOTAL DUE; owner's request) and its box. */
  const [invDisc, setInvDisc] = useState<InvoiceDiscount | undefined>(undefined);
  const [invDiscOpen, setInvDiscOpen] = useState(false);
  const hasLines = lines.length > 0;
  /** An earlier Date: prices are the ones on that day (from Price history); null = today's prices. */
  const pricesAt = date === today() ? null : new Date(`${date}T12:00:00`).getTime();
  const [dated, setDated] = useState<Map<number, DatedPrices> | null>(null);
  useEffect(() => onDirty?.(hasLines), [hasLines, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const searchRef = useRef<HTMLInputElement>(null);
  const noItem = useNoItem();
  const invRefRef = useRef<HTMLInputElement>(null);
  const customerRef = useRef<HTMLInputElement>(null);
  const refNoRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLTableSectionElement>(null);

  const load = useCallback(async () => {
    try {
      const page = await productsApi.list({ query: search, includeInactive: false, offset: 0, limit: ROWS });
      setItems(page.items);
      setMatches(page.total);
      setPick(0);
      setLoadError(null);
    } catch (e) {
      setLoadError(e as AppError);
    }
  }, [search]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [load]);

  /**
   * Put the next INV REF NO in the box, if staff haven't typed one: after the one saved last since the app opened,
   * with the same mark (1234567dr// → 1234568dr//, or 1234568dr/// when that is used). Blank until then.
   */
  const fillNextRef = useCallback(() => {
    if (!lastInvRef.get()) return;
    invRefApi
      .next(lastInvRef.get())
      .then((n) => setInvRef((cur) => (cur === "" ? n : cur)))
      .catch(() => {});
  }, []);

  useEffect(fillNextRef, [fillNextRef]);

  // A used INV REF NO says so and offers the free marked ones.
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      invRefApi
        .help(invRef)
        .then((h) => live && setRefHelp(h.taken ? h : null))
        .catch(() => live && setRefHelp(null));
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [invRef]);

  // Suggestions for CUSTOMER as staff type (and fresh after saving an invoice).
  useEffect(() => {
    const q = customer === WALK_IN ? "" : customer;
    let live = true;
    const t = window.setTimeout(() => {
      customersApi
        .search(q, 20)
        .then((list) => live && setCustomers(list))
        .catch(() => {});
    }, 120);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [customer, customerEpoch]);

  // With an earlier Date the grid shows each item's prices on that day.
  useEffect(() => {
    if (pricesAt === null || !items || items.length === 0) {
      setDated(null);
      return;
    }
    let live = true;
    pricesApi
      .at(
        items.map((p) => p.id),
        pricesAt,
      )
      .then((list) => live && setDated(new Map(list.map((d) => [d.productId, d]))))
      .catch((e) => live && setLoadError(e as AppError));
    return () => {
      live = false;
    };
  }, [items, pricesAt]);

  /** The item with the prices of the Date (today's when the Date is today). */
  const shown = (p: Product): Product => {
    const d = dated?.get(p.id);
    if (!d) return p;
    return { ...p, priceCents: d.cashCents, costCents: d.costCents, levels: { creditCents: d.creditCents, priceACents: d.priceACents, priceBCents: d.priceBCents } };
  };

  // A "yes, below cost" for the invoice discount was for the lines it was given on: ask again after a change.
  useEffect(() => setInvDisc((d) => (d?.belowCostOk ? { ...d, belowCostOk: false } : d)), [lines]);

  // TOTAL DUE and the line amounts come from the database prices (the same rule SAVE uses).
  useEffect(() => {
    if (lines.length === 0) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    let live = true;
    salesApi
      .quote(lines.map(toCart), invDisc?.discount ?? { kind: "none", value: 0 }, true, invDisc?.belowCostOk ?? false, ...(pricesAt === null ? [] : [pricesAt]))
      .then((q) => live && (setQuote(q), setQuoteError(null)))
      .catch((e) => live && setQuoteError(e as AppError));
    return () => {
      live = false;
    };
  }, [lines, invDisc, pricesAt]);

  // Keep the highlighted item in view while moving with the arrow keys.
  useEffect(() => {
    gridRef.current?.querySelector<HTMLElement>(`[data-row="${pick}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [pick]);

  const changeInvType = (t: InvType) => {
    setInvType(t);
    if (t === "CASH") {
      setTerms("CASH");
      setCustomer(WALK_IN);
    } else {
      setTerms("");
      setCustomer("");
      setMop("Cash");
      setRefNo("");
    }
    setSaveError(null);
    invRefRef.current?.focus();
  };

  const onCustomerChange = (value: string) => {
    setCustomer(value);
    setSaveError(null);
    const norm = value.trim().replace(/\s+/g, " ").toLowerCase();
    if (!norm) return;
    const hit = customers.find((c) => c.name.trim().replace(/\s+/g, " ").toLowerCase() === norm);
    if (hit?.address && !address.trim()) setAddress(hit.address);
  };

  /** The item Stock Movement shows: the line picked in Customer Query Details, else the highlighted item. */
  const lineProduct: Product | null = (lineSel !== null ? lines[lineSel]?.product : undefined) ?? items?.[pick] ?? null;

  /** Highlight an item and show its description in Search Stock Description. */
  const choose = (i: number) => {
    const p = items?.[i];
    if (!p) return;
    setPick(i);
    setSearchText(p.name);
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!items || items.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      choose(Math.min(pick + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      choose(Math.max(pick - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const p = items[pick];
      if (p) {
        setSearchText(p.name);
        setQtyFor({ product: shown(p) });
      }
    }
  };

  const accept = (q: number, level: PriceLevel, ov: QtyOverride | null, more: { discount: Discount; belowCostOk: boolean; termsDays: number | null }) => {
    if (!qtyFor) return;
    const { product, edit } = qtyFor;
    // Override and Discount from the Qty box.
    const adjustFor = (): LineAdjust => ({
      overrideCents: ov ? ov.cents : null,
      discount: more.discount,
      reason: ov ? ov.reason : "",
      belowCostOk: more.belowCostOk,
      ...(ov?.newRetail ? { newRetailPrice: true } : {}),
      ...(ov?.newRetail && ov.newCostCents !== null ? { newCostCents: ov.newCostCents } : {}),
    });
    setLines((ls) =>
      edit === undefined
        ? [...ls, withAdjust({ product, qty: q, level }, adjustFor())]
        : ls.map((l, i) => (i === edit ? withAdjust({ ...l, qty: q, level }, adjustFor()) : l)),
    );
    // A terms price is paid later: the invoice turns to CHARGE with those TERMS (the last one picked, if items differ).
    if (more.termsDays !== null) {
      if (invType !== "CHARGE") {
        setInvType("CHARGE");
        setCustomer((c) => (c === WALK_IN ? "" : c));
        setMop("Cash");
        setRefNo("");
      }
      setTerms(daysTerms(more.termsDays));
    }
    setQtyFor(null);
    setSaveError(null);
    searchRef.current?.focus();
    searchRef.current?.select();
  };

  /** A price changed with a pencil (the list or the Qty box): the list, the open Qty box and this item's lines show it. */
  const priceSaved = (id: number, field: GridPriceField, cents: number) => {
    const update = (p: Product): Product => {
      if (p.id !== id) return p;
      if (field === "cost") return { ...p, costCents: cents };
      if (field === "cash") return { ...p, priceCents: cents };
      return { ...p, levels: { ...p.levels, [field === "credit" ? "creditCents" : "priceACents"]: cents } };
    };
    setItems((list) => list && list.map(update));
    setQtyFor((f) => f && { ...f, product: update(f.product) });
    // Lines of this item are priced again (the database prices them on SAVE as well).
    setLines((ls) => ls.map((l) => (l.product.id === id ? { ...l, product: update(l.product) } : l)));
  };

  const removeDetail = () => {
    if (lineSel === null) return;
    setLines((ls) => ls.filter((_, i) => i !== lineSel));
    setLineSel(null);
  };

  const reset = () => {
    setLines([]);
    setLineSel(null);
    setInvDisc(undefined);
    setInvType("CASH");
    setInvRef("");
    fillNextRef();
    setTerms("CASH");
    setPoNumber("");
    setCustomer(WALK_IN);
    setCustomerEpoch((n) => n + 1);
    setAddress("");
    setMop("Cash");
    setRefNo("");
    setSaveError(null);
    setSearch("");
    setSearchText("");
    void load();
    invRefRef.current?.focus();
  };

  const save = async () => {
    setAsking(null);
    setSaving(true);
    setSaveError(null);
    try {
      const done = await salesApi.checkout({
        lines: lines.map(toCart),
        discount: invDisc?.discount ?? { kind: "none", value: 0 },
        discountBelowCostOk: invDisc?.belowCostOk ?? false,
        // A CASH invoice is paid now by its Mode of Payment; a CHARGE invoice is owed (the database decides).
        payment: { method: invType === "CASH" ? mop : "Charge", tenderedCents: 0, reference: invType === "CASH" && mop !== "Cash" ? refNo : "" },
        customer: invType === "CASH" ? (customer.trim() || WALK_IN) : customer,
        withVat: true,
        invoice: {
          invRef: saveAs ?? invRef,
          invType,
          terms,
          poNumber,
          address,
          // Encode by: Rust writes in whoever is logged on (8.1); the box only shows it.
          encodedBy: "",
          soldAt: date === today() ? null : new Date(`${date}T12:00:00`).getTime(),
        },
      });
      lastInvRef.set(done.invRef);
      setSale(done);
    } catch (e) {
      setSaveError(e as AppError);
    } finally {
      setSaving(false);
    }
  };

  /** The old SAVE refused a blank INV REF NO ("Empty Field Blank") before asking to confirm. */
  const trySave = () => {
    if (lines.length === 0) {
      setSaveError({ kind: "invalid", message: "Add an item first: click it in the list (or press Enter on it), type the Qty, Accept." });
      searchRef.current?.focus();
      return;
    }
    if (!invRef.trim()) {
      setSaveError({ kind: "invalid", message: "Type the INV REF NO (the number on the paper invoice)." });
      invRefRef.current?.focus();
      return;
    }
    if (invType === "CHARGE" && (!customer.trim() || customer.trim().replace(/\s+/g, " ").toLowerCase() === WALK_IN.toLowerCase())) {
      setSaveError({ kind: "invalid", message: "A CHARGE invoice needs the CUSTOMER." });
      customerRef.current?.focus();
      return;
    }
    if (invType === "CASH" && mop !== "Cash" && !refNo.trim()) {
      setSaveError({ kind: "invalid", message: mop === "Cheque" ? "Type the cheque number in Ref No." : `Type the Ref No. of the ${PAYMENT_LABELS[mop]} payment.` });
      refNoRef.current?.focus();
      return;
    }
    setAsking("save");
    // A used INV REF NO gets the first free mark after it (their old way: 19103/, 19103//, 19103dr//).
    setSaveAs(null);
    invRefApi
      .help(invRef)
      .then((h) => setSaveAs(h.taken ? (h.free[0] ?? null) : null))
      .catch(() => setSaveAs(null));
    // Which invoice booklet this number is in (Setup → Invoice Control); only shown, never blocks the sale.
    setBooklet(null);
    bookletsApi
      .of(invRef)
      .then(setBooklet)
      .catch(() => setBooklet(null));
  };

  /** The line's price before any override: the chosen price level, from the database. */
  const listOf = (i: number) => quote?.lines[i]?.listPriceCents ?? priceOf(lines[i]!.product, lines[i]!.level);
  const invalid = (message: string) => setSaveError({ kind: "invalid", message });
  /** Open the Change price box for a change typed in the grid that still needs a reason or the tick. */
  const askPrice = (i: number, draft: LineAdjust, focus: "price" | "disc" | "reason") => {
    setPriceDraft(draft);
    setPriceFocus(focus);
    setPriceFor(i);
  };

  const typeQty = (i: number, text: string) => {
    const q = parseQty(text);
    if (q === null) return invalid("Qty: type a number above 0.");
    setSaveError(null);
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, qty: q } : l)));
  };

  const typePrice = (i: number, text: string) => {
    const l = lines[i];
    if (!l) return;
    const cents = toCents(text);
    if (cents === null || cents <= 0) return invalid("Uprc: type a price above 0.");
    setSaveError(null);
    const list = listOf(i);
    const prev = l.adjust;
    const overridden = cents !== list;
    const newRetail = overridden && (prev?.newRetailPrice ?? false);
    const next: LineAdjust = {
      overrideCents: overridden ? cents : null,
      discount: prev?.discount ?? NO_DISC,
      reason: overridden && !newRetail ? (prev?.reason ?? "") : "",
      belowCostOk: false,
      ...(newRetail ? { newRetailPrice: true } : {}),
      ...(newRetail && prev?.newCostCents != null ? { newCostCents: prev.newCostCents } : {}),
    };
    const needsReason = overridden && !newRetail && !next.reason?.trim();
    const m = lineMath(cents, l.qty, next.discount, l.product.costCents, overridden);
    if (needsReason || m.belowCost) return askPrice(i, next, needsReason ? "reason" : "price");
    setLines((ls) => ls.map((x, j) => (j === i ? withAdjust(x, next) : x)));
  };

  const typeDisc = (i: number, text: string) => {
    const l = lines[i];
    if (!l) return;
    const d = parseDisc(text);
    if (!d) return invalid("Discount: pesos (e.g. 50) or a whole percent (e.g. 5%).");
    const prev = l.adjust;
    const unit = prev?.overrideCents ?? listOf(i);
    const m = lineMath(unit, l.qty, d, l.product.costCents, prev?.overrideCents != null);
    if (m.off > m.gross) return invalid("The discount is more than the line.");
    setSaveError(null);
    const next: LineAdjust = { overrideCents: prev?.overrideCents ?? null, discount: d, reason: prev?.reason ?? "", belowCostOk: false };
    if (m.belowCost) return askPrice(i, next, "disc");
    setLines((ls) => ls.map((x, j) => (j === i ? withAdjust(x, next) : x)));
  };

  const total = quote?.totals.totalCents ?? 0;
  const subtotal = quote?.totals.subtotalCents ?? 0;
  const invDiscCents = quote?.totals.discountCents ?? 0;
  /** What the stock on the invoice cost: the below-cost check of the invoice discount. */
  const costOfLines = lines.reduce((sum, l) => sum + Math.round(l.product.costCents * l.qty), 0);
  const amountOf = (i: number) => quote?.lines[i]?.lineTotalCents;
  const priceOfLine = (i: number) => quote?.lines[i]?.priceCents;

  return (
    <section className="billing" aria-labelledby="billing-title">
      <h1 id="billing-title" className="sr-only">
        Customer Query &amp; Billing Window
      </h1>

      <div className="billing__top">
        <label htmlFor="bill-search" className="billing__search-label">
          Search Stock Description
        </label>
        <input
          id="bill-search"
          ref={searchRef}
          className="input billing__search"
          value={searchText}
          autoComplete="off"
          onChange={(e) => {
            const text = e.target.value.toUpperCase();
            setSearchText(text);
            setSearch(text);
          }}
          onKeyDown={onSearchKey}
        />
        <span className="billing__additem">
          <AddItem
            name={searchText}
            onAdded={(p) => {
              setSearchText(p.name);
              setSearch(p.name);
              setQtyFor({ product: shown(p) });
            }}
          />
        </span>
        <label htmlFor="bill-date" className="billing__date-label">
          Date
        </label>
        <input id="bill-date" type="date" className="input billing__date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} />
      </div>
      {date !== today() && (
        <p className="billing__datewarn" role="note">
          Recording for <strong>{longDate(date)}</strong>, not today. Every invoice you SAVE keeps this Date until you change it.{" "}
          <strong>The prices shown are the prices on that day</strong> (from Price history).
        </p>
      )}

      {loadError && <ErrorBanner error={loadError} onRetry={load} />}

      <div className="billing__items" aria-label="Stock list">
        <table className="billgrid">
          <thead>
            <tr>
              <th className="billgrid__desc">Decription</th>
              <th>Um</th>
              <th>Code</th>
              <th className="num billgrid__hd-stock">Stock on Hand</th>
              <th className="num">Unit Price</th>
              <th className="num billgrid__hd-retail">Retail Price</th>
              <th className="num billgrid__hd-credit">Credit Price</th>
              <th className="num billgrid__hd-plain">Freight</th>
              <th className="billgrid__hd-plain">Stante</th>
            </tr>
          </thead>
          <tbody ref={gridRef}>
            {items === null && !loadError && (
              <tr>
                <td colSpan={9} className="muted" role="status">
                  Loading…
                </td>
              </tr>
            )}
            {items?.length === 0 && (
              <tr>
                <td colSpan={9} className="muted">
                  {noItem(search)}
                </td>
              </tr>
            )}
            {items?.map(shown).map((p, i) => (
              <tr
                key={p.id}
                data-row={i}
                className={i === pick ? "is-pick" : ""}
                aria-selected={i === pick}
                onClick={() => {
                  choose(i);
                  setQtyFor({ product: p });
                }}
              >
                <td className="billgrid__desc">{p.name}</td>
                <td>{p.unit.toUpperCase()}</td>
                <td>{p.sku}</td>
                <td className={`num${p.stockCounted ? "" : " is-nan"}`} title={p.stockCounted ? undefined : NOT_COUNTED_HINT}>
                  {stockText(p)}
                </td>
                {(["cost", "cash", "credit"] as const).map((f) => (
                  <td key={f} className="num billgrid__price">
                    {pricesAt === null && (
                      <button
                        type="button"
                        className="billgrid__edit"
                        aria-label={`Change ${GRID_PRICE_LABEL[f]} of ${p.name}`}
                        title={`Change ${GRID_PRICE_LABEL[f]}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setGridEdit({ product: p, field: f });
                        }}
                      >
                        <Icon name="pencil" size={14} />
                      </button>
                    )}
                    {amount(f === "cost" ? p.costCents : f === "cash" ? p.priceCents : p.levels.creditCents)}
                  </td>
                ))}
                <td className="num billgrid__plain">{amount(0)}</td>
                <td className="billgrid__plain">{p.location}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {matches > ROWS && (
          <p className="billing__more muted">
            Showing the first {ROWS} of {matches.toLocaleString("en-PH")}. Type more of the description.
          </p>
        )}
      </div>

      <div className="billing__bottom">
        <div className="billing__details">
          <div className="billing__details-head">
            <span className="billing__details-title">Customer Query Details</span>
            <button
              type="button"
              className="billing__link"
              disabled={lineProduct === null}
              title={lineProduct === null ? "Pick an item first" : `Stock Movement of ${lineProduct.name}`}
              onClick={() => lineProduct && setLedgerOf(lineProduct.id)}
            >
              Stock Movement
            </button>
            <button type="button" className="billing__link" disabled title="Soon">
              Edit/Delete Sales
            </button>
          </div>
          <div className="billing__lines">
            <table className="billgrid billgrid--lines" aria-label="Customer Query Details">
              <thead>
                <tr>
                  <th className="num">Qty</th>
                  <th>Unit</th>
                  <th>Sdesc</th>
                  <th className="num">Uprc</th>
                  <th className="num">Tamount</th>
                  <th className="num">Discount</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i} className={i === lineSel ? "is-pick" : ""} aria-selected={i === lineSel} onClick={() => setLineSel(i)}>
                    <td className="num">
                      <CellInput value={showQty(l.qty)} label={`Qty of ${l.product.name}`} onFocus={() => setLineSel(i)} onCommit={(t) => typeQty(i, t)} />
                    </td>
                    <td>{l.product.unit}</td>
                    <td>
                      {l.product.name}
                      {l.level !== "retail" && <small className="muted"> · {l.level === "terms30" ? "Terms 30 Days" : l.level === "terms60" ? "Terms 60 Days" : "Whole Sale"}</small>}
                      {l.adjust?.newRetailPrice && <small className="billing__newprice"> · New Retail Price</small>}
                    </td>
                    <td className="num">
                      <CellInput
                        value={priceOfLine(i) === undefined ? "…" : amount(priceOfLine(i)!)}
                        label={`Uprc of ${l.product.name}`}
                        changed={l.adjust?.overrideCents != null && !l.adjust.newRetailPrice}
                        title={l.adjust?.reason ? `Changed: ${l.adjust.reason}. Type another price to change it` : "Type another price to charge on this invoice"}
                        onFocus={() => setLineSel(i)}
                        onCommit={(t) => typePrice(i, t)}
                      />
                    </td>
                    <td className="num">{amountOf(i) === undefined ? "…" : amount(amountOf(i)!)}</td>
                    <td className="num">
                      <CellInput
                        value={l.adjust?.discount?.kind === "percent" ? `${l.adjust.discount.value}%` : quote?.lines[i] ? amount(quote.lines[i]!.discountCents) : "…"}
                        label={`Discount of ${l.product.name}`}
                        changed={(quote?.lines[i]?.discountCents ?? 0) > 0}
                        title="Type a discount on this line: pesos (50) or percent (5%)"
                        onFocus={() => setLineSel(i)}
                        onCommit={(t) => typeDisc(i, t)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="billing__buttons">
            <button type="button" className="btn" onClick={() => void load()}>
              REFRESH
            </button>
            <button type="button" className="btn" onClick={removeDetail} disabled={lineSel === null || saving}>
              REMOVE DETAIL
            </button>
            <button type="button" className="btn btn--primary" onClick={trySave} disabled={saving || !!quoteError}>
              {saving ? "Saving…" : "SAVE"}
            </button>
            <button type="button" className="btn" onClick={() => (lines.length > 0 ? setAsking("close") : onClose())} disabled={saving}>
              CLOSE
            </button>
          </div>
        </div>

        <div className="billing__panel">
          <div className="billing__panel-top">
            <button
              type="button"
              className="btn billing__adjust"
              disabled={lineSel === null}
              onClick={() => {
                const l = lineSel === null ? undefined : lines[lineSel];
                if (l && lineSel !== null) setQtyFor({ product: l.product, edit: lineSel });
              }}
            >
              Adjust Retail Price
            </button>
            <span className="billing__mode">Query</span>
            <div className="billing__totalbox">
              <span className="billing__total-label">TOTAL DUE</span>
              <output className="billing__total" aria-label="TOTAL DUE">
                {amount(total)}
              </output>
              <span className="billing__invdisc">
                {invDiscCents > 0 && <span className="muted">Subtotal {amount(subtotal)}</span>}
                <button
                  type="button"
                  className={`btn btn--small billing__invdisc-btn${invDiscCents > 0 ? " is-changed" : ""}`}
                  aria-label="Discount on the invoice"
                  title={hasLines ? "Give a discount on the whole invoice" : "Add an item first"}
                  disabled={!hasLines || saving}
                  onClick={() => setInvDiscOpen(true)}
                >
                  {invDiscCents > 0 ? `Discount ${amount(invDiscCents)} · Change` : "+ Add discount"}
                </button>
              </span>
            </div>
          </div>

          {(quoteError || saveError) && <ErrorBanner error={(saveError ?? quoteError)!} />}

          <div className="billing__form">
            <label htmlFor="bill-invtype" className="strong">
              INV TYPE
            </label>
            <select id="bill-invtype" className="input" value={invType} onChange={(e) => changeInvType(e.target.value as InvType)}>
              <option value="CASH">CASH (paid now)</option>
              <option value="CHARGE">CHARGE (pay later)</option>
            </select>
            <label htmlFor="bill-invref" className="strong">
              INV REF NO
            </label>
            <input
              id="bill-invref"
              ref={invRefRef}
              className="input"
              value={invRef}
              autoFocus
              maxLength={20}
              onChange={(e) => {
                setInvRef(e.target.value);
                setSaveError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  searchRef.current?.focus();
                }
              }}
            />
            {refHelp && (
              <div className="billing__wide billing__refhelp" role="status" aria-label="INV REF NO already used">
                <span className="is-low">INV REF NO {invRef.trim()} is already used.</span>
                {refHelp.free.length > 0 && <span className="muted"> SAVE will add a mark: {refHelp.free[0]}. Or pick one:</span>}
                {refHelp.free.map((f) => (
                  <button key={f} type="button" className="btn btn--small" onClick={() => setInvRef(f)}>
                    {f}
                  </button>
                ))}
              </div>
            )}

            <label htmlFor="bill-terms">TERMS</label>
            <TermsBox id="bill-terms" inputClass="input" value={terms} cash={invType === "CASH"} date={date} onChange={setTerms} />
            <label htmlFor="bill-po">P. O. Number</label>
            <input id="bill-po" className="input" value={poNumber} maxLength={30} placeholder="Optional: leave blank if none" onChange={(e) => setPoNumber(e.target.value)} />

            <label htmlFor="bill-customer" className="strong">
              CUSTOMER
            </label>
            <input
              id="bill-customer"
              ref={customerRef}
              className="input billing__wide"
              list="bill-customers"
              autoComplete="off"
              value={customer}
              maxLength={80}
              placeholder={invType === "CHARGE" ? "Customer name" : undefined}
              onFocus={(e) => {
                if (e.currentTarget.value === WALK_IN) e.currentTarget.select();
              }}
              onChange={(e) => onCustomerChange(e.target.value)}
            />

            <label htmlFor="bill-address" className="strong">
              ADDRESS
            </label>
            <input id="bill-address" className="input billing__wide" value={address} maxLength={120} onChange={(e) => setAddress(e.target.value)} />

            <label htmlFor="bill-encode" className="strong">
              Encode by:
            </label>
            <div className="billing__encode-row">
              <input id="bill-encode" className="input billing__encode" value={encoder?.username ?? ""} readOnly tabIndex={-1} aria-describedby="bill-encode-note" />
              <span id="bill-encode-note" className="billing__encode-note">
                Whoever is logged on; Log off (top right) to change it.
              </span>
            </div>

            <label htmlFor="bill-mop" className="strong">
              MODE OF PAYMENT
            </label>
            <select
              id="bill-mop"
              className="input"
              value={invType === "CASH" ? mop : ""}
              disabled={invType === "CHARGE"}
              title={invType === "CHARGE" ? "A CHARGE invoice is paid later (Payment ▸ Customer)" : undefined}
              onChange={(e) => {
                const m = e.target.value as PaymentMethod;
                setMop(m);
                if (m === "Cash") setRefNo("");
                setSaveError(null);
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
            <label htmlFor="bill-refno">{mop === "Cheque" ? "REF NO. (Cheque no.)" : "REF NO."}</label>
            <input
              id="bill-refno"
              ref={refNoRef}
              className="input"
              value={refNo}
              maxLength={60}
              disabled={invType === "CHARGE" || mop === "Cash"}
              placeholder={invType === "CASH" && mop !== "Cash" ? "Required" : undefined}
              onChange={(e) => {
                setRefNo(e.target.value);
                setSaveError(null);
              }}
            />
          </div>
          <datalist id="bill-customers">
            {customers.map((c) => (
              <option key={c.name} value={c.name}>
                {c.address || undefined}
              </option>
            ))}
          </datalist>
        </div>
      </div>

      {qtyFor && (
        <QtyBox
          product={qtyFor.product}
          {...(qtyFor.edit !== undefined && lines[qtyFor.edit]
            ? (() => {
                const l = lines[qtyFor.edit]!;
                const a = l.adjust;
                return {
                  start: {
                    qty: l.qty,
                    level: l.level,
                    override:
                      a?.overrideCents != null ? { cents: a.overrideCents, reason: a.reason ?? "", belowCostOk: a.belowCostOk ?? false, newRetail: a.newRetailPrice ?? false, newCostCents: a.newCostCents ?? null } : null,
                    ...(a?.discount ? { discount: a.discount } : {}),
                  },
                };
              })()
            : {})}
          allowNewRetail={pricesAt === null}
          date={date}
          mayEditPrices={pricesAt === null && encoder?.level !== "cashier"}
          onPriceSaved={(field, cents) => priceSaved(qtyFor.product.id, field, cents)}
          onAccept={accept}
          onCancel={() => {
            setQtyFor(null);
            searchRef.current?.focus();
          }}
        />
      )}

      {asking === "save" && (
        <Modal title="Billing" onClose={() => setAsking(null)}>
          <p>Are you sure all detail are correct and final?</p>
          <p className={date === today() ? "billing__askdate" : "billing__askdate is-past"}>
            This is for Date: <strong>{longDate(date)}</strong>
            {date === today() ? " (today)" : " (not today)"}. If wrong, press No and adjust the Date.
          </p>
          <p className="muted">
            INV REF NO {invRef.trim()}
            {booklet?.controlNo ? ` (Booklet ${booklet.controlNo})` : ""} · {invType}
            {invType === "CASH" && ` · ${PAYMENT_LABELS[mop]}${mop !== "Cash" ? ` Ref No. ${refNo.trim()}` : ""}`}
            {invDiscCents > 0 && ` · Subtotal ${amount(subtotal)} less Discount ${amount(invDiscCents)}`} · TOTAL DUE {amount(total)}
          </p>
          {saveAs && (
            <p className="billing__askdate is-past" role="note">
              INV REF NO {invRef.trim()} is already used: this invoice is saved as <strong>{saveAs}</strong>.
            </p>
          )}
          {booklet?.outside && (
            <p className="billing__askdate is-past" role="note">
              INV REF NO {invRef.trim()} is not in any invoice booklet (Setup → Invoice Control). Check the number.
            </p>
          )}
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(null)}>
              No
            </button>
            <button className="btn btn--primary" onClick={() => void save()} autoFocus>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {asking === "close" && (
        <Modal title="Close without saving?" onClose={() => setAsking(null)}>
          <p>The {lines.length === 1 ? "item" : `${lines.length} items`} in Customer Query Details will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(null)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={onClose}>
              Close
            </button>
          </div>
        </Modal>
      )}
      {priceFor !== null && lines[priceFor] && (
        <PriceEditBox
          product={lines[priceFor]!.product}
          qty={lines[priceFor]!.qty}
          listCents={listOf(priceFor)}
          canNewRetail={lines[priceFor]!.level === "retail" && pricesAt === null}
          start={priceDraft ?? lines[priceFor]!.adjust}
          focus={priceFocus}
          onAccept={(adjust) => {
            const at = priceFor;
            setLines((ls) => ls.map((l, i) => (i === at ? withAdjust(l, adjust) : l)));
            setPriceFor(null);
            setPriceDraft(undefined);
            setSaveError(null);
          }}
          onCancel={() => {
            setPriceFor(null);
            setPriceDraft(undefined);
          }}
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
            setSaveError(null);
          }}
          onCancel={() => setInvDiscOpen(false)}
        />
      )}
      {gridEdit && (
        <GridPriceBox
          product={gridEdit.product}
          field={gridEdit.field}
          onCancel={() => setGridEdit(null)}
          onSaved={(cents) => {
            priceSaved(gridEdit.product.id, gridEdit.field, cents);
            setGridEdit(null);
          }}
        />
      )}
      {ledgerOf !== null && (
        <div className="overlay-screen" role="dialog" aria-modal="true" aria-label="Stock Movement">
          <StockMovementScreen
            store={store}
            productId={ledgerOf}
            onExit={() => {
              setLedgerOf(null);
              searchRef.current?.focus();
            }}
          />
        </div>
      )}
      {sale && (
        <ReceiptDialog
          sale={sale}
          store={store}
          title={`Saved: INV REF NO ${sale.invRef}`}
          closeLabel="Next invoice"
          onClose={() => {
            setSale(null);
            reset();
          }}
        />
      )}
    </section>
  );
}
