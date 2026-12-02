import { useEffect, useState, type FormEvent } from "react";
import { productsApi, type LumberQuote, type Product, type ProductInput } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { peso, toCents } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { ErrorBanner } from "../../components/ErrorBanner";

export const CATEGORIES = [
  "Lumber",
  "Plywood & Boards",
  "Cement & Aggregates",
  "Steel & Rebar",
  "Nails & Fasteners",
  "Plumbing",
  "Electrical",
  "Paint",
  "Roofing",
  "Tools",
  "Others",
];

type Props = { product: Product | null; units: string[]; onSaved: (p: Product) => void; onClose: () => void };

const money = (cents: number) => (cents ? (cents / 100).toFixed(2) : "");

/** Add or edit a product. Lumber is priced from its size × price per board foot. */
export function ProductForm({ product, units, onSaved, onClose }: Props) {
  const editing = product !== null;
  const [f, setF] = useState({
    sku: product?.sku ?? "",
    name: product?.name ?? "",
    category: product?.category ?? "",
    unit: product?.unit ?? "pc",
    price: money(product?.priceCents ?? 0),
    cost: money(product?.costCents ?? 0),
    reorder: String(product?.reorderLevel ?? 0),
    stock: "0",
    isLumber: product?.lumber != null,
    thickness: String(product?.lumber?.thicknessIn ?? 2),
    width: String(product?.lumber?.widthIn ?? 4),
    length: String(product?.lumber?.lengthFt ?? 10),
    rate: money(product?.lumber?.rateCents ?? 0),
  });
  const [lumberQuote, setLumberQuote] = useState<LumberQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const lumber = f.isLumber
    ? { thicknessIn: Number(f.thickness), widthIn: Number(f.width), lengthFt: Number(f.length), rateCents: toCents(f.rate) ?? 0 }
    : null;

  // Live board-foot price from Rust (same formula the save uses).
  useEffect(() => {
    if (!lumber) return setLumberQuote(null);
    let live = true;
    productsApi
      .lumberQuote(lumber)
      .then((q) => live && setLumberQuote(q))
      .catch(() => live && setLumberQuote(null));
    return () => {
      live = false;
    };
  }, [f.isLumber, f.thickness, f.width, f.length, f.rate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const input: ProductInput = {
      id: product?.id ?? null,
      sku: f.sku,
      name: f.name,
      category: f.category,
      unit: f.isLumber ? "pc" : f.unit,
      priceCents: toCents(f.price) ?? -1,
      costCents: toCents(f.cost) ?? 0,
      reorderLevel: Number(f.reorder) || 0,
      initialStock: editing ? 0 : Number(f.stock) || 0,
      lumber,
    };
    if (!f.isLumber && input.priceCents < 0) {
      setError({ kind: "invalid", message: "Enter the selling price." });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await productsApi.save(input));
    } catch (err) {
      setError(err as AppError);
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? `Edit ${product.name}` : "Add product"} onClose={onClose} locked={busy} wide>
      <form className="form" onSubmit={submit}>
        <div className="form__grid">
          <div className="field">
            <label htmlFor="p-sku">Item code</label>
            <input id="p-sku" className="input" value={f.sku} onChange={set("sku")} maxLength={32} autoFocus required />
          </div>
          <div className="field field--wide">
            <label htmlFor="p-name">Name</label>
            <input id="p-name" className="input" value={f.name} onChange={set("name")} maxLength={120} required />
          </div>
          <div className="field">
            <label htmlFor="p-cat">Category</label>
            <input id="p-cat" className="input" list="categories" value={f.category} onChange={set("category")} maxLength={40} required />
            <datalist id="categories">
              {CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
        </div>

        <label className="check">
          <input type="checkbox" checked={f.isLumber} onChange={(e) => setF({ ...f, isLumber: e.target.checked, category: e.target.checked && !f.category ? "Lumber" : f.category })} />
          <span>Lumber priced by board foot</span>
        </label>

        {f.isLumber ? (
          <div className="form__grid">
            <div className="field">
              <label htmlFor="p-t">Thickness (in)</label>
              <input id="p-t" className="input" inputMode="decimal" value={f.thickness} onChange={set("thickness")} />
            </div>
            <div className="field">
              <label htmlFor="p-w">Width (in)</label>
              <input id="p-w" className="input" inputMode="decimal" value={f.width} onChange={set("width")} />
            </div>
            <div className="field">
              <label htmlFor="p-l">Length (ft)</label>
              <input id="p-l" className="input" inputMode="decimal" value={f.length} onChange={set("length")} />
            </div>
            <div className="field">
              <label htmlFor="p-rate">Price per board foot (₱)</label>
              <input id="p-rate" className="input" inputMode="decimal" value={f.rate} onChange={set("rate")} />
            </div>
            <p className="form__hint field--wide" role="status">
              {lumberQuote
                ? `${lumberQuote.boardFeet} bd ft per piece → ${peso(lumberQuote.piecePriceCents)} per piece`
                : "Enter the size and price per board foot."}
            </p>
          </div>
        ) : (
          <div className="form__grid">
            <div className="field">
              <label htmlFor="p-unit">Sold per</label>
              <select id="p-unit" className="input" value={f.unit} onChange={set("unit")}>
                {units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="p-price">Selling price (₱, VAT incl.)</label>
              <input id="p-price" className="input" inputMode="decimal" value={f.price} onChange={set("price")} required />
            </div>
          </div>
        )}

        <div className="form__grid">
          <div className="field">
            <label htmlFor="p-cost">Cost (₱, optional)</label>
            <input id="p-cost" className="input" inputMode="decimal" value={f.cost} onChange={set("cost")} />
          </div>
          <div className="field">
            <label htmlFor="p-reorder">Warn when stock is at or below</label>
            <input id="p-reorder" className="input" inputMode="decimal" value={f.reorder} onChange={set("reorder")} />
          </div>
          {!editing && (
            <div className="field">
              <label htmlFor="p-stock">Stock on hand now</label>
              <input id="p-stock" className="input" inputMode="decimal" value={f.stock} onChange={set("stock")} />
            </div>
          )}
        </div>
        {editing && <p className="form__hint">To change the stock count, use Receive or Count in the product list.</p>}

        {error && <ErrorBanner error={error} />}

        <div className="dialog__actions">
          <span />
          <div className="dialog__buttons">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? "Saving…" : "Save product"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
