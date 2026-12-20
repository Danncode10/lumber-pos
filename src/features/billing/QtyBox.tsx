import { useEffect, useState, type KeyboardEvent } from "react";
import { itemTermsApi, type Discount, type ItemTerms, type PriceLevel, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED_HINT, toCents } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { Icon } from "../../components/Icon";
import { MAX_TERMS_DAYS, addDays, daysBetween } from "../../lib/terms";
import { PriceHistoryDialog } from "../products/PriceHistoryDialog";
import { amount } from "./format";
import { GridPriceBox } from "./GridPriceBox";
import { lineMath, parseDisc, parseQty } from "./lineMath";

/** "Select Price" in the old Qty box, in its order. Whole Sale is hidden there too. */
export const PRICE_CHOICES: { level: PriceLevel; label: string; cents: (p: Product) => number }[] = [
  { level: "retail", label: "Retail Price", cents: (p) => p.priceCents },
  { level: "terms30", label: "Terms 30 Days", cents: (p) => p.levels.creditCents },
  { level: "terms60", label: "Terms 60 Days", cents: (p) => p.levels.priceACents },
];

/** Days to pay of a price choice, and which saved price its pencil changes. */
const TERMS_OF: Partial<Record<PriceLevel, { days: number; field: "credit" | "priceA" }>> = {
  terms30: { days: 30, field: "credit" },
  terms60: { days: 60, field: "priceA" },
};
/** The reason saved with an "Other terms" price; it also tells the box to open that choice again. */
const otherReason = (days: number) => `Terms ${days} days`;
const otherDays = (reason: string | undefined) => /^Terms (\d+) days$/.exec(reason ?? "")?.[1] ?? "";
const dueDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });

export const priceOf = (p: Product, level: PriceLevel) =>
  level === "wholesale" ? p.levels.priceBCents : (PRICE_CHOICES.find((c) => c.level === level)?.cents(p) ?? p.priceCents);

/**
 * Override chosen in the Qty box: the price to charge, why, and the "below cost" tick. `newRetail`:
 * the price is the item's new Retail Price (saved into Product Entry on SAVE; no reason needed).
 */
export type QtyOverride = { cents: number; reason: string; belowCostOk: boolean; newRetail: boolean; newCostCents: number | null };

type Props = {
  product: Product;
  /** Adjust Retail Price: the line's current quantity, price choice, override and discount. */
  start?: { qty: number; level: PriceLevel; override?: QtyOverride | null; discount?: Discount };
  /** False with an earlier Date: a new Retail Price is set on today's invoices only. */
  allowNewRetail?: boolean;
  /** The invoice's Date: due dates count from it. */
  date: string;
  /** The pencils on Terms 30 / 60 Days (encoders and the admin, today's prices only). */
  mayEditPrices?: boolean;
  onPriceSaved?: (field: "credit" | "priceA", cents: number) => void;
  /** `termsDays`: a terms price was picked, so the invoice is CHARGE with these days to pay. `discount`: the Discount box; `belowCostOk`: the encoder ticked "sell below the Unit Price (cost)". */
  onAccept: (qty: number, level: PriceLevel, override: QtyOverride | null, more: { discount: Discount; belowCostOk: boolean; termsDays: number | null }) => void;
  onCancel: () => void;
  /** Compact tablet layout: show Qty, Unit, Price, Total and Accept; hide Discount, Select Price and Price history behind "More options". */
  simple?: boolean;
};

const money = (cents: number) => (cents / 100).toFixed(2);
const discText = (d: Discount | undefined) => (!d || d.kind === "none" ? "" : d.kind === "percent" ? String(d.value) : money(d.value));
const REASON_EXAMPLES = ["New price", "Suki", "Damaged", "Bulk order"] as const;

/**
 * The old Qty box (Container2): Description, Qty, Select Price, Price, Total, Accept / Cancel.
 * Override (in theirs only for a supervisor): typing in Price (or picking Override) charges another
 * price, with a reason; below the
 * Unit Price (cost) asks for a tick. The database checks it all again on SAVE.
 */
