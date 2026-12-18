import { useEffect, useState, type FormEvent } from "react";
import { categoriesApi, pricesApi, productsApi, type LumberQuote, type PriceSplit, type Product, type ProductInput, type SimilarItem } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { peso, toCents } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";

/** Select value that opens the "new category" box instead of picking a category. */
const NEW_CATEGORY = "__new__";

/** Board-foot pricing is offered for sawn lumber (2x2, 2x3, 2x4…): any category with the word "lumber" in its name,
 *  because stores split it ("GOOD LUMBER", "COCO LUMBER"). */
const isLumberCategory = (category: string) => /\blumber\b/i.test(category);

/** The boxes that can be wrong, top to bottom, with their ids: Save puts the cursor in the first one. */
const BOXES = { category: "p-cat", sku: "p-sku", name: "p-name", unit: "p-unit", price: "p-price", credit: "p-credit", priceA: "p-pa", priceB: "p-pb", cost: "p-cost", stock: "p-stock", reorder: "p-reorder" } as const;
type Box = keyof typeof BOXES;

type Props = {
  product: Product | null;
  units: string[];
  /** A new item added from another screen: the description typed there, and a line about the stock. */
  startName?: string;
  note?: string;
  onSaved: (p: Product) => void;
  onClose: () => void;
};

const money = (cents: number) => (cents ? (cents / 100).toFixed(2) : "");
/** An optional price box: empty = not set (0); something that isn't an amount = -1 (refused before saving). */
const level = (text: string) => (text.trim() === "" ? 0 : (toCents(text) ?? -1));

/**
 * Add or edit a product. Lumber is priced from its size × price per board foot. Category, Stock Code, Description, Um,
 * Cash Price and Unit Price can't be left empty (the user, 2026-12-15; Rust checks again): Save says so under each box.
 */
