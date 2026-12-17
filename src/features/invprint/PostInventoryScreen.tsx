import { useCallback, useEffect, useRef, useState } from "react";
import { begInventoryApi, inventoryListApi, productsApi, type InvLine, type InvListPage } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, qty as showQty, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { WorkSay } from "../../components/Work";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const LINES = 200;
const MAX_LINES = 2_000;
type Line = { item: InvLine; qty: number };

/**
 * Utility → Post Beg. Inventory (modern look): loads items right away (and when Stante Location changes), click an
 * item, type what you counted, press Add, then Post all counts at once.
 */
export function PostInventoryScreen({ onExit }: { onExit: () => void }) {
  const [locations, setLocations] = useState<string[] | null>(null);
  const [location, setLocation] = useState("");
  const [date, setDate] = useState(today());
  const [shown, setShown] = useState<string | null>(null);
  const [page, setPage] = useState<InvListPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [pick, setPick] = useState<InvLine | null>(null);
  const [text, setText] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [lowPick, setLowPick] = useState<number | null>(null);
  const [asking, setAsking] = useState<"post" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const request = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const qtyBox = useRef<HTMLInputElement>(null);

  const loadLocations = useCallback(async () => {
    try {
      setLocations(await productsApi.locations());
    } catch (e) {
      setError(e as AppError);
    }
  }, []);
  useEffect(() => void loadLocations(), [loadLocations]);

  const display = useCallback(async (loc = location) => {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    setPick(null);
    try {
      const p = await inventoryListApi.page({ location: loc || null, ids: null }, 0, LINES);
      if (id === request.current) {
        setPage(p);
        setShown(loc);
      }
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [location]);

  useEffect(() => void display(location), [display, location]);

  const loadMore = useCallback(async () => {
    if (!page || shown === null || moreBusy || loading || page.items.length >= page.total) return;
    const id = request.current;
    setMoreBusy(true);
    try {
      const next = await inventoryListApi.page({ location: shown || null, ids: null }, page.items.length, LINES);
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
    setText(l.qty === null ? "" : String(l.qty));
    setDone(null);
    qtyBox.current?.focus();
  };

  const counted = text.trim() === "" ? null : Number(text.replace(/,/g, ""));
  const qtyOk = counted !== null && Number.isFinite(counted) && counted >= 0;

  const add = () => {
    if (!pick || !qtyOk) return;
    if (!lines.some((l) => l.item.id === pick.id) && lines.length >= MAX_LINES) return setError({ kind: "invalid", message: `That's ${MAX_LINES.toLocaleString("en-PH")} items already. Post these first.` });
    setLines((ls) => [...ls.filter((l) => l.item.id !== pick.id), { item: pick, qty: counted }]);
    setPick(null);
    setText("");
    setError(null);
  };

  const reset = () => {
    setLocation("");
    setPick(null);
    setText("");
    setError(null);
  };

  const post = async () => {
    setBusy(true);
    try {
      const n = await begInventoryApi.post(
        trandate(dayRange(date)[0]),
        lines.map((l) => ({ productId: l.item.id, qty: l.qty })),
      );
      setAsking(null);
      setLines([]);
      setLowPick(null);
      setError(null);
      setDone(`POSTING SUCCESSFUL: ${n} ${n === 1 ? "item" : "items"}.`);
      if (shown !== null) await display(shown);
    } catch (e) {
      setAsking(null);
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page--desk" aria-labelledby="postinv-title">
      <h1 id="postinv-title" className="sr-only">
        Post inventory by location
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--stack">
          <div className="work__pane">
            <div className="work__head">
              <h2>Post inventory by location</h2>
              <div className="row">
                <label className="field--inline">
                  <span className="label">Stante Location</span>
                  <select className="input" value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Stante Location" disabled={locations === null}>
                    <option value="">All locations</option>
                    {locations?.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="btn" onClick={() => void display()} disabled={loading}>
                  {loading ? "Loading…" : "Display"}
                </button>
                <button type="button" className="btn" onClick={reset}>
                  Reset
                </button>
                <input type="date" className="input" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value || today())} />
              </div>
            </div>
            <p className="muted pay__note">
              After counting a shelf in the shop, click each item, type what you counted, Add, then Post to update Stock on Hand all at once.
            </p>
            {error && <ErrorBanner error={error} onRetry={locations === null ? () => void loadLocations() : undefined} />}

            <div className="work__list work__list--dense" ref={box}>
              <table className="table table--click" aria-label="Items">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Description</th>
                    <th>Um</th>
                    <th className="num">Stock now</th>
                  </tr>
                </thead>
                <tbody>
                  {page === null && (
                    <tr>
                      <td colSpan={4} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {page?.items.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted">
                        No items in {shown || "any location"}.
                      </td>
                    </tr>
                  )}
                  {page?.items.map((l) => (
                    <tr key={l.id} tabIndex={0} className={pick?.id === l.id ? "is-pick" : undefined} aria-selected={pick?.id === l.id} onClick={() => choose(l)} onKeyDown={(e) => e.key === "Enter" && choose(l)}>
                      <td>{l.code}</td>
                      <td className="work__name strong">{l.description}</td>
                      <td>{l.um}</td>
                      <td className="num">{l.qty === null ? "NaN" : showQty(l.qty)}</td>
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
              className="work__three"
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <div className="field">
                <span className="label">Picked item</span>
                <span className="field__text strong">
                  {pick ? `${pick.code} · ${pick.description}` : "Click an item above"}
                </span>
              </div>
              <Field id="postinv-qty" label={`Counted${pick ? ` (${pick.um})` : ""}`} error={pick && text !== "" && !qtyOk ? "Type 0 or more." : null}>
                <input id="postinv-qty" ref={qtyBox} className="input num" inputMode="decimal" aria-label="Counted" value={text} disabled={!pick} onChange={(e) => setText(e.target.value)} aria-invalid={pick !== null && text !== "" && !qtyOk} />
              </Field>
              <button type="submit" className={`btn work__beside${pick && qtyOk ? " btn--primary" : ""}`} disabled={!pick || !qtyOk}>
                Add
              </button>
            </form>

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
                    <th className="num">Counted</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted">
                        Nothing to post yet: click an item above, type what was counted, press Add.
                      </td>
                    </tr>
                  )}
                  {lines.map((l, i) => (
                    <tr key={l.item.id} className={lowPick === i ? "is-pick" : undefined} aria-selected={lowPick === i} onClick={() => setLowPick(i)}>
                      <td>{l.item.code}</td>
                      <td className="work__name strong">{l.item.description}</td>
                      <td>{l.item.um}</td>
                      <td className="num strong">{showQty(l.qty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <WorkSay error={null} done={done} />
            <div className="desk__end">
              <div className="work__bar">
                <button type="button" className="btn btn--primary" disabled={lines.length === 0 || busy} onClick={() => setAsking("post")}>
                  Post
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
        <Modal title="Beginning Inventory" onClose={() => setAsking(null)} locked={busy}>
          <p>
            Post Beg. Inventory? {lines.length} {lines.length === 1 ? "item gets its" : "items get their"} Stock on Hand set to what was counted (dated {trandate(dayRange(date)[0])}).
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
            {lines.length} {lines.length === 1 ? "count is" : "counts are"} on the list and not posted yet.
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