/** ↓ / ↑ move between the typing boxes of the window (Qty → Price → Discount ...), like Tab; Enter still accepts. */
function arrowBetweenBoxes(e: KeyboardEvent<HTMLFormElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const here = e.target as HTMLElement;
  if (here.tagName !== "INPUT" || ["radio", "checkbox", "button"].includes((here as HTMLInputElement).type)) return;
  const boxes = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement>("input:not([readonly]):not([disabled]):not([tabindex='-1'])")).filter(
    (b) => !["radio", "checkbox", "button", "hidden"].includes(b.type),
  );
  const at = boxes.indexOf(here as HTMLInputElement);
  const next = boxes[at + (e.key === "ArrowDown" ? 1 : -1)];
  if (at < 0 || !next) return;
  e.preventDefault();
  next.focus();
  next.select();
}

export function QtyBox({ product, start, allowNewRetail = true, date, mayEditPrices = false, onPriceSaved, onAccept, onCancel, simple = false }: Props) {
  // Most sales are one of something (their delivery receipts): Qty starts at 1, selected, so typing replaces it.
  const [qtyText, setQtyText] = useState(start ? String(start.qty) : "1");
  const [level, setLevel] = useState<PriceLevel>(start?.level ?? "retail");
  /** Other terms: any number of days (or a due date) at a typed price. */
  const [other, setOther] = useState(otherDays(start?.override?.reason) !== "");
  const [daysText, setDaysText] = useState(otherDays(start?.override?.reason));
  /** The terms prices saved for this item, and the boxes to type one in: a new one (from null) or a saved one's change. */
  const [saved, setSaved] = useState<ItemTerms[]>([]);
  const [editing, setEditing] = useState<{ from: number | null } | null>(other ? { from: null } : null);
  const [busy, setBusy] = useState(false);
  const [pricing, setPricing] = useState<{ level: PriceLevel; field: "credit" | "priceA"; label: string } | null>(null);
  const [override, setOverride] = useState(Boolean(start?.override) && !other);
  const [priceText, setPriceText] = useState(money(start?.override?.cents ?? priceOf(product, start?.level ?? "retail")));
  const [reason, setReason] = useState(start?.override?.reason ?? "");
  const [belowOk, setBelowOk] = useState(start?.override?.belowCostOk ?? false);
  const [discKind, setDiscKind] = useState<"amount" | "percent">(start?.discount?.kind === "percent" ? "percent" : "amount");
  const [discInput, setDiscInput] = useState(discText(start?.discount));
  const [costText, setCostText] = useState(money(start?.override?.newCostCents ?? product.costCents));
  const [newRetail, setNewRetail] = useState(allowNewRetail && (start?.override?.newRetail ?? false));
  /** Price history open on top (what was typed here stays). */
  const [history, setHistory] = useState(false);
  /** Simple (tablet) mode: reveal Discount, Select Price and Price history when needed or tapped. */
  const [showMore, setShowMore] = useState(() =>
    Boolean(start && (start.level !== "retail" || start.override != null || (start.discount != null && start.discount.kind !== "none"))),
  );
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [qtyText, level, override, priceText, reason, belowOk, newRetail, discKind, discInput, costText, other, daysText]);

  useEffect(() => {
    let live = true;
    itemTermsApi
      .list(product.id)
      .then((list) => {
        if (!live) return;
        setSaved(list);
        // Adjusting a line sold at a saved terms price: show that one picked, not the boxes.
        const was = start?.override;
        if (was && list.some((t) => String(t.days) === otherDays(was.reason) && t.priceCents === was.cents)) setEditing(null);
      })
      .catch((e) => live && setError((e as AppError).message));
    return () => {
      live = false;
    };
  }, [product.id]);

  const q = parseQty(qtyText);
  // A new Retail Price replaces the Retail Price, so it is compared with (and saved as) that price.
  const listCents = priceOf(product, other || (override && newRetail) ? "retail" : level);
  const typed = toCents(priceText);
  const typing = override || other;
  const days = /^\d+$/.test(daysText.trim()) && Number(daysText) >= 1 && Number(daysText) <= MAX_TERMS_DAYS ? Number(daysText) : null;
  const termsDays = other ? days : override ? null : (TERMS_OF[level]?.days ?? null);
  const price = typing ? (typed ?? 0) : listCents;
  const changed = typing && typed !== null && typed !== listCents;
  const disc = parseDisc(discInput, discKind === "percent");
  // With a New Retail Price the Unit Price (cost) can change too; the line is costed at it.
  const typedCost = toCents(costText);
  const newCost = override && newRetail && typedCost !== null && typedCost !== product.costCents ? typedCost : null;
  const math = lineMath(price, q ?? 0, disc ?? undefined, newCost ?? product.costCents, changed);

  const pickSaved = (t: ItemTerms) => {
    setOther(true);
    setOverride(false);
    setNewRetail(false);
    setDaysText(String(t.days));
    setPriceText(money(t.priceCents));
  };

  const fail = (msg: string, reveal = false) => {
    if (simple && reveal) setShowMore(true);
    setError(msg);
  };

  /** Keep the typed terms price for this item's next sales. False: something is missing or it wasn't saved. */
  const saveTerms = async (): Promise<boolean> => {
    if (days === null) return (fail(`Type how many days to pay (1 to ${MAX_TERMS_DAYS}), or pick the due date.`, true), false);
    if (typed === null || typed <= 0) return (fail("Type the price to charge (above 0).", true), false);
    if (days === 30 || days === 60) return (fail(`For ${days} days, use Terms ${days} Days above and its price button.`, true), false);
    setBusy(true);
    try {
      setSaved(await itemTermsApi.save(product.id, editing?.from ?? null, days, typed));
      setEditing(null);
      return true;
    } catch (e) {
      fail((e as AppError).message, true);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const removeTerms = async (from: number) => {
    setBusy(true);
    try {
      setSaved(await itemTermsApi.remove(product.id, from));
      setEditing(null);
      setOther(false);
      setLevel("retail");
    } catch (e) {
      fail((e as AppError).message, true);
    } finally {
      setBusy(false);
    }
  };

  const accept = async () => {
    if (busy) return;
    if (q === null) return fail("Type the Qty.");
    if (disc === null) return fail(discKind === "percent" ? "Discount: a whole percent from 1 to 100." : "Discount: pesos (e.g. 50) or a whole percent (e.g. 5%).", true);
    if (math.off > math.gross) return fail("The discount is more than the line.", true);
    const more = { discount: disc, belowCostOk: math.belowCost && belowOk, termsDays };
    if (other) {
      if (days === null) return fail(`Type how many days to pay (1 to ${MAX_TERMS_DAYS}), or pick the due date.`, true);
      if (typed === null || typed <= 0) return fail("Type the price to charge (above 0).", true);
      if (math.belowCost && !belowOk) return fail("This sells below the Unit Price (cost). Tick the box to confirm.", true);
      if (editing && mayEditPrices && !(await saveTerms())) return;
      return onAccept(q, "retail", changed ? { cents: typed, reason: otherReason(days), belowCostOk: math.belowCost && belowOk, newRetail: false, newCostCents: null } : null, more);
    }
    if (override) {
      if (typed === null || typed <= 0) return fail("Type the price to charge (above 0).");
      if (newRetail && (typedCost === null || typedCost <= 0)) return fail("Type the Unit Price (cost) above 0.", true);
      if (changed && !newRetail && !reason.trim()) return fail("Say why the price was changed (e.g. suki, damaged, bulk).", true);
      if (math.belowCost && !belowOk) return fail("This sells below the Unit Price (cost). Tick the box to confirm.", true);
      return onAccept(
        q,
        newRetail ? "retail" : level,
        changed ? { cents: typed, reason: newRetail ? "" : reason.trim(), belowCostOk: math.belowCost && belowOk, newRetail, newCostCents: newRetail ? newCost : null } : null,
        more,
      );
    }
    if (listCents <= 0) return fail("This price is not set. Set it with the pencil, or use Other terms.", true);
    if (math.belowCost && !belowOk) return fail("This sells below the Unit Price (cost). Tick the box to confirm.", true);
    onAccept(q, level, null, more);
  };

  if (history) return <PriceHistoryDialog product={product} onClose={() => setHistory(false)} />;

  if (pricing)
    return (
      <GridPriceBox
        product={product}
        field={pricing.field}
        label={pricing.label}
        onCancel={() => setPricing(null)}
        onSaved={(cents) => {
          onPriceSaved?.(pricing.field, cents);
          setLevel(pricing.level);
          setOverride(false);
          setOther(false);
          setPricing(null);
        }}
      />
    );

  const discountField = (
    <div className="field">
      <label htmlFor="qb-disc">Discount</label>
      <div className="qtybox__disc">
        <input
          id="qb-disc"
          className="input num"
          inputMode={discKind === "percent" ? "numeric" : "decimal"}
          placeholder={discKind === "percent" ? "e.g. 5" : "e.g. 50"}
          title="Discount on this line: pesos (₱) or percent (%)"
          value={discInput}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDiscInput(e.target.value)}
        />
        <div className="qtybox__disckind" role="group" aria-label="Discount unit">
          <button
            type="button"
            className={`btn qtybox__kindbtn${discKind === "amount" ? " is-on" : ""}`}
            aria-pressed={discKind === "amount"}
            aria-label="Pesos"
            onClick={() => setDiscKind("amount")}
          >
            ₱
          </button>
          <button
            type="button"
            className={`btn qtybox__kindbtn${discKind === "percent" ? " is-on" : ""}`}
            aria-pressed={discKind === "percent"}
            aria-label="Percent"
            onClick={() => {
              setDiscKind("percent");
              setDiscInput((v) => v.replace(/%$/, ""));
            }}
          >
            %
          </button>
        </div>
      </div>
    </div>
  );

  const selectPriceFieldset = (
    <fieldset className="qtybox__prices">
      <legend>Select Price</legend>
      {PRICE_CHOICES.map((c) => (
        <label key={c.level} className="qtybox__choice">
          <input
            type="radio"
            name="qb-level"
            checked={!typing && level === c.level}
            onChange={() => {
              setLevel(c.level);
              setOverride(false);
              setOther(false);
            }}
          />
          <span>{c.label}</span>
          <span className="num qtybox__amount">
            {mayEditPrices && TERMS_OF[c.level] && (
              <button
                type="button"
                className="btn btn--ghost btn--small"
                aria-label={`${c.cents(product) > 0 ? "Change" : "Set"} the ${c.label} price`}
                onClick={() => setPricing({ level: c.level, field: TERMS_OF[c.level]!.field, label: c.label })}
              >
                {c.cents(product) > 0 ? <Icon name="pencil" size={14} /> : "Set price"}
              </button>
            )}
            {c.cents(product) > 0 ? amount(c.cents(product)) : mayEditPrices && TERMS_OF[c.level] ? null : "Not set"}
          </span>
        </label>
      ))}
      {saved.map((t) => (
        <label key={t.days} className="qtybox__choice">
          <input
            type="radio"
            name="qb-level"
            checked={other && (editing ? editing.from === t.days : days === t.days)}
            onChange={() => {
              pickSaved(t);
              setEditing(null);
            }}
          />
          <span>
            Terms {t.days} {t.days === 1 ? "Day" : "Days"}
          </span>
          <span className="num qtybox__amount">
            {mayEditPrices && (
              <button
                type="button"
                className="btn btn--ghost btn--small"
                aria-label={`Change the Terms ${t.days} Days price`}
                onClick={() => {
                  pickSaved(t);
                  setEditing({ from: t.days });
                  window.setTimeout(() => document.getElementById("qb-termsprice")?.focus(), 0);
                }}
              >
                <Icon name="pencil" size={14} />
              </button>
            )}
            {amount(t.priceCents)}
          </span>
        </label>
      ))}
      <label className="qtybox__choice">
        <input
          type="radio"
          name="qb-level"
          checked={other && editing !== null && editing.from === null}
          onChange={() => {
            setDaysText("");
            setEditing({ from: null });
            setPriceText(money(typing ? (typed ?? listCents) : listCents > 0 ? listCents : product.priceCents));
            setOther(true);
            setOverride(false);
            setNewRetail(false);
            window.setTimeout(() => document.getElementById("qb-days")?.focus(), 0);
          }}
        />
        <span>Other terms</span>
        <span className="muted">days and price</span>
      </label>
      {other && editing && (
        <div className="qtybox__terms">
          <div className="field">
            <label htmlFor="qb-days">Days to pay</label>
            <input id="qb-days" className="input num" inputMode="numeric" maxLength={3} value={daysText} onChange={(e) => setDaysText(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="qb-due">or Due date</label>
            <input
              id="qb-due"
              className="input"
              type="date"
              min={addDays(date, 1)}
              max={addDays(date, MAX_TERMS_DAYS)}
              value={days === null ? "" : addDays(date, days)}
              onChange={(e) => {
                const n = e.target.value ? daysBetween(date, e.target.value) : 0;
                if (n >= 1 && n <= MAX_TERMS_DAYS) setDaysText(String(n));
              }}
            />
          </div>
          <div className="field qtybox__termsprice">
            <label htmlFor="qb-termsprice">Price for these terms</label>
            <input
              id="qb-termsprice"
              className="input num"
              inputMode="decimal"
              value={priceText}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setPriceText(e.target.value)}
            />
          </div>
          {mayEditPrices && (
            <div className="qtybox__termsprice qtybox__termsbar">
              <button type="button" className="btn btn--small" disabled={busy} onClick={() => void saveTerms()}>
                Save price
              </button>
              {editing.from !== null && (
                <button type="button" className="btn btn--small btn--danger-quiet" disabled={busy} onClick={() => void removeTerms(editing.from!)}>
                  Remove
                </button>
              )}
              <small className="muted">Kept for this item's next sales. Accept saves it too.</small>
            </div>
          )}
        </div>
      )}
      <label className="qtybox__choice">
        <input
          type="radio"
          name="qb-level"
          checked={override}
          onChange={() => {
            setOverride(true);
            setOther(false);
            setPriceText(money(listCents));
            window.setTimeout(() => document.getElementById("qb-price")?.focus(), 0);
          }}
        />
        <span>Override</span>
        <span className="muted">type the price</span>
      </label>
      {!simple && changed && !other && allowNewRetail && (
        <div className="qtybox__kind" role="radiogroup" aria-label="What is this price?">
          <label className="check">
            <input type="radio" name="qb-kind" checked={!newRetail} onChange={() => setNewRetail(false)} />
            <span>Only this invoice (special price, discount)</span>
          </label>
          <label className="check">
            <input type="radio" name="qb-kind" checked={newRetail} onChange={() => setNewRetail(true)} />
            <span>New Retail Price of this item</span>
          </label>
          {newRetail && (
            <label className="dialog__field qtybox__reason">
              New Unit Price (cost)
              <input className="input num" inputMode="decimal" value={costText} onFocus={(e) => e.target.select()} onChange={(e) => setCostText(e.target.value)} />
            </label>
          )}
          {newRetail && <small>Saved in Product Entry and Price history when you SAVE. Old sales keep their price.</small>}
        </div>
      )}
      {!simple && changed && !other && !newRetail && (
        <label className="dialog__field qtybox__reason">
          Reason for the new price
          <input className="input" value={reason} maxLength={80} placeholder="e.g. new price, suki, damaged, bulk order" onChange={(e) => setReason(e.target.value)} />
        </label>
      )}
      {termsDays !== null && (
        <p className="qtybox__due">
          The invoice becomes CHARGE (pay later), due <strong>{dueDay(addDays(date, termsDays))}</strong>.
        </p>
      )}
    </fieldset>
  );

  const moreSummary: string[] = [];
  if (simple) {
    if (disc && disc.kind !== "none") moreSummary.push(`Discount ${disc.kind === "percent" ? `${disc.value}%` : amount(disc.value)}`);
    else if (discInput.trim()) moreSummary.push(`Discount ${discInput.trim()}`);
    if (other) moreSummary.push(days !== null ? `Terms ${days} ${days === 1 ? "Day" : "Days"}` : "Other terms");
    else if (override) moreSummary.push(newRetail ? "New Retail Price" : "Override");
    else if (level !== "retail") {
      const chosen = PRICE_CHOICES.find((c) => c.level === level)?.label;
      if (chosen) moreSummary.push(chosen);
    }
  }

  const priceField = (
    <div className="field">
      <div className="qtybox__pricehead">
        <label htmlFor="qb-price">Price</label>
        <button
          type="button"
          className="btn btn--ghost btn--small"
          aria-label="Change the price"
          title="Type another price to charge (Override)"
          onClick={() => {
            if (simple) setShowMore(true);
            const box = document.getElementById("qb-price") as HTMLInputElement | null;
            box?.focus();
            box?.select();
          }}
        >
          <Icon name="pencil" size={14} /> Change
        </button>
        {!simple && (
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setHistory(true)} title="Every price change, with a graph, and the prices it was sold at">
            <Icon name="history" size={14} /> Price history
          </button>
        )}
      </div>
      <input
        id="qb-price"
        className="input num"
        inputMode="decimal"
        value={typing ? priceText : amount(listCents)}
        title="Type another price to charge: Override is chosen for you"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          // Typing a price here picks Override (owner's request); the radio buttons put a list price back.
          setPriceText(e.target.value);
          if (!other) setOverride(true);
          else if (!editing) setEditing({ from: days });
          if (simple) setShowMore(true);
        }}
      />
    </div>
  );

  const stepQty = (delta: number) => {
    const cur = q ?? 0;
    const next = Math.max(1, Math.round((cur + delta) * 1000) / 1000);
    setQtyText(String(next));
  };

  const qtyUnitRow = (
    <div className="qtybox__qtyunit">
      <div className="field">
        <label htmlFor="qb-qty">Qty</label>
        {simple ? (
          <div className="qtybox__step">
            <button type="button" className="btn qtybox__stepbtn" aria-label="One less" disabled={(q ?? 0) <= 1} onClick={() => stepQty(-1)}>
              −
            </button>
            <input
              id="qb-qty"
              className="input num"
              inputMode="decimal"
              autoFocus
              value={qtyText}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setQtyText(e.target.value)}
            />
            <button type="button" className="btn qtybox__stepbtn" aria-label="One more" onClick={() => stepQty(1)}>
              +
            </button>
          </div>
        ) : (
          <input
            id="qb-qty"
            className="input num"
            inputMode="decimal"
            autoFocus
            value={qtyText}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setQtyText(e.target.value)}
          />
        )}
      </div>
      <div className="field">
        <label htmlFor="qb-unit">Unit</label>
        <input id="qb-unit" className="input" value={product.unit} readOnly tabIndex={-1} title="The item's Um, from Product Entry" />
      </div>
    </div>
  );

  if (simple) {
    return (
      <Modal title={product.name} onClose={onCancel}>
        <form
          className="qtybox qtybox--simple"
          noValidate
          onKeyDown={arrowBetweenBoxes}
          onSubmit={(e) => {
            e.preventDefault();
            void accept();
          }}
        >
          {!product.stockCounted && (
            <p className="banner banner--warn qtybox__nan" role="note">
              Stock on Hand is NaN. {NOT_COUNTED_HINT} You can still sell it.
            </p>
          )}
          {qtyUnitRow}
          {priceField}
          <div className="qtybox__total-row">
            <label htmlFor="qb-total">Total</label>
            <input id="qb-total" className="input num" value={amount(Math.max(0, math.net))} disabled />
          </div>
          {math.belowCost && (
            <label className="check pricebox__below qtybox__below">
              <input type="checkbox" checked={belowOk} onChange={(e) => setBelowOk(e.target.checked)} />
              <span>
                Yes, sell below the Unit Price (cost): {amount(math.net)} for {amount(math.costTotal)} worth of stock
              </span>
            </label>
          )}
          {error && (
            <p className="qtybox__error" role="alert">
              {error}
            </p>
          )}
          <div className="qtybox__actions qtybox__actions--simple">
            <button type="submit" className="btn btn--primary qtybox__accept" disabled={busy}>
              Accept
            </button>
            <button type="button" className="btn qtybox__cancel" onClick={onCancel}>
              Cancel
            </button>
          </div>
          <button
            type="button"
            className={`btn btn--ghost qtybox__more${moreSummary.length > 0 ? " is-active" : ""}`}
            aria-expanded={showMore}
            onClick={() => setShowMore((v) => !v)}
          >
            <span className="qtybox__more-label">More options{moreSummary.length > 0 ? ` · ${moreSummary.join(" · ")}` : ""}</span>
            <span className="qtybox__more-state" aria-hidden="true">
              {showMore ? "Hide" : "Show"}
            </span>
          </button>
          {showMore && (
            <div className="qtybox__extra">
              {changed && !other && (
                <div className="qtybox__override">
                  {!newRetail && (
                    <div className="field">
                      <label htmlFor="qb-reason">Reason for the new price</label>
                      <input
                        id="qb-reason"
                        className="input"
                        value={reason}
                        maxLength={80}
                        placeholder="e.g. new price, suki, damaged, bulk order"
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <div className="qtybox__chips" aria-label="Quick reasons">
                        {REASON_EXAMPLES.map((ex) => (
                          <button
                            key={ex}
                            type="button"
                            className={`btn btn--small qtybox__chip${reason.trim().toLowerCase() === ex.toLowerCase() ? " is-on" : ""}`}
                            onClick={() => setReason(ex)}
                          >
                            {ex}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {allowNewRetail && (
                    <div className="qtybox__kind" role="radiogroup" aria-label="What is this price?">
                      <label className="check">
                        <input type="radio" name="qb-kind" checked={!newRetail} onChange={() => setNewRetail(false)} />
                        <span>Only this invoice (special price, discount)</span>
                      </label>
                      <label className="check">
                        <input type="radio" name="qb-kind" checked={newRetail} onChange={() => setNewRetail(true)} />
                        <span>New Retail Price of this item</span>
                      </label>
                      {newRetail && (
                        <label className="dialog__field qtybox__reason">
                          New Unit Price (cost)
                          <input className="input num" inputMode="decimal" value={costText} onFocus={(e) => e.target.select()} onChange={(e) => setCostText(e.target.value)} />
                        </label>
                      )}
                      {newRetail && <small>Saved in Product Entry and Price history when you SAVE. Old sales keep their price.</small>}
                    </div>
                  )}
                </div>
              )}
              {discountField}
              {selectPriceFieldset}
              <button
                type="button"
                className="btn btn--ghost qtybox__history"
                onClick={() => setHistory(true)}
                title="Every price change, with a graph, and the prices it was sold at"
              >
                <Icon name="history" size={16} /> Price history
              </button>
            </div>
          )}
        </form>
      </Modal>
    );
  }

  return (
    <Modal title={product.name} onClose={onCancel}>
      <form
        className="qtybox"
        noValidate
        onKeyDown={arrowBetweenBoxes}
        onSubmit={(e) => {
          e.preventDefault();
          void accept();
        }}
      >
        <div className="qtybox__left">
          {!product.stockCounted && (
            <p className="banner banner--warn qtybox__nan" role="note">
              Stock on Hand is NaN. {NOT_COUNTED_HINT} You can still sell it.
            </p>
          )}
          {qtyUnitRow}
          {priceField}
          {discountField}
          <div className="field">
            <label htmlFor="qb-total">Total</label>
            <input id="qb-total" className="input num" value={amount(Math.max(0, math.net))} disabled />
          </div>
        </div>
        {selectPriceFieldset}
        {math.belowCost && (
          <label className="check pricebox__below qtybox__below">
            <input type="checkbox" checked={belowOk} onChange={(e) => setBelowOk(e.target.checked)} />
            <span>
              Yes, sell below the Unit Price (cost): {amount(math.net)} for {amount(math.costTotal)} worth of stock
            </span>
          </label>
        )}
        {error && (
          <p className="qtybox__error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog__actions qtybox__actions">
          <button type="submit" className="btn btn--primary" disabled={busy}>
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
