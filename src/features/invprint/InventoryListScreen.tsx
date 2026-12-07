import { useCallback, useEffect, useRef, useState } from "react";
import { inventoryListApi, productsApi, type InvLine, type InvListPage, type InvListQuery, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, qty as showQty, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { PrintList, type Paper, type PrintJob } from "../../components/PrintList";
import { amount } from "../billing/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";

const LINES = 200;
/** Items picked one by one; more = Select all (the same limit as the database's). */
const MAX_PICKS = 2_000;
/** A printed list stops here (the whole store is about 5,300 items). */
const PRINT_MAX = 10_000;
const plain = (cents: number) => amount(cents).replace("₱", "");

/**
 * Report → Print Inventory by Location (their `pdfinv1`) and, with `masterList`, Print Inv. Master List (`pmlist1`):
 * Stante Location, Display, Reset and the date on top; the items of the location in a grid (Code, Description, Um,
 * Qty; the master list adds Price and Total); Select all or Add (one item) fills the list to print below; Cancel,
 * Remove, Print Short / Print Long (short or long bond, after "Print this Stante?"), Exit.
 */
export function InventoryListScreen({ masterList = false, store, onExit }: { masterList?: boolean; store: StoreSettings | null; onExit: () => void }) {
  const title = masterList ? "Print Inventory Master list" : "Print Inventory by location";
  const [locations, setLocations] = useState<string[] | null>(null);
  const [location, setLocation] = useState("");
  const [date, setDate] = useState(today());
  const [shown, setShown] = useState<string | null>(null);
  const [page, setPage] = useState<InvListPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [pick, setPick] = useState<InvLine | null>(null);
  const [picks, setPicks] = useState<InvLine[]>([]);
  const [all, setAll] = useState<{ location: string; count: number } | null>(null);
  const [lowPick, setLowPick] = useState<number | null>(null);
  const [asking, setAsking] = useState<Paper>(null);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<PrintJob | null>(null);
  const endPrint = useCallback(() => setJob(null), []);
  const request = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const loadLocations = useCallback(async () => {
    try {
      setLocations(await productsApi.locations());
    } catch (e) {
      setError(e as AppError);
    }
  }, []);
  useEffect(() => void loadLocations(), [loadLocations]);

  const query = (loc: string): InvListQuery => ({ location: loc || null, ids: null });

  const display = async () => {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    setPick(null);
    try {
      const p = await inventoryListApi.page(query(location), 0, LINES);
      if (id === request.current) {
        setPage(p);
        setShown(location);
      }
    } catch (e) {
      if (id === request.current) setError(e as AppError);
    } finally {
      if (id === request.current) setLoading(false);
    }
  };

  const loadMore = useCallback(async () => {
    if (!page || shown === null || moreBusy || loading || page.items.length >= page.total) return;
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

  const reset = () => {
    request.current++;
    setLocation("");
    setShown(null);
    setPage(null);
    setPick(null);
    setPicks([]);
    setAll(null);
    setLowPick(null);
    setError(null);
    setLoading(false);
  };

  const selectAll = () => {
    if (!page || shown === null) return;
    setAll({ location: shown, count: page.total });
    setPicks([]);
    setLowPick(null);
  };

  const add = (line: InvLine | null = pick) => {
    if (!line || all) return;
    if (picks.some((p) => p.id === line.id)) return setError({ kind: "invalid", message: `${line.description} is already in the list to print.` });
    if (picks.length >= MAX_PICKS) return setError({ kind: "invalid", message: `That's ${MAX_PICKS.toLocaleString("en-PH")} items already. Use Select all instead.` });
    setError(null);
    setPicks((ps) => [...ps, line]);
  };

  const remove = () => {
    if (all) return setAll(null);
    if (lowPick === null) return;
    setPicks((ps) => ps.filter((_, i) => i !== lowPick));
    setLowPick(null);
  };

  const cancel = () => {
    setPicks([]);
    setAll(null);
    setLowPick(null);
  };

  const print = async (paper: Paper) => {
    setAsking(null);
    const q: InvListQuery = all ? query(all.location) : { location: null, ids: picks.map((p) => p.id) };
    setBusy(true);
    setError(null);
    try {
      const first = await inventoryListApi.page(q, 0, 500);
      if (first.total > PRINT_MAX) {
        setError({ kind: "invalid", message: `Too many items to print (${first.total.toLocaleString("en-PH")}). Pick one Stante Location.` });
        return;
      }
      const lines = [...first.items];
      while (lines.length < first.total) {
        const next = await inventoryListApi.page(q, lines.length, 500);
        if (next.items.length === 0) break;
        lines.push(...next.items);
      }
      const stante = all ? all.location || "All" : "Picked items";
      const columns = [{ label: "Code" }, { label: "Description" }, { label: "Um" }, { label: "Qty", num: true }, ...(masterList ? [{ label: "Price", num: true }, { label: "Total", num: true }] : [])];
      setJob({
        heading: [store?.storeName ?? "Store", store?.address ?? "", masterList ? "Inventory Master List" : "Inventory by Location", `Stante: ${stante} · Date: ${trandate(dayRange(date)[0])}`].filter(Boolean),
        columns,
        rows: lines.map((l) => [l.code, l.description, l.um, l.qty === null ? "" : showQty(l.qty), ...(masterList ? [plain(l.priceCents), plain(l.totalCents)] : [])]),
        ...(masterList ? { totals: [["Total", amount(first.totalCents)]] satisfies [string, string][] } : {}),
        paper,
      });
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const nothingToPrint = !all && picks.length === 0;
  const cols = masterList ? 6 : 4;

  return (
    <section className="invprint" aria-labelledby="invprint-title">
      <h1 id="invprint-title" className="entry__title">
        {title}
      </h1>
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
        <button type="button" className="btn btn--primary" onClick={() => void display()} disabled={loading}>
          {loading ? "Loading…" : "Display"}
        </button>
        <button type="button" className="btn" onClick={reset}>
          Reset
        </button>
        <input type="date" className="input" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value || today())} />
      </div>
      {error && <ErrorBanner error={error} onRetry={locations === null ? () => void loadLocations() : page === null && shown === null ? undefined : () => void display()} />}

      <div className="invprint__grid" ref={box}>
        <table className="billgrid billgrid--view" aria-label="Items">
          <thead>
            <tr>
              <th>Code</th>
              <th>Description</th>
              <th>Um</th>
              <th className="num">Qty</th>
              {masterList && <th className="num">Price</th>}
              {masterList && <th className="num">Total</th>}
            </tr>
          </thead>
          <tbody>
            {page === null && (
              <tr>
                <td colSpan={cols} className="muted">
                  {loading ? "Loading…" : "Pick a Stante Location (or All locations), then Display."}
                </td>
              </tr>
            )}
            {page?.items.length === 0 && (
              <tr>
                <td colSpan={cols} className="muted">
                  No items in {shown || "any location"}.
                </td>
              </tr>
            )}
            {page?.items.map((l) => (
              <tr key={l.id} tabIndex={0} className={pick?.id === l.id ? "is-pick" : undefined} aria-selected={pick?.id === l.id} onClick={() => setPick(l)} onDoubleClick={() => add(l)} onKeyDown={(e) => e.key === "Enter" && (setPick(l), add(l))}>
                <td>{l.code}</td>
                <td>{l.description}</td>
                <td>{l.um}</td>
                <td className="num">{l.qty === null ? "" : showQty(l.qty)}</td>
                {masterList && <td className="num">{plain(l.priceCents)}</td>}
                {masterList && <td className="num">{plain(l.totalCents)}</td>}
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
      {masterList && page && (
        <p className="invprint__total">
          Total <output aria-label="Total">{amount(page.totalCents)}</output>
        </p>
      )}

      <div className="row">
        <button type="button" className="btn" onClick={selectAll} disabled={!page || page.total === 0}>
          Select all
        </button>
        <button type="button" className="btn" onClick={() => add()} disabled={!pick || all !== null}>
          Add
        </button>
        <output className="invprint__picked" aria-label="Picked item">
          {pick ? `${pick.code} · ${pick.description}` : ""}
        </output>
      </div>

      <div className="invprint__list">
        <table className="billgrid" aria-label="To print">
          <tbody>
            {all && (
              <tr className={lowPick === -1 ? "is-pick" : undefined} onClick={() => setLowPick(-1)}>
                <td colSpan={4}>
                  All {all.count.toLocaleString("en-PH")} items of {all.location || "every location"}
                </td>
              </tr>
            )}
            {!all && picks.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  Nothing to print yet: Select all, or click an item and Add.
                </td>
              </tr>
            )}
            {picks.map((l, i) => (
              <tr key={l.id} className={lowPick === i ? "is-pick" : undefined} aria-selected={lowPick === i} onClick={() => setLowPick(i)}>
                <td>{l.code}</td>
                <td>{l.description}</td>
                <td>{l.um}</td>
                <td className="num">{l.qty === null ? "" : showQty(l.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="row invprint__buttons">
        <button type="button" className="btn" onClick={cancel} disabled={nothingToPrint}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={remove} disabled={!all && lowPick === null}>
          Remove
        </button>
        <button type="button" className="btn" onClick={() => setAsking("short")} disabled={nothingToPrint || busy}>
          Print Short
        </button>
        <button type="button" className="btn" onClick={() => setAsking("long")} disabled={nothingToPrint || busy}>
          {busy ? "Getting the lines…" : "Print Long"}
        </button>
        <button type="button" className="btn" onClick={onExit}>
          Exit
        </button>
      </div>

      {asking && (
        <Modal title="Print Stante Location" onClose={() => setAsking(null)}>
          <p>
            Print this Stante? ({all ? `${all.count.toLocaleString("en-PH")} items of ${all.location || "every location"}` : `${picks.length} picked items`}, {asking === "short" ? "short" : "long"} bond)
          </p>
          <div className="row">
            <button type="button" className="btn btn--primary" autoFocus onClick={() => void print(asking)}>
              Print
            </button>
            <button type="button" className="btn" onClick={() => setAsking(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      {job && <PrintList job={job} onDone={endPrint} />}
    </section>
  );
}
