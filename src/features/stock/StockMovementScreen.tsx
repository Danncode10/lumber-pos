import { useCallback, useEffect, useRef, useState } from "react";
import { productsApi, stockApi, type Product, type StockLedger, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { NOT_COUNTED_HINT, dayRange, qty as showQty, stockText, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { PriceHistoryDialog } from "../products/PriceHistoryDialog";
import { amount } from "../billing/format";
import { trandate } from "../salesview/ViewSalesEntryScreen";
import { StockChart } from "./StockChart";

/** Items shown in the list at once; typing more of the description narrows it. */
const LIST_ROWS = 300;

type Props = {
  store: StoreSettings | null;
  /** Show this item's ledger at once (the Stock Movement link in Customer Sales Entry). */
  productId?: number | null;
  /** Utility → View Deleted Item-individual (their Stock Movement-Deleted Items): the list has only hidden items. */
  deleted?: boolean;
  onExit: () => void;
};

type Shown = { productId: number; from: string; to: string };

/** Show: the period of the ledger. All = from the first movement; Custom = the From / To boxes. */
export type Period = "all" | "year" | "month" | "week" | "day" | "custom";
export const PERIODS: { value: Period; label: string }[] = [
  { value: "all", label: "All" },
  { value: "year", label: "This year" },
  { value: "month", label: "This month" },
  { value: "week", label: "This week" },
  { value: "day", label: "Today" },
  { value: "custom", label: "Custom" },
];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** From / To ("YYYY-MM-DD", From blank = the first movement) of a period ending on `day`. A week starts on Monday. */
export function periodDates(period: Exclude<Period, "custom">, day: string): { from: string; to: string } {
  const [y = 1970, m = 1, d = 1] = day.split("-").map(Number);
  const at = new Date(y, m - 1, d);
  const from =
    period === "all"
      ? ""
      : period === "year"
        ? ymd(new Date(y, 0, 1))
        : period === "month"
          ? ymd(new Date(y, m - 1, 1))
          : period === "week"
            ? ymd(new Date(y, m - 1, d - ((at.getDay() + 6) % 7)))
            : day;
  return { from, to: day };
}

/** From / To as stored moments: blank From = from the first movement. */
function rangeOf(from: string, to: string): [number, number] {
  return [from ? dayRange(from)[0] : 0, dayRange(to)[1]];
}

/**
 * Monitoring → Stock Movement: a copy of the old screen (ledger1). Search box and the item list
 * (Description | Code) on the left; Display Ledger, the item's name, and its ledger on the right
 * (Date | Inv. No. | Customer / Supplier | Price | Qty-in | Qty-out | Avail Bal. | Agent | Sec no. |
 * Encoder); PRINT STOCK MOVEMENT and Exit at the bottom. Ours adds From / To dates, a Type column,
 * Download CSV, and a warning when the movements don't add up to Stock on Hand (theirs silently
 * overwrote Stock on Hand when the ledger was displayed; ours never changes it).
 */
export function StockMovementScreen({ store, productId = null, deleted = false, onExit }: Props) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Product[] | null>(null);
  const [matches, setMatches] = useState(0);
  const [listError, setListError] = useState<AppError | null>(null);
  const [pick, setPick] = useState<Product | null>(null);
  const [period, setPeriod] = useState<Period>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState(today());
  const { from, to } = period === "custom" ? { from: customFrom, to: customTo } : periodDates(period, today());
  const [shown, setShown] = useState<Shown | null>(productId === null ? null : { productId, from: "", to: today() });
  const [ledger, setLedger] = useState<StockLedger | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  /** Table (newest line on top, Beg. Bal at the bottom) or Graph (Avail Bal. over time). */
  const [view, setView] = useState<"table" | "graph">("table");
  /** Price history open on top (the user's request, 2026-12-16). */
  const [prices, setPrices] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const listBox = useRef<HTMLDivElement>(null);

  const badRange = !to || (from !== "" && to < from);

  const loadList = useCallback(async () => {
    try {
      const page = await productsApi.list({ query: query.trim(), limit: LIST_ROWS, ...(deleted ? { onlyInactive: true } : {}) });
      setItems(page.items);
      setMatches(page.total);
      setListError(null);
    } catch (e) {
      setListError(e as AppError);
    }
  }, [query, deleted]);

  useEffect(() => {
    const t = setTimeout(() => void loadList(), 150);
    return () => clearTimeout(t);
  }, [loadList]);

  useEffect(() => search.current?.focus(), []);

  const loadLedger = useCallback(async () => {
    if (!shown) return;
    const [start, end] = rangeOf(shown.from, shown.to);
    setLoading(true);
    try {
      setLedger(await stockApi.ledger(shown.productId, start, end));
      setError(null);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setLoading(false);
    }
  }, [shown]);

  useEffect(() => void loadLedger(), [loadLedger]);

  /** Show the ledger of `p` (else the picked item, else the one already shown) for From / To. */
  const display = (p: Product | null = pick, range = { from, to }) => {
    const id = p?.id ?? shown?.productId;
    if (id === undefined || !range.to || (range.from !== "" && range.to < range.from)) return;
    setSaved(null);
    setShown({ productId: id, ...range });
  };

  /** Picking another period shows it at once; Custom waits for the dates and Display Ledger. */
  const choosePeriod = (next: Period) => {
    setPeriod(next);
    if (next === "custom") {
      setCustomFrom(from);
      setCustomTo(to);
    } else if (shown) {
      display(null, periodDates(next, today()));
    }
  };

  // Opened on an item (the blue link in Customer Sales Entry): highlight it in the list too.
  useEffect(() => {
    if (pick || productId === null || !items) return;
    const opened = items.find((p) => p.id === productId);
    if (!opened) return;
    setPick(opened);
    requestAnimationFrame(() => listBox.current?.querySelector(`[data-id="${opened.id}"]`)?.scrollIntoView?.({ block: "nearest" }));
  }, [items, pick, productId]);

  const choose = (p: Product) => {
    setPick(p);
    display(p);
  };

  const move = (step: number) => {
    if (!items || items.length === 0) return;
    const at = pick ? items.findIndex((p) => p.id === pick.id) : -1;
    const next = items[Math.max(0, Math.min(items.length - 1, at + step))];
    if (!next) return;
    setPick(next);
    listBox.current?.querySelector(`[data-id="${next.id}"]`)?.scrollIntoView?.({ block: "nearest" });
  };

  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      display();
    }
  };

  const exportCsv = async () => {
    if (!shown) return;
    const [start, end] = rangeOf(shown.from, shown.to);
    setBusy(true);
    try {
      setSaved(await stockApi.exportCsv(shown.productId, start, end, -new Date(end - 1).getTimezoneOffset()));
      setError(null);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const item = ledger?.item ?? null;
  const label = item ? `${item.name}  (${item.sku})` : pick ? `${pick.name}  (${pick.sku})` : "";
  const onHand = item ?? pick;
  const periodText = shown
    ? `${shown.from ? trandate(dayRange(shown.from)[0]) : "the first movement"} to ${trandate(dayRange(shown.to)[0])}`
    : "";
  const dateOf = (atMs: number, opening: boolean) => (opening && atMs === 0 ? "" : trandate(atMs));
  // Newest first on screen, print and CSV (owner, 2026-12-06); Beg. Bal ends the list.
  const newestFirst = ledger ? [...ledger.rows].reverse() : [];

  return (
    <section className="stockmove" aria-labelledby="stockmove-title">
      <h1 id="stockmove-title" className="sr-only">
        {deleted ? "Stock Movement-Deleted Items" : "Stock Movement"}
      </h1>

      <div className="stockmove__head">
      <div className="stockmove__top">
        <input
          ref={search}
          className="input stockmove__search"
          aria-label="Search stock description"
          placeholder="Search description or code"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKey}
        />
        <button type="button" className="btn btn--primary" onClick={() => display()} disabled={(!pick && !shown) || badRange || loading}>
          Display Ledger
        </button>
        <strong className="stockmove__label" aria-label="Item">
          {label}
          {onHand && (
            <span className={`stockmove__onhand${onHand.stock < 0 || !onHand.stockCounted ? " is-negative" : ""}`} title={onHand.stockCounted ? undefined : NOT_COUNTED_HINT}>
              Stock on Hand: {stockText(onHand)} {onHand.stockCounted ? onHand.unit : "(not counted yet)"}
            </span>
          )}
        </strong>
        <fieldset className="stockmove__dates">
          <legend className="sr-only">Dates</legend>
          <label>
            Show
            <select className="input" aria-label="Show" value={period} onChange={(e) => choosePeriod(e.target.value as Period)}>
              {PERIODS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {period === "custom" && (
            <>
              <label>
                From
                <input type="date" className="input" aria-label="From" value={customFrom} max={customTo || today()} onChange={(e) => setCustomFrom(e.target.value)} />
              </label>
              <label>
                To
                <input type="date" className="input" aria-label="To" value={customTo} max={today()} onChange={(e) => setCustomTo(e.target.value)} />
              </label>
            </>
          )}
        </fieldset>
      </div>
      {badRange && <p className="salesview__warn">Check the dates: "To" must be on or after "From". Leave From empty to start at the first movement.</p>}
      {period === "custom" && !badRange && <p className="muted stockmove__hint">Pick the dates, then Display Ledger. An empty From starts at the first movement.</p>}
      </div>

      <div className="stockmove__body">
        <div className="stockmove__items" ref={listBox}>
          {listError && <ErrorBanner error={listError} onRetry={loadList} />}
          <table className="billgrid" aria-label="Items">
            <thead>
              <tr>
                <th>Description</th>
                <th>Code</th>
                <th className="num" title="Stock on Hand now">Stock on Hand</th>
              </tr>
            </thead>
            <tbody>
              {items === null && !listError && (
                <tr>
                  <td colSpan={3} className="billgrid__plain" role="status">
                    Loading…
                  </td>
                </tr>
              )}
              {items?.length === 0 && (
                <tr>
                  <td colSpan={3} className="billgrid__plain">
                    {query.trim() ? `No ${deleted ? "deleted " : ""}item matches "${query.trim()}".` : deleted ? "No deleted items: none was hidden from the lists." : "No items yet. Add them in Setup → Product Entry."}
                  </td>
                </tr>
              )}
              {items?.map((p) => (
                <tr
                  key={p.id}
                  data-id={p.id}
                  className={p.id === pick?.id ? "is-pick" : ""}
                  aria-selected={p.id === pick?.id}
                  onClick={() => choose(p)}
                >
                  <td className="stockmove__desc">{p.name}</td>
                  <td>{p.sku}</td>
                  <td className={`num${p.stock < 0 || !p.stockCounted ? " stockmove__neg" : ""}`} title={p.stockCounted ? undefined : NOT_COUNTED_HINT}>
                    {stockText(p)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {items && matches > items.length && (
            <p className="billing__more muted">
              Showing the first {items.length} of {matches.toLocaleString("en-PH")}. Type more of the description.
            </p>
          )}
        </div>

        <div className="stockmove__ledger">
          {error && <ErrorBanner error={error} onRetry={loadLedger} />}
          {ledger && !ledger.item.stockCounted && (
            <p className="banner banner--warn" role="note">
              Stock on Hand is NaN: {NOT_COUNTED_HINT} The lines below still show every sale and delivery.
            </p>
          )}
          {ledger?.difference != null && ledger.item.stockCounted && (
            <p className="banner banner--warn" role="note">
              Stock on Hand is {showQty(ledger.item.stock)} {ledger.item.unit}, but the movements add up to{" "}
              {showQty(ledger.item.stock - ledger.difference)}. Difference: {ledger.difference > 0 ? "+" : ""}
              {showQty(ledger.difference)}. Stock on Hand was not changed; correct it in Product Entry if the count is wrong.
            </p>
          )}
          <div className="stockmove__tools">
          <div className="segmented stockmove__view" role="group" aria-label="View">
            {(["table", "graph"] as const).map((v) => (
              <button key={v} type="button" className={`segmented__item${view === v ? " is-on" : ""}`} aria-pressed={view === v} onClick={() => setView(v)}>
                {v === "table" ? "Table" : "Graph"}
              </button>
            ))}
          </div>
          {item && (
            <button type="button" className="btn" onClick={() => setPrices(true)} title="Every price change, with a graph, and the prices it was sold at">
              Price history
            </button>
          )}
          </div>
          {view === "graph" && ledger && ledger.totalRows > 0 && (
            <div className="stockmove__chart">
              <StockChart rows={ledger.rows} unit={ledger.item.unit} />
            </div>
          )}
          {view === "graph" && !shown && <p className="muted stockmove__hint">Pick an item on the left, then Display Ledger.</p>}
          {view === "graph" && ledger && ledger.totalRows === 0 && <p className="muted stockmove__hint">No movement from {periodText}.</p>}
          {view === "table" && (
          <table className="billgrid billgrid--view" aria-label="Stock movement">
            <thead>
              <tr>
                <th>Date</th>
                <th>Inv. No.</th>
                <th>Customer / Supplier</th>
                <th className="num">Price</th>
                <th className="num">Qty-in</th>
                <th className="num">Qty-out</th>
                <th className="num">Avail Bal.</th>
                <th>Agent</th>
                <th>Sec no.</th>
                <th>Encoder</th>
                <th>Type</th>
              </tr>
            </thead>
            <tbody>
              {!shown && (
                <tr>
                  <td colSpan={11} className="muted">
                    Pick an item on the left, then Display Ledger.
                  </td>
                </tr>
              )}
              {shown && !ledger && !error && (
                <tr>
                  <td colSpan={11} className="muted" role="status">
                    Loading…
                  </td>
                </tr>
              )}
              {newestFirst.map((r, i) => (
                <tr key={i} className={r.opening ? "stockmove__opening" : ""}>
                  <td>{dateOf(r.atMs, r.opening)}</td>
                  <td>{r.reference}</td>
                  <td className="salesview__cust">{r.party}</td>
                  <td className="num">{r.opening ? "" : amount(r.priceCents)}</td>
                  <td className="num">{r.opening ? "" : showQty(r.qtyIn)}</td>
                  <td className="num">{r.opening ? "" : showQty(r.qtyOut)}</td>
                  <td className="num">{showQty(r.balance)}</td>
                  <td>{r.agent}</td>
                  <td>{r.secNo}</td>
                  <td>{r.encoder}</td>
                  <td>{r.kind}</td>
                </tr>
              ))}
              {ledger && ledger.totalRows === 0 && (
                <tr>
                  <td colSpan={11} className="muted">
                    No movement from {periodText}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          )}
          {ledger && ledger.totalRows > ledger.rows.length - 1 && (
            <p className="billing__more muted">
              Showing the newest {(ledger.rows.length - 1).toLocaleString("en-PH")} of {ledger.totalRows.toLocaleString("en-PH")} lines (the older ones are counted in Beg. Bal). Pick a shorter Show period, or Download CSV for every line.
            </p>
          )}
        </div>
      </div>

      <div className="stockmove__bottom">
        {saved && (
          <p className="muted" role="status">
            Saved to {saved}
          </p>
        )}
        <span className="salesview__spacer" />
        <button type="button" className="btn" onClick={() => window.print()} disabled={!ledger}>
          PRINT STOCK MOVEMENT
        </button>
        <button type="button" className="btn" onClick={() => void exportCsv()} disabled={!ledger || busy}>
          {busy ? "Saving…" : "Download CSV"}
        </button>
        <button type="button" className="btn" onClick={onExit}>
          Exit
        </button>
      </div>

      {prices && item && <PriceHistoryDialog product={item} onClose={() => setPrices(false)} />}

      {/* What PRINT STOCK MOVEMENT prints (hidden on screen). */}
      {ledger && (
        <div className="print-area print-only stockmove__print">
          <h2>{store?.storeName ?? "Store"}</h2>
          <p>
            Stock Movement · {ledger.item.name} ({ledger.item.sku}) · {periodText}
          </p>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Inv. No.</th>
                <th>Customer / Supplier</th>
                <th className="num">Price</th>
                <th className="num">Qty-in</th>
                <th className="num">Qty-out</th>
                <th className="num">Avail Bal.</th>
              </tr>
            </thead>
            <tbody>
              {newestFirst.map((r, i) => (
                <tr key={i}>
                  <td>{dateOf(r.atMs, r.opening)}</td>
                  <td>{r.reference}</td>
                  <td>{r.party}</td>
                  <td className="num">{r.opening ? "" : amount(r.priceCents)}</td>
                  <td className="num">{r.opening ? "" : showQty(r.qtyIn)}</td>
                  <td className="num">{r.opening ? "" : showQty(r.qtyOut)}</td>
                  <td className="num">{showQty(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
