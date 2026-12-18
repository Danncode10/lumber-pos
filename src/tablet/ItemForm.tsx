import { useEffect, useState } from "react";
import type { Product, ProductInput } from "../lib/api";
import type { AppError } from "../lib/errors";
import { qty, toCents } from "../lib/format";
import { ErrorBanner } from "../components/ErrorBanner";
import { tabletApi } from "./api";

const pesos = (cents: number) => (cents ? (cents / 100).toFixed(2) : "");

/**
 * + New item / Edit item on the tablet (encoders and the admin, like Setup → Product Entry on the PC): Description,
 * Item Code (the next free one is suggested from the Category), Category, Um, Unit Price, Retail Price, Credit Price,
 * Stante, Stock on Hand (a new item) and Warn at. Prices are typed with VAT, like the shelf price. Lumber is added on
 * the PC (its board-foot price needs the lumber boxes).
 */
export function ItemForm({ item, onSaved, onClose }: { item: Product | null; onSaved: (p: Product) => void; onClose: () => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [sku, setSku] = useState(item?.sku ?? "");
  const [category, setCategory] = useState(item?.category ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "pc");
  const [cost, setCost] = useState(pesos(item?.costCents ?? 0));
  const [retail, setRetail] = useState(pesos(item?.priceCents ?? 0));
  const [credit, setCredit] = useState(pesos(item?.levels.creditCents ?? 0));
  const [location, setLocation] = useState(item?.location ?? "");
  const [stock, setStock] = useState("");
  const [warn, setWarn] = useState(item?.reorderSet ? qty(item.reorderLevel) : "");
  const [lists, setLists] = useState<{ categories: string[]; units: [string, boolean][] } | null>(null);
  const [skuTyped, setSkuTyped] = useState(!!item);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  useEffect(() => {
    tabletApi
      .itemLists()
      .then(setLists)
      .catch((e: AppError) => setError(e));
  }, []);
  // A new item: suggest the next free code of its category until staff type their own.
  useEffect(() => {
    if (skuTyped) return;
    let live = true;
    tabletApi
      .itemCode(category)
      .then((c) => live && setSku(c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [category, skuTyped]);

  const retailCents = toCents(retail);
  const costCents = toCents(cost || "0");
  const creditCents = toCents(credit || "0");
  const warnAt = warn.trim() === "" ? null : Number(warn);
  const startStock = stock.trim() === "" ? 0 : Number(stock);
  const missing = !name.trim()
    ? "Type the Description."
    : !sku.trim()
      ? "Type the Item Code."
      : retailCents === null || retailCents <= 0
        ? "Type the Retail Price."
        : costCents === null || creditCents === null
          ? "Check the prices: numbers only."
          : warnAt !== null && !(warnAt >= 0)
            ? "Warn at: a number, or leave it empty (NaN)."
            : !(startStock >= 0)
              ? "Stock on Hand: a number, 0 or more."
              : null;

  const save = () => {
    if (missing || retailCents === null) return;
    const input: ProductInput = {
      id: item?.id ?? null,
      sku: sku.trim().toUpperCase(),
      name: name.trim().toUpperCase(),
      category: category.trim(),
      unit,
      priceCents: retailCents,
      priceIncludesVat: true,
      costCents: costCents ?? 0,
      reorderLevel: warnAt,
      initialStock: item ? 0 : startStock,
      stockCount: null,
      lumber: null,
      levels: { creditCents: creditCents ?? 0, priceACents: item?.levels.priceACents ?? 0, priceBCents: item?.levels.priceBCents ?? 0 },
      location: location.trim().toUpperCase(),
    };
    setBusy(true);
    setError(null);
    tabletApi
      .saveItem(input)
      .then(onSaved)
      .catch((e: AppError) => setError(e))
      .finally(() => setBusy(false));
  };

  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label={item ? `Edit ${item.name}` : "New item"} onClick={busy ? undefined : onClose}>
      <form
        className="tpanel tpicker titemform"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="tpanel__head">
          <h2>{item ? "Edit item" : "New item"}</h2>
          <button type="button" className="tbtn tbtn--ghost" disabled={busy} onClick={onClose}>
            Close
          </button>
        </div>
        <div className="tpicker__list tform">
          <label className="tfield">
            <span>Description</span>
            <input value={name} maxLength={120} autoCapitalize="characters" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="tform__two">
            <label className="tfield">
              <span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">None</option>
                {lists?.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="tfield">
              <span>Item Code</span>
              <input value={sku} maxLength={30} autoCapitalize="characters" onChange={(e) => (setSku(e.target.value), setSkuTyped(true))} />
            </label>
          </div>
          <div className="tform__two">
            <label className="tfield">
              <span>Um</span>
              <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                {(lists?.units ?? [[unit, false]]).map(([u]) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
            <label className="tfield">
              <span>Stante</span>
              <input value={location} maxLength={30} autoCapitalize="characters" onChange={(e) => setLocation(e.target.value)} />
            </label>
          </div>
          <div className="tform__two">
            <label className="tfield">
              <span>Unit Price (cost)</span>
              <input inputMode="decimal" value={cost} placeholder="0.00" onChange={(e) => setCost(e.target.value)} />
            </label>
            <label className="tfield">
              <span>Retail Price</span>
              <input inputMode="decimal" value={retail} placeholder="0.00" onChange={(e) => setRetail(e.target.value)} />
            </label>
          </div>
          <div className="tform__two">
            <label className="tfield">
              <span>Credit Price</span>
              <input inputMode="decimal" value={credit} placeholder="Optional" onChange={(e) => setCredit(e.target.value)} />
            </label>
            <label className="tfield">
              <span>Warn at</span>
              <input inputMode="decimal" value={warn} placeholder="NaN (not set)" onChange={(e) => setWarn(e.target.value)} />
            </label>
          </div>
          {!item && (
            <label className="tfield">
              <span>Stock on Hand now</span>
              <input inputMode="decimal" value={stock} placeholder="0" onChange={(e) => setStock(e.target.value)} />
            </label>
          )}
          <p className="tmuted">Prices with VAT, as on the shelf. {item ? "To change the Stock on Hand, use Save count." : ""}</p>
        </div>
        {error && <ErrorBanner error={error} />}
        {missing && <p className="tmuted">{missing}</p>}
        <div className="tactions">
          <button type="submit" className="tbtn tbtn--primary tbtn--wide" disabled={missing !== null || busy}>
            {busy ? "Saving…" : item ? "Save changes" : "Add item"}
          </button>
        </div>
      </form>
    </div>
  );
}
