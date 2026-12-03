/**
 * The counter screen: search → cart → charge → receipt.
 * Totals always come from Rust (`cart_quote`), which prices from the database.
 * Keys: "/" search, Enter adds the first result, Ctrl/⌘+Enter charges.
 * Category buttons above the cards narrow the items; "Show more" loads the next cards.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { categoriesApi, productsApi, salesApi, type CategoryCount, type Discount, type Product, type Quote, type Sale, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { peso, qty } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Icon } from "../../components/Icon";
import { CategoryIcon } from "../../components/CategoryIcon";
import { PaymentDialog } from "./PaymentDialog";
import { ReceiptDialog } from "../sales/ReceiptDialog";

type Line = { productId: number; qtyText: string };

const NO_DISCOUNT: Discount = { kind: "none", value: 0 };
/** Cards loaded at a time; "Show more" adds another batch. */
const BATCH = 60;

export function SellScreen({ store, onGoToProducts }: { store: StoreSettings | null; onGoToProducts: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  /** Products in the cart, kept so a line keeps its name when its card is filtered out. */
  const [known, setKnown] = useState<Record<number, Product>>({});
  const [searchError, setSearchError] = useState<AppError | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState<Discount>(NO_DISCOUNT);
  const [discountText, setDiscountText] = useState("");
  const [customer, setCustomer] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<AppError | null>(null);
  const [paying, setPaying] = useState(false);
  const [sale, setSale] = useState<Sale | null>(null);
  // VAT on/off. A new sale starts the way the last completed sale was rung up.
  const [withVat, setWithVat] = useState(true);
  const [lastWithVat, setLastWithVat] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);

  // Search (small delay so typing stays smooth).
  const search = useCallback(
    async (q: string) => {
      try {
        const page = await productsApi.list({ query: q, category, limit: BATCH });
        setResults(page.items);
        setTotal(page.total);
        setSearchError(null);
      } catch (e) {
        setSearchError(e as AppError);
      }
    },
    [category],
  );
  useEffect(() => {
    const t = window.setTimeout(() => void search(query), 120);
    return () => window.clearTimeout(t);
  }, [query, search]);
  /** Next batch of cards, added below the ones shown. */
  const showMore = async () => {
    if (!results) return;
    setLoadingMore(true);
    try {
      const page = await productsApi.list({ query, category, offset: results.length, limit: BATCH });
      setResults([...results, ...page.items.filter((p) => !results.some((r) => r.id === p.id))]);
      setTotal(page.total);
    } catch (e) {
      setSearchError(e as AppError);
    } finally {
      setLoadingMore(false);
    }
  };

  const loadCategories = useCallback(() => {
    categoriesApi
      .inUse()
      .then(setCategories)
      .catch(() => setCategories([])); // Buttons are a shortcut: search still finds everything.
  }, []);
  useEffect(loadCategories, [loadCategories]);
  const allCount = categories.reduce((n, c) => n + c.count, 0);

  useEffect(() => {
    salesApi
      .vatDefault()
      .then((v) => {
        setWithVat(v);
        setLastWithVat(v);
      })
      .catch(() => {}); // Keep VAT on: the cashier can still switch it for this sale.
  }, []);

  // Cart lines with a valid number, for pricing.
  const cart = useMemo(() => lines.map((l) => ({ productId: l.productId, qty: Number(l.qtyText) })), [lines]);
  const badQty = cart.some((l) => !Number.isFinite(l.qty) || l.qty <= 0);

  useEffect(() => {
    if (lines.length === 0) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    if (badQty) return;
    let live = true;
    salesApi
      .quote(cart, discount, withVat)
      .then((q) => live && (setQuote(q), setQuoteError(null)))
      .catch((e) => live && setQuoteError(e as AppError));
    return () => {
      live = false;
    };
  }, [cart, discount, withVat, badQty, lines.length]);

  const add = (p: Product) => {
    setKnown((prev) => ({ ...prev, [p.id]: p }));
    setLines((prev) => {
      const found = prev.find((l) => l.productId === p.id);
      if (found) {
        return prev.map((l) => (l === found ? { ...l, qtyText: String(Number(l.qtyText || 0) + 1) } : l));
      }
      return [...prev, { productId: p.id, qtyText: "1" }];
    });
  };

  const setQty = (productId: number, qtyText: string) =>
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, qtyText } : l)));
  const remove = (productId: number) => setLines((prev) => prev.filter((l) => l.productId !== productId));

  const setDiscountInput = (kind: Discount["kind"], text: string) => {
    setDiscountText(text);
    const n = Number(text.replace(/[₱,\s%]/g, ""));
    if (kind === "none" || text.trim() === "" || !Number.isFinite(n)) setDiscount(NO_DISCOUNT);
    else setDiscount({ kind, value: kind === "amount" ? Math.round(n * 100) : Math.round(n) });
  };
  const [discountKind, setDiscountKind] = useState<Discount["kind"]>("none");

  const canCharge = lines.length > 0 && !badQty && quote !== null && quoteError === null;

  const newSale = () => {
    setLines([]);
    setDiscountKind("none");
    setDiscountInput("none", "");
    setCustomer("");
    setWithVat(lastWithVat);
    setSale(null);
    setQuery("");
    setCategory(null);
    void search("");
    loadCategories();
    searchRef.current?.focus();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
      if (e.key === "/" && !typing && !paying && !sale) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canCharge && !paying && !sale) {
        e.preventDefault();
        setPaying(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canCharge, paying, sale]);

  const lineInfo = (productId: number) => quote?.lines.find((l) => l.productId === productId);
  const productInfo = (productId: number) => known[productId] ?? results?.find((p) => p.id === productId);

  return (
    <div className="sell">
      <section className="sell__search" aria-label="Find items">
        <label htmlFor="sell-search" className="sr-only">
          Search items
        </label>
        <div className="search">
          <span className="search__icon">
            <Icon name="search" />
          </span>
          <input
            id="sell-search"
            ref={searchRef}
            className="input input--lg"
            placeholder="Search item name, code or category…"
            value={query}
            autoFocus
            autoComplete="off"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              const first = results?.find((p) => p.stock > 0);
              if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && first) {
                e.preventDefault();
                add(first);
              }
            }}
          />
          <kbd className="search__key" aria-hidden="true">/</kbd>
        </div>
        {categories.length > 1 && (
          <div className="chips" role="group" aria-label="Categories">
            <button type="button" className="chip chip--plain" aria-pressed={category === null} onClick={() => setCategory(null)}>
              All <small>{allCount}</small>
            </button>
            {categories.map((c) => (
              <button key={c.name} type="button" className="chip" aria-pressed={category === c.name} onClick={() => setCategory(category === c.name ? null : c.name)}>
                <CategoryIcon category={c.name} />
                {c.name} <small>{c.count}</small>
              </button>
            ))}
          </div>
        )}
        {searchError && <ErrorBanner error={searchError} onRetry={() => void search(query)} />}
        {results === null && !searchError && <p className="muted" role="status">Loading items…</p>}
        {results?.length === 0 && (
          <div className="empty">
            <span className="empty__icon">
              <Icon name={query ? "search" : "box"} />
            </span>
            {query ? (
              <>
                <p>
                  No item matches “{query}”{category ? ` in ${category}` : ""}.
                </p>
                {category && (
                  <button type="button" className="btn" onClick={() => setCategory(null)}>
                    Search all categories
                  </button>
                )}
              </>
            ) : category ? (
              <p>No items in {category}.</p>
            ) : (
              <>
                <p>No products yet.</p>
                <button className="btn btn--primary" onClick={onGoToProducts}>
                  Add products
                </button>
              </>
            )}
          </div>
        )}
        {results && results.length > 0 && (
          <ul className="results">
            {results.map((p) => {
              const out = p.stock <= 0;
              return (
                <li key={p.id}>
                  <button className="result" onClick={() => add(p)} disabled={out}>
                    <span className="result__head">
                      <CategoryIcon category={p.category} />
                      <span className="result__name">
                        {p.name}
                        <small>
                          {p.sku} · <span className="result__cat">{p.category}</span>
                        </small>
                      </span>
                    </span>
                    <span className="result__foot">
                      <span className="result__price">
                        {peso(p.priceCents)}
                        <small>/{p.unit}</small>
                      </span>
                      <span className={`result__stock${out ? " is-out" : p.lowStock ? " is-low" : ""}`}>
                        {out ? "Out of stock" : `${qty(p.stock)} left`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {results && total > results.length && (
          <button type="button" className="btn more" disabled={loadingMore} onClick={() => void showMore()}>
            {loadingMore ? "Loading…" : `Show more (${(total - results.length).toLocaleString("en-PH")} more)`}
          </button>
        )}
      </section>

      <section className="sell__cart" aria-label="Current sale">
        <h2 className="cart__title">
          Current sale
          {lines.length > 0 && <span className="cart__count">{lines.length}</span>}
        </h2>
        {lines.length === 0 ? (
          <div className="empty empty--cart">
            <span className="empty__icon">
              <Icon name="cart" />
            </span>
            <p>No items yet.</p>
            <p className="muted">Search on the left and press Enter, or click an item.</p>
          </div>
        ) : (
          <ul className="cart">
            {lines.map((l) => {
              const info = lineInfo(l.productId);
              const p = productInfo(l.productId);
              const name = info?.name ?? p?.name ?? "…";
              return (
                <li key={l.productId} className="cart__line">
                  <div className="cart__name">
                    {name}
                    <small>
                      {info ? `${peso(info.priceCents)}/${info.unit}` : ""}
                    </small>
                  </div>
                  <label className="sr-only" htmlFor={`qty-${l.productId}`}>
                    Quantity of {name}
                  </label>
                  <input
                    id={`qty-${l.productId}`}
                    className="input input--qty"
                    inputMode="decimal"
                    value={l.qtyText}
                    onChange={(e) => setQty(l.productId, e.target.value)}
                  />
                  <span className="cart__total num">{info ? peso(info.lineTotalCents) : "—"}</span>
                  <button className="btn btn--ghost btn--icon" aria-label={`Remove ${name}`} onClick={() => remove(l.productId)}>
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {badQty && <div className="banner banner--error" role="alert">Fix the quantity: it must be more than 0.</div>}
        {quoteError && !badQty && <ErrorBanner error={quoteError} />}

        <div className="cart__extras">
          <div className="field">
            <label htmlFor="customer">Customer (optional)</label>
            <input id="customer" className="input" value={customer} maxLength={80} onChange={(e) => setCustomer(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="discount-kind">Discount</label>
            <div className="row">
              <select
                id="discount-kind"
                className="input"
                value={discountKind}
                onChange={(e) => {
                  const k = e.target.value as Discount["kind"];
                  setDiscountKind(k);
                  setDiscountInput(k, k === "none" ? "" : discountText);
                }}
              >
                <option value="none">None</option>
                <option value="percent">Percent %</option>
                <option value="amount">Amount ₱</option>
              </select>
              {discountKind !== "none" && (
                <input
                  aria-label={discountKind === "percent" ? "Discount percent" : "Discount amount in pesos"}
                  className="input"
                  inputMode="decimal"
                  value={discountText}
                  onChange={(e) => setDiscountInput(discountKind, e.target.value)}
                />
              )}
            </div>
          </div>
        </div>

        <dl className="totals">
          <dt>Subtotal</dt>
          <dd>{peso(quote?.totals.subtotalCents ?? 0)}</dd>
          {(quote?.totals.discountCents ?? 0) > 0 && (
            <>
              <dt>Discount</dt>
              <dd>−{peso(quote?.totals.discountCents ?? 0)}</dd>
            </>
          )}
          <dt>
            <label className="check">
              <input type="checkbox" checked={withVat} onChange={(e) => setWithVat(e.target.checked)} />
              <span>VAT included (12%)</span>
            </label>
          </dt>
          <dd className="muted">{withVat ? peso(quote?.totals.vatCents ?? 0) : "No VAT"}</dd>
          <dt className="totals__grand">Total</dt>
          <dd className="totals__grand">{peso(quote?.totals.totalCents ?? 0)}</dd>
        </dl>

        <div className="row">
          <button className="btn btn--lg" onClick={newSale} disabled={lines.length === 0}>
            Clear
          </button>
          <button className="btn btn--primary btn--grow btn--lg" disabled={!canCharge} onClick={() => setPaying(true)}>
            Charge {quote ? peso(quote.totals.totalCents) : ""}
          </button>
        </div>
      </section>

      {paying && quote && (
        <PaymentDialog
          totalCents={quote.totals.totalCents}
          onCancel={() => setPaying(false)}
          onPay={async (payment) => {
            const done = await salesApi.checkout({ lines: cart, discount, payment, customer, withVat });
            setLastWithVat(withVat);
            setPaying(false);
            setSale(done);
          }}
        />
      )}

      {sale && <ReceiptDialog sale={sale} store={store} onClose={newSale} closeLabel="New sale" />}
    </div>
  );
}
