import { useCallback, useEffect, useRef, useState } from "react";
import { inventoryListApi, pricelistApi, productsApi, type InvLine, type InvListPage, type PriceEntry } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { WorkSay } from "../../components/Work";
import { amount } from "../billing/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const LINES = 200;
const MAX_LINES = 2_000;
const plain = (cents: number) => amount(cents).replace("₱", "");
const FIELDS = [
  { key: "costCents", label: "Base Price" },
  { key: "cashCents", label: "Retail Price" },
  { key: "creditCents", label: "30 Days" },
  { key: "priceACents", label: "60 Days" },
  { key: "priceBCents", label: "W S Price" },
] as const;
type Key = (typeof FIELDS)[number]["key"];
type Line = { item: InvLine; prices: PriceEntry };

const pricesOf = (l: InvLine): Record<Key, number> => ({ costCents: l.costCents, cashCents: l.priceCents, creditCents: l.creditCents, priceACents: l.priceACents, priceBCents: l.priceBCents });

/**
 * Utility → Update Pricelist (modern look): shows items right away (filters as you type or pick a Stante); click an
 * item, edit its VAT-included prices, Add, then POST all changes at once.
 */
export function PriceListScreen({ onExit }: { onExit: () => void }) {
  const [locations, setLocations] = useState<string[] | null>(null);
  const [location, setLocation] = useState("");
  const [find, setFind] = useState("");
  const [date, setDate] = useState(today());
  const [shown, setShown] = useState<{ location: string; find: string } | null>(null);
  const [page, setPage] = useState<InvListPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [pick, setPick] = useState<InvLine | null>(null);
  const [texts, setTexts] = useState<Record<Key, string>>({ costCents: "", cashCents: "", creditCents: "", priceACents: "", priceBCents: "" });
  const [lines, setLines] = useState<Line[]>([]);
  const [lowPick, setLowPick] = useState<number | null>(null);
  const [asking, setAsking] = useState<"post" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const request = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const firstBox = useRef<HTMLInputElement>(null);

  const loadLocations = useCallback(async () => {
    try {
      setLocations(await productsApi.locations());
    } catch (e) {
      setError(e as AppError);
    }
  }, []);
  useEffect(() => void loadLocations(), [loadLocations]);

  const query = (s: { location: string; find: string }) => ({ location: s.location || null, ids: null, find: s.find.trim() || null });

  const display = useCallback(async (s: { location: string; find: string }) => {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    setPick(null);
    try {
      const p = await inventoryListApi.page(query(s), 0, LINES);
      if (id === request.current) {
        setPage(p);
        setShown(s);
      }
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void display({ location, find }), 150);
    return () => window.clearTimeout(t);
  }, [display, location, find]);

  const loadMore = useCallback(async () => {
    if (!page || !shown || moreBusy || loading || page.items.length >= page.total) return;
    const id = request.current;
    setMoreBusy(true);
    try {
      const next = await inventoryListApi.page(query(shown), page.items.length, LINES);
      if (id === request.current) setPage((p) => (p ? { ...p, items: [...p.items, ...next.items] } : p));
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      setMoreBusy(false);
    }
  }, [page, shown, moreBusy, loading]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && void loadMore(), { root: box.current, rootMargin: "600px" });
    watch.observe(target);
    return () => watch.disconnect();
  }, [loadMore]);

  const choose = (l: InvLine) => {
    setPick(l);
    const now = lines.find((x) => x.item.id === l.id)?.prices ?? pricesOf(l);
    setTexts(Object.fromEntries(FIELDS.map((f) => [f.key, (now[f.key] / 100).toFixed(2)])) as Record<Key, string>);
    setDone(null);
    firstBox.current?.focus();
  };

  const cents = Object.fromEntries(FIELDS.map((f) => [f.key, toCents(texts[f.key])])) as Record<Key, number | null>;
  const badField = FIELDS.find((f) => cents[f.key] === null || (f.key === "cashCents" && cents[f.key] === 0));

  const add = () => {
    if (!pick || badField) return;
    if (!lines.some((l) => l.item.id === pick.id) && lines.length >= MAX_LINES) return setError({ kind: "invalid", message: `That's ${MAX_LINES.toLocaleString("en-PH")} items already. Post these first.` });
    const prices: PriceEntry = { productId: pick.id, costCents: cents.costCents!, cashCents: cents.cashCents!, creditCents: cents.creditCents!, priceACents: cents.priceACents!, priceBCents: cents.priceBCents! };
    setLines((ls) => [...ls.filter((l) => l.item.id !== pick.id), { item: pick, prices }]);
    setPick(null);
    setError(null);
  };

  const reset = () => {
    setLocation("");
    setFind("");
    setPick(null);
    setError(null);
  };

  const post = async () => {
    setBusy(true);
    try {
      const n = await pricelistApi.post(
        trandate(dayRange(date)[0]),
        lines.map((l) => l.prices),
      );
      const same = lines.length - n;
      setAsking(null);
      setLines([]);
      setLowPick(null);
      setError(null);
      setDone(`POSTED: ${n} ${n === 1 ? "item" : "items"} changed${same > 0 ? ` (${same} had the same prices)` : ""}.`);
      if (shown) await display(shown);
    } catch (e) {
      setAsking(null);
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page--desk" aria-labelledby="plist-title">
      <h1 id="plist-title" className="sr-only">
        Setup Price List
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--stack">
          <div className="work__pane">
            <form
              className="work__head"
              onSubmit={(e) => {
                e.preventDefault();
                void display({ location, find });
              }}
            >
              <h2>Setup Price List</h2>
              <div className="row">
                <input className="input" type="search" aria-label="Description" placeholder="Find code or description…" value={find} onChange={(e) => setFind(e.target.value)} />
                <select className="input" value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Stante" disabled={locations === null}>
                  <option value="">All locations</option>
                  {locations?.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn" disabled={loading}>
                  {loading ? "Loading…" : "Display"}
                </button>
                <button type="button" className="btn" onClick={reset}>
                  Reset
                </button>
                <input type="date" className="input" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value || today())} />
              </div>
            </form>
            <p className="muted pay__note">
              Change prices for many items at once (VAT included). Click an item, type the new prices, Add, then POST. Old sales keep their old prices.
            </p>
            {error && <ErrorBanner error={error} onRetry={locations === null ? () => void loadLocations() : undefined} />}

            <div className="work__list work__list--dense" ref={box}>
              <table className="table table--click" aria-label="Items">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Description</th>
                    <th>Um</th>
                    <th>Stante</th>
                    {FIELDS.map((f) => (
                      <th key={f.key} className="num">
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {page === null && (
                    <tr>
                      <td colSpan={9} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {page?.items.length === 0 && (
                    <tr>
                      <td colSpan={9} className="muted">
                        No items match.
                      </td>
                    </tr>
                  )}
                  {page?.items.map((l) => (
                    <tr key={l.id} tabIndex={0} className={pick?.id === l.id ? "is-pick" : undefined} aria-selected={pick?.id === l.id} onClick={() => choose(l)} onKeyDown={(e) => e.key === "Enter" && choose(l)}>
                      <td>{l.code}</td>
                      <td className="work__name strong">{l.description}</td>
                      <td>{l.um}</td>
                      <td>{l.location}</td>
                      {FIELDS.map((f) => (
                        <td key={f.key} className="num">
                          {plain(pricesOf(l)[f.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div ref={sentinel} aria-hidden="true" />
              {page && page.total > page.items.length && (
                <p className="billing__more muted">
                  Showing {page.items.length.toLocaleString("en-PH")} of {page.total.toLocaleString("en-PH")} items; scroll for more.{" "}
                  <button type="button" className="btn btn--ghost" onClick={() => void loadMore()} disabled={moreBusy}>
                    {moreBusy ? "Loading…" : "Show more"}
                  </button>
                </p>
              )}
            </div>

            <form
              className="row"
              aria-label="New prices"
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <strong>{pick ? `${pick.code} · ${pick.description}` : "Click an item above to edit its prices."}</strong>
              {FIELDS.map((f, i) => (
                <label key={f.key} className="field--inline">
                  <span className="label">{f.label}</span>
                  <input ref={i === 0 ? firstBox : undefined} className="input num plist__price" inputMode="decimal" aria-label={f.label} value={texts[f.key]} disabled={!pick} onChange={(e) => setTexts((t) => ({ ...t, [f.key]: e.target.value }))} aria-invalid={pick !== null && badField?.key === f.key} />
                </label>
              ))}
              <button type="submit" className={`btn${pick && !badField ? " btn--primary" : ""}`} disabled={!pick || badField !== undefined}>
                Add
              </button>
            </form>
            {pick && badField && (
              <p className="field__error" role="alert">
                {badField.key === "cashCents" ? "Type a Retail Price above 0." : `Type the ${badField.label} in pesos (0 or more).`}
              </p>
            )}

            <div className="work__subbar">
              <h3>Ready to post ({lines.length})</h3>
              {lines.length > 0 && (
                <div className="work__bar">
                  {lowPick !== null && (
                    <button
                      type="button"
                      className="btn btn--danger-quiet"
                      disabled={busy}
                      onClick={() => {
                        setLines((ls) => ls.filter((_, i) => i !== lowPick));
                        setLowPick(null);
                      }}
                    >
                      Remove
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => {
                      setLines([]);
                      setLowPick(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
            <div className="work__list work__list--dense work__list--short">
              <table className="table table--click" aria-label="To post">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Description</th>
                    <th>Um</th>
                    {FIELDS.map((f) => (
                      <th key={f.key} className="num">
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.length === 0 && (
                    <tr>
                      <td colSpan={8} className="muted">
                        Nothing to post yet: click an item above, type its new prices, press Add.
                      </td>
                    </tr>
                  )}
                  {lines.map((l, i) => (
                    <tr key={l.item.id} className={lowPick === i ? "is-pick" : undefined} aria-selected={lowPick === i} onClick={() => setLowPick(i)}>
                      <td>{l.item.code}</td>
                      <td className="work__name strong">{l.item.description}</td>
                      <td>{l.item.um}</td>
                      {FIELDS.map((f) => (
                        <td key={f.key} className={`num${l.prices[f.key] !== pricesOf(l.item)[f.key] ? " plist__changed" : ""}`}>
                          {plain(l.prices[f.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <WorkSay error={null} done={done} />
            <div className="desk__end">
              <div className="work__bar">
                <button type="button" className="btn btn--primary" disabled={lines.length === 0 || busy} onClick={() => setAsking("post")}>
                  POST
                </button>
                <button type="button" className="btn btn--ghost work__close" onClick={() => (lines.length > 0 ? setAsking("exit") : onExit())}>
                  Exit
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {asking === "post" && (
        <Modal title="Update Pricelist" onClose={() => setAsking(null)} locked={busy}>
          <p>
            Post the new prices of {lines.length} {lines.length === 1 ? "item" : "items"}? Sales from now on use them; old sales keep their old prices, and each change goes into the item's Price history.
          </p>
          <div className="dialog__actions">
            <button type="button" className="btn" disabled={busy} onClick={() => setAsking(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" autoFocus disabled={busy} onClick={() => void post()}>
              {busy ? "Posting…" : "Post"}
            </button>
          </div>
        </Modal>
      )}
      {asking === "exit" && (
        <Modal title="Leave without posting?" onClose={() => setAsking(null)}>
          <p>
            {lines.length} {lines.length === 1 ? "item's prices are" : "items' prices are"} on the list and not posted yet.
          </p>
          <div className="dialog__actions">
            <button type="button" className="btn" autoFocus onClick={() => setAsking(null)}>
              Stay
            </button>
            <button type="button" className="btn btn--danger" onClick={onExit}>
              Leave without posting
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
