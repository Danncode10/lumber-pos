/**
 * Add an expense. A "Stock purchase" can list the products bought: search, add, type how many
 * and either the cost of one or the total cost of the line (the other is worked out in Rust).
 * Saving adds them to stock, and the amount is their total.
 */
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { STOCK_PURCHASE, expensesApi, productsApi, type Expense, type ItemsQuote, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { peso, toCents, today } from "../../lib/format";
import { Modal } from "../../components/Modal";
import { ErrorBanner } from "../../components/ErrorBanner";
import { CategoryIcon } from "../../components/CategoryIcon";

/** `by` says which box the owner typed: the cost of one, or the total for the line. */
type Line = { product: Product; qtyText: string; costText: string; totalText: string; by: "each" | "total" };

const money = (cents: number) => (cents ? (cents / 100).toFixed(2) : "");

/** The chosen day as a moment: now if it is today, else noon that day (local time). */
function spentAt(day: string): number {
  if (day === today()) return Date.now();
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12).getTime();
}

/** `initialCategory`: open with this category chosen (the Purchase Entry menu opens a Stock purchase). */
export function ExpenseForm({ onSaved, onClose, initialCategory = "" }: { onSaved: (e: Expense) => void; onClose: () => void; initialCategory?: string }) {
  const [categories, setCategories] = useState<string[] | null>(null);
  const [category, setCategory] = useState(initialCategory);
  const [day, setDay] = useState(today());
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<Product[]>([]);
  const [searching, setSearching] = useState(false);
  const [quote, setQuote] = useState<ItemsQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const loadCategories = () => {
    setError(null);
    expensesApi
      .categories()
      .then(setCategories)
      .catch((e) => setError(e as AppError));
  };
  useEffect(loadCategories, []);

  const purchase = category === STOCK_PURCHASE;

  // Product search for a stock purchase (small delay so typing stays smooth).
  useEffect(() => {
    if (!purchase || search.trim() === "") {
      setSearching(false);
      return setFound([]);
    }
    let live = true;
    setSearching(true);
    const t = window.setTimeout(() => {
      productsApi
        .list({ query: search, limit: 8 })
        .then((page) => live && setFound(page.items))
        .catch(() => live && setFound([]))
        .finally(() => live && setSearching(false));
    }, 120);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [purchase, search]);

  const items = useMemo(
    () =>
      lines.map((l) => ({
        productId: l.product.id,
        qty: Number(l.qtyText.replace(/,/g, "")),
        unitCostCents: l.by === "each" ? (toCents(l.costText) ?? -1) : 0,
        lineTotalCents: l.by === "total" ? (toCents(l.totalText) ?? -1) : null,
      })),
    [lines],
  );

  // Each line's costs and the running total, from Rust (lines not filled in yet count as 0).
  useEffect(() => {
    if (items.length === 0) return setQuote(null);
    let live = true;
    expensesApi
      .itemsTotal(items.map((i) => ({ ...i, qty: Number.isFinite(i.qty) ? i.qty : 0 })))
      .then((q) => live && setQuote(q))
      .catch(() => live && setQuote(null));
    return () => {
      live = false;
    };
  }, [items]);

  const addLine = (p: Product) => {
    if (!lines.some((l) => l.product.id === p.id)) setLines([...lines, { product: p, qtyText: "", costText: money(p.costCents), totalText: "", by: "each" }]);
    setSearch("");
    setFound([]);
  };
  const setLine = (id: number, patch: Partial<Line>) => setLines(lines.map((l) => (l.product.id === id ? { ...l, ...patch } : l)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!category) return setError({ kind: "invalid", message: "Choose what the expense was for." });
    const listed = purchase && lines.length > 0;
    if (listed && items.some((i) => !Number.isFinite(i.qty) || i.qty <= 0)) {
      return setError({ kind: "invalid", message: "Type how many of each product you bought." });
    }
    if (listed && items.some((i) => i.unitCostCents < 0 || (i.lineTotalCents !== null && i.lineTotalCents < 0))) {
      return setError({ kind: "invalid", message: "Type what each product cost: the cost of one, or the total for the line." });
    }
    const amountCents = toCents(amount);
    if (!listed && (amountCents === null || amountCents <= 0)) {
      return setError({ kind: "invalid", message: "Enter the amount paid." });
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await expensesApi.add({ spentAt: spentAt(day), category, note, amountCents: listed ? 0 : (amountCents ?? 0), items: listed ? items : [] }));
    } catch (err) {
      setError(err as AppError);
      setBusy(false);
    }
  };

  return (
    <Modal title="Add expense" onClose={onClose} locked={busy} wide>
      <form className="form" onSubmit={submit}>
        <div className="form__grid">
          <div className="field field--wide">
            <label htmlFor="x-cat">What was it for?</label>
            <select id="x-cat" className="input" value={category} disabled={categories === null} onChange={(e) => setCategory(e.target.value)} autoFocus>
              <option value="" disabled>
                {categories === null ? "Loading…" : "Choose one"}
              </option>
              {(categories ?? []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="x-day">Date paid</label>
            <input id="x-day" type="date" className="input" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </div>
          <div className="field field--wide">
            <label htmlFor="x-note">Note (optional)</label>
            <input id="x-note" className="input" value={note} maxLength={200} placeholder={purchase ? "e.g. supplier, delivery receipt no." : "e.g. Meralco, November"} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        {purchase && (
          <div className="panel-box">
            <h3 className="panel-box__title">Products bought</h3>
            <div className="field">
              <label htmlFor="x-search">Find a product to add</label>
              <input
                id="x-search"
                className="input"
                value={search}
                placeholder="Name, code or category…"
                autoComplete="off"
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  // Enter adds the first product found (instead of saving the whole expense).
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const first = found.find((p) => !lines.some((l) => l.product.id === p.id));
                    if (first) addLine(first);
                  }
                }}
              />
            </div>
            {found.length > 0 && (
              <ul className="pick-list" aria-label="Matching products">
                {found.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="pick" onClick={() => addLine(p)} disabled={lines.some((l) => l.product.id === p.id)}>
                      <CategoryIcon category={p.category} />
                      <span>
                        {p.name}
                        <small className="block muted">
                          {p.sku} · {p.stock.toLocaleString("en-PH")} {p.unit} in stock
                        </small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {search.trim() !== "" && found.length === 0 && (
              <p className="muted" role="status">
                {searching ? "Searching…" : `No product matches “${search}”.`}
              </p>
            )}

            {lines.length > 0 && (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="num">How many</th>
                      <th className="num">Cost of one (₱)</th>
                      <th className="num">Total cost (₱)</th>
                      <th>
                        <span className="sr-only">Remove</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => {
                      const cost = quote?.lines[i] ?? null;
                      return (
                      <tr key={l.product.id}>
                        <td>
                          {l.product.name}
                          <small className="block muted">per {l.product.unit}</small>
                        </td>
                        <td className="num">
                          <input
                            className="input input--qty"
                            inputMode="decimal"
                            aria-label={`How many ${l.product.name}`}
                            value={l.qtyText}
                            onChange={(e) => setLine(l.product.id, { qtyText: e.target.value })}
                          />
                        </td>
                        <td className="num">
                          <input
                            className="input input--qty"
                            inputMode="decimal"
                            aria-label={`Cost of one ${l.product.name}`}
                            value={l.by === "each" ? l.costText : ""}
                            placeholder={l.by === "total" && cost ? money(cost.unitCostCents) || "0.00" : ""}
                            onChange={(e) => setLine(l.product.id, { costText: e.target.value, by: "each" })}
                          />
                        </td>
                        <td className="num">
                          <input
                            className="input input--qty"
                            inputMode="decimal"
                            aria-label={`Total cost of ${l.product.name}`}
                            value={l.by === "total" ? l.totalText : ""}
                            placeholder={l.by === "each" && cost ? money(cost.lineTotalCents) || "0.00" : ""}
                            onChange={(e) => setLine(l.product.id, { totalText: e.target.value, by: "total" })}
                          />
                        </td>
                        <td className="actions">
                          <button type="button" className="btn btn--ghost btn--icon" aria-label={`Remove ${l.product.name}`} onClick={() => setLines(lines.filter((x) => x !== l))}>
                            ×
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="form__hint" role="status">
              {lines.length > 0
                ? `Total: ${peso(quote?.totalCents ?? 0)}. Type the cost of one or the total cost, whichever the receipt shows; the other is worked out. Saving adds these quantities to stock.`
                : "Add the products you bought to put them in stock, or just type the amount below."}
            </p>
          </div>
        )}

        {!(purchase && lines.length > 0) && (
          <div className="field">
            <label htmlFor="x-amount">Amount paid (₱)</label>
            <input id="x-amount" className="input input--lg" inputMode="decimal" value={amount} placeholder="e.g. 4,500.00" onChange={(e) => setAmount(e.target.value)} />
          </div>
        )}

        {error && <ErrorBanner error={error} onRetry={categories === null ? loadCategories : undefined} />}

        <div className="dialog__actions">
          <span />
          <div className="dialog__buttons">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={busy || categories === null}>
              {busy ? "Saving…" : "Save expense"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