export function ProductForm({ product, units, startName = "", note, onSaved, onClose }: Props) {
  const editing = product !== null;
  const [f, setF] = useState({
    sku: product?.sku ?? "",
    name: product?.name ?? startName,
    category: product?.category ?? "",
    // A new one starts empty, so nobody saves a bag of cement as "pc" by not looking.
    unit: product?.unit ?? "",
    // A new product starts with empty boxes (no 0 to erase first).
    price: product?.lumber ? "" : money(product?.typedPriceCents ?? 0),
    // The store is VAT-registered: a new item always starts ticked, whatever the last one was (the user, 2026-12-15).
    priceHasVat: product?.priceHasVat ?? true,
    cost: money(product?.costCents ?? 0),
    // NaN (not set yet): the box starts empty, and stays NaN until a number is typed.
    reorder: product?.reorderSet ? String(product.reorderLevel) : "",
    // NaN (not counted yet): the box starts empty, so only a typed count is saved.
    stock: product ? (product.stockCounted ? String(Number(product.stock.toFixed(3))) : "") : "",
    isLumber: product?.lumber != null,
    thickness: product?.lumber ? String(product.lumber.thicknessIn) : "",
    width: product?.lumber ? String(product.lumber.widthIn) : "",
    length: product?.lumber ? String(product.lumber.lengthFt) : "",
    rate: product?.lumber ? money(product.typedPriceCents) : "",
    credit: money(product?.typedLevels.creditCents ?? 0),
    priceA: money(product?.typedLevels.priceACents ?? 0),
    priceB: money(product?.typedLevels.priceBCents ?? 0),
    location: product?.location ?? "",
  });
  const [locations, setLocations] = useState<string[]>([]);
  const [split, setSplit] = useState<PriceSplit | null>(null);
  const [lumberQuote, setLumberQuote] = useState<LumberQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  /** What is wrong, under its box. */
  const [wrong, setWrong] = useState<Partial<Record<Box, string>>>({});
  const [categories, setCategories] = useState<string[] | null>(null);
  const [categoriesError, setCategoriesError] = useState<AppError | null>(null);
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [helperBusy, setHelperBusy] = useState(false);
  /** The last code Generate made: if the code is still that, a new category makes a new one. */
  const [generated, setGenerated] = useState<string | null>(null);
  /** Items whose description looks like this one ("same item?" hint, owner's request). */
  const [similar, setSimilar] = useState<SimilarItem[]>([]);
  const fixed = (k: string) => setWrong((prev) => (k in prev ? { ...prev, [k]: undefined } : prev));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF({ ...f, [k]: e.target.value });
    fixed(k);
  };
  /** The parts of an input that tie it to its message. */
  const says = (k: Box) => ({ id: BOXES[k], "aria-invalid": Boolean(wrong[k]), "aria-describedby": noteId(BOXES[k]) });

  const loadCategories = async () => {
    setCategoriesError(null);
    try {
      setCategories(await categoriesApi.list());
    } catch (err) {
      setCategoriesError(err as AppError);
    }
  };

  // Hint only (a failure shows nothing). Editing: only once the description was changed.
  useEffect(() => {
    const name = f.name.trim();
    if (name.length < 3 || (product && name === product.name.trim())) {
      setSimilar([]);
      return;
    }
    const t = setTimeout(() => {
      pricesApi
        .similar(name, product?.id ?? null)
        .then(setSimilar)
        .catch(() => setSimilar([]));
    }, 300);
    return () => clearTimeout(t);
  }, [f.name, product]);

  useEffect(() => {
    void loadCategories();
    // Suggestions only: a failure just means no list.
    productsApi.locations().then(setLocations).catch(() => {});
  }, []);

  // A product's category is always in the list (saving adds it), but keep it visible even if the list is stale.
  const categoryOptions = categories && f.category && !categories.some((c) => c.toLowerCase() === f.category.toLowerCase()) ? [...categories, f.category] : (categories ?? []);

  const generateSku = async (category = f.category) => {
    setHelperBusy(true);
    setError(null);
    try {
      const sku = await productsApi.suggestSku(category);
      if (!sku) return;
      setGenerated(sku);
      fixed("sku");
      setF((prev) => ({ ...prev, sku }));
    } catch (err) {
      setError(err as AppError);
    } finally {
      setHelperBusy(false);
    }
  };

  /** Pick a category. Lumber turns on board-foot pricing (new products); other categories turn it off.
   *  A new product gets a free code for the category, as the old system did (a typed code is kept). */
  const chooseCategory = (category: string) => {
    fixed("category");
    setF((prev) => ({ ...prev, category, isLumber: isLumberCategory(category) ? prev.isLumber || !editing : false }));
    if ((generated !== null && f.sku === generated) || (!editing && f.sku.trim() === "")) void generateSku(category);
  };

  const addCategory = async () => {
    if (newCategory === null) return;
    setHelperBusy(true);
    setError(null);
    try {
      const name = await categoriesApi.add(newCategory);
      setCategories((prev) => (prev && !prev.includes(name) ? [...prev, name].sort((a, b) => a.localeCompare(b)) : prev));
      chooseCategory(name);
      setNewCategory(null);
    } catch (err) {
      setError(err as AppError);
    } finally {
      setHelperBusy(false);
    }
  };

  const lumber = f.isLumber
    ? { thicknessIn: Number(f.thickness), widthIn: Number(f.width), lengthFt: Number(f.length), rateCents: toCents(f.rate) ?? 0 }
    : null;

  // Live board-foot price from Rust (same formula the save uses).
  useEffect(() => {
    if (!lumber) return setLumberQuote(null);
    let live = true;
    productsApi
      .lumberQuote(lumber, f.priceHasVat)
      .then((q) => live && setLumberQuote(q))
      .catch(() => live && setLumberQuote(null));
    return () => {
      live = false;
    };
  }, [f.isLumber, f.thickness, f.width, f.length, f.rate, f.priceHasVat]);

  // Live "customers pay" preview for a price typed with or without VAT (Rust does the VAT math).
  useEffect(() => {
    const cents = toCents(f.price);
    if (f.isLumber || cents === null || cents <= 0) return setSplit(null);
    let live = true;
    productsApi
      .pricePreview(cents, f.priceHasVat)
      .then((s) => live && setSplit(s))
      .catch(() => live && setSplit(null));
    return () => {
      live = false;
    };
  }, [f.isLumber, f.price, f.priceHasVat]);

  const um = f.isLumber ? "pc" : f.unit;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // A new product with the stock box left empty starts at 0.
    const stockText = !editing && f.stock.trim() === "" ? "0" : f.stock;
    const stockNumber = Number(stockText.replace(/,/g, ""));
    const input: ProductInput = {
      id: product?.id ?? null,
      sku: f.sku,
      name: f.name,
      category: f.category,
      unit: um,
      priceCents: toCents(f.price) ?? -1,
      priceIncludesVat: f.priceHasVat,
      costCents: toCents(f.cost) ?? 0,
      reorderLevel: f.reorder.trim() === "" ? null : Number(f.reorder),
      initialStock: editing ? 0 : stockNumber || 0,
      // Editing: only send the stock when it changed, so a plain edit never logs a count.
      stockCount: editing && (product.stockCounted ? stockNumber !== product.stock : f.stock.trim() !== "") ? stockNumber : null,
      lumber,
      levels: { creditCents: level(f.credit), priceACents: level(f.priceA), priceBCents: level(f.priceB) },
      location: f.location,
    };
    // A NaN item (not counted yet) may stay blank: only a typed count is saved.
    const stillNaN = product !== null && !product.stockCounted && stockText.trim() === "";
    const orEmpty = (name: string) => `${name} must be a peso amount, or left empty.`;
    const found: Partial<Record<Box, string>> = {
      ...(newCategory !== null ? { category: "Add the new category first, or press Cancel next to it." } : !f.category && { category: "Choose a category." }),
      ...(!f.sku.trim() && { sku: "Type the Stock Code, or press Generate." }),
      ...(!f.name.trim() && { name: "Type the Description." }),
      ...(!f.isLumber && !f.unit && { unit: "Choose the Um." }),
      ...(!f.isLumber && input.priceCents < 0 && { price: "Type the Cash Price." }),
      ...(input.levels.creditCents < 0 && { credit: orEmpty("Credit") }),
      ...(input.levels.priceACents < 0 && { priceA: orEmpty("Price A") }),
      ...(input.levels.priceBCents < 0 && { priceB: orEmpty("Price B") }),
      ...(input.costCents <= 0 && { cost: "Type the Unit Price: what one costs the store." }),
      ...(input.reorderLevel !== null && (!Number.isFinite(input.reorderLevel) || input.reorderLevel < 0) && { reorder: "Type a number (0 or more), or leave it empty." }),
      ...(!stillNaN && (stockText.trim() === "" || !Number.isFinite(stockNumber) || stockNumber < 0) && { stock: "Type the stock on hand (0 or more)." }),
    };
    setWrong(found);
    const first = (Object.keys(BOXES) as Box[]).find((k) => found[k]);
    if (first) {
      setError(null);
      document.getElementById(first === "category" && newCategory !== null ? "p-newcat" : BOXES[first])?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await productsApi.save(input);
      onSaved(saved);
    } catch (err) {
      setError(err as AppError);
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? `Edit ${product.name}` : "New Item"} onClose={onClose} locked={busy} wide>
      <form className="form" onSubmit={submit} noValidate>
        {note && <p className="banner">{note}</p>}
        <div className="form__grid form__grid--2">
          <div className="field">
            <label htmlFor={newCategory === null ? "p-cat" : "p-newcat"}>{newCategory === null ? "Category" : "New category name"}</label>
            {newCategory === null ? (
              <select
                {...says("category")}
                autoFocus={!editing}
                className="input"
                value={f.category}
                disabled={categories === null}
                onChange={(e) => (e.target.value === NEW_CATEGORY ? setNewCategory("") : chooseCategory(e.target.value))}
              >
                <option value="" disabled>
                  {categories === null ? "Loading…" : "Choose a category"}
                </option>
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value={NEW_CATEGORY}>+ Add new category…</option>
              </select>
            ) : (
              <div className="row">
                <input
                  id="p-newcat"
                  className="input"
                  value={newCategory}
                  maxLength={40}
                  placeholder="e.g. Glass & Aluminum"
                  autoFocus
                  onChange={(e) => setNewCategory(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter adds the category instead of saving the whole product.
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void addCategory();
                    }
                  }}
                />
                <button type="button" className="btn" onClick={() => void addCategory()} disabled={busy || helperBusy || !newCategory.trim()}>
                  Add category
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setNewCategory(null)} disabled={helperBusy}>
                  Cancel
                </button>
              </div>
            )}
            {wrong.category && (
              <p id={noteId(BOXES.category)} className="field__error" role="alert">
                {wrong.category}
              </p>
            )}
            {categoriesError && <ErrorBanner error={categoriesError} onRetry={loadCategories} />}
          </div>
          <Field id={BOXES.sku} label="Stock Code" error={wrong.sku}>
            <div className="row">
              <input {...says("sku")} className="input" value={f.sku} onChange={set("sku")} maxLength={32} placeholder="From the category" />
              <button type="button" className="btn" onClick={() => void generateSku()} disabled={busy || helperBusy} title="Make a free code from the category">
                Generate
              </button>
            </div>
          </Field>
          <div className="field field--wide">
            <label htmlFor="p-name">Description</label>
            <input {...says("name")} className="input" value={f.name} onChange={set("name")} maxLength={120} aria-describedby={`${noteId(BOXES.name)}${similar.length ? " p-same" : ""}`} />
            {wrong.name && (
              <p id={noteId(BOXES.name)} className="field__error" role="alert">
                {wrong.name}
              </p>
            )}
            {similar.length > 0 && (
              <div id="p-same" className="samehint" role="note">
                <strong>Same item? {similar.length === 1 ? "This item looks the same:" : "These items look the same:"}</strong>
                <ul>
                  {similar.map((s) => (
                    <li key={s.id}>
                      {s.name} ({s.sku}) · Cash Price {peso(s.priceCents)}
                    </li>
                  ))}
                </ul>
                <span>To change its price, edit that item instead: old sales keep the price they were sold at, and Price history keeps the old price.</span>
              </div>
            )}
          </div>
        </div>

        {(isLumberCategory(f.category) || f.isLumber) && (
          <label className="check">
            <input type="checkbox" checked={f.isLumber} onChange={(e) => setF({ ...f, isLumber: e.target.checked })} />
            <span>Price by board foot (enter the size and the price per board foot)</span>
          </label>
        )}

        {f.isLumber ? (
          <div className="form__grid">
            <div className="field">
              <label htmlFor="p-t">Thickness (in)</label>
              <input id="p-t" className="input" inputMode="decimal" value={f.thickness} onChange={set("thickness")} placeholder="e.g. 2" />
            </div>
            <div className="field">
              <label htmlFor="p-w">Width (in)</label>
              <input id="p-w" className="input" inputMode="decimal" value={f.width} onChange={set("width")} placeholder="e.g. 4" />
            </div>
            <div className="field">
              <label htmlFor="p-l">Length (ft)</label>
              <input id="p-l" className="input" inputMode="decimal" value={f.length} onChange={set("length")} placeholder="e.g. 10" />
            </div>
            <div className="field">
              <label htmlFor="p-rate">Cash Price per board foot (₱)</label>
              <input id="p-rate" className="input" inputMode="decimal" value={f.rate} onChange={set("rate")} placeholder="e.g. 55.00" />
            </div>
            <VatCheck checked={f.priceHasVat} onChange={(v) => setF({ ...f, priceHasVat: v })} />
            <p className="form__hint field--wide" role="status">
              {lumberQuote
                ? `${lumberQuote.boardFeet} bd ft per piece × ${peso(lumber?.rateCents ?? 0)}${f.priceHasVat ? "" : " + 12% VAT"} → sells for ${peso(lumberQuote.piecePriceCents)} per piece (VAT included)`
                : "Board feet = thickness (in) × width (in) × length (ft) ÷ 12. Enter the size and your selling price per board foot; the piece price is worked out for you."}
            </p>
          </div>
        ) : (
          <div className="form__grid">
            <Field id={BOXES.unit} label="Um (sold per)" error={wrong.unit}>
              <select {...says("unit")} className="input" value={f.unit} onChange={set("unit")}>
                <option value="" disabled>
                  Choose the Um
                </option>
                {units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </Field>
            <Field id={BOXES.price} label="Cash Price (₱)" error={wrong.price}>
              <input {...says("price")} className="input" inputMode="decimal" value={f.price} onChange={set("price")} placeholder="e.g. 265.00" />
            </Field>
            <VatCheck checked={f.priceHasVat} onChange={(v) => setF({ ...f, priceHasVat: v })} />
            <p className="form__hint field--wide" role="status">
              {split
                ? f.priceHasVat
                  ? `Customers pay ${peso(split.shelfCents)} (${peso(split.vatableCents)} + ${peso(split.vatCents)} VAT inside).`
                  : `12% VAT is added: customers pay ${peso(split.shelfCents)} (${peso(split.vatableCents)} + ${peso(split.vatCents)} VAT).`
                : f.priceHasVat
                  ? "Type the price customers pay, with VAT in it."
                  : "Type the price before VAT; 12% is added for you."}
            </p>
          </div>
        )}

        <fieldset className="form__group">
          <legend>Other prices (optional{f.isLumber ? ", per piece" : ""})</legend>
          <div className="form__grid form__grid--3">
            <Field id={BOXES.credit} label="Credit (₱)" error={wrong.credit}>
              <input {...says("credit")} className="input" inputMode="decimal" value={f.credit} onChange={set("credit")} />
            </Field>
            <Field id={BOXES.priceA} label="Price A (₱)" error={wrong.priceA}>
              <input {...says("priceA")} className="input" inputMode="decimal" value={f.priceA} onChange={set("priceA")} />
            </Field>
            <Field id={BOXES.priceB} label="Price B (₱)" error={wrong.priceB}>
              <input {...says("priceB")} className="input" inputMode="decimal" value={f.priceB} onChange={set("priceB")} />
            </Field>
          </div>
          <p className="form__hint">
            Typed {f.priceHasVat ? "with" : "before"} VAT, like the Cash Price. When selling, Credit is the price for Terms 30 Days and Price A for Terms 60 Days. Price B (wholesale) is only kept here.
          </p>
        </fieldset>

        <div className="form__grid form__grid--2">
          <Field id={BOXES.cost} label={`Unit Price (cost${um ? ` per ${um}` : ""}, ₱)`} error={wrong.cost}>
            <input {...says("cost")} className="input" inputMode="decimal" value={f.cost} onChange={set("cost")} />
          </Field>
          <div className="field">
            <label htmlFor="p-loc">Stante Location</label>
            <input id="p-loc" className="input" list="p-loc-list" value={f.location} onChange={set("location")} maxLength={40} placeholder="e.g. FRONT001" />
            <datalist id="p-loc-list">
              {locations.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </div>
          <Field
            id={BOXES.stock}
            label={`Stock on Hand${um ? ` (${um})` : ""}`}
            error={wrong.stock}
            hint={editing && !product.stockCounted && "Not counted yet. Count it in the shop and type the number: it is saved as a count."}
          >
            <input {...says("stock")} className="input" inputMode="decimal" value={f.stock} onChange={set("stock")} placeholder={editing && !product.stockCounted ? "NaN: type the count" : "0"} />
          </Field>
          <Field
            id={BOXES.reorder}
            label={`Warn when stock is at or below${um ? ` (${um})` : ""}`}
            error={wrong.reorder}
            hint={f.reorder.trim() === "" ? "Empty = NaN: not set yet, no warning. Type 0 to never warn." : "Home lists it under Low on stock when it gets this low."}
          >
            <input {...says("reorder")} className="input" inputMode="decimal" value={f.reorder} onChange={set("reorder")} placeholder="NaN: type a number" />
          </Field>
        </div>
        {editing && (
          <p className="form__hint">
            Type the stock you counted; it is recorded as a stock count. When a delivery arrives, use Add stock instead.
          </p>
        )}

        {error && <ErrorBanner error={error} />}

        <div className="dialog__actions">
          <span />
          <div className="dialog__buttons">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

/** "Price includes VAT" under the selling price. Unticked: the price is typed before VAT. */
function VatCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check field--wide">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>Price includes VAT (12%)</span>
    </label>
  );
}
