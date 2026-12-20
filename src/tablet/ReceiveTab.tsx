import { useCallback, useEffect, useRef, useState } from "react";
import type { InvType, PartyRow, Product } from "../lib/api";
import type { AppError } from "../lib/errors";
import { peso, qty as showQty, toCents } from "../lib/format";
import { ErrorBanner } from "../components/ErrorBanner";
import { Icon } from "../components/Icon";
import { tabletApi } from "./api";
import { ConfirmClear, ItemFacts, ListState, MoreOnScroll, SearchBox, StockBadge, useItems } from "./items";

type Line = { product: Product; qty: string; cost: string; retail: string };

const money = (cents: number) => (cents / 100).toFixed(2);

/**
 * Receive (owner, 2026-12-18): a cashier logs stock that came from a supplier, like Transaction → Purchase Entry:
 * SUPPLIER (or "+ Add supplier"), INV REF NO of their receipt, CASH or CHARGE, then each item's Qty, Unit Price
 * (cost) and Retail. SAVE adds the stock at once; Encode by is who is logged on.
 */
export function ReceiveTab() {
  const [search, setSearch] = useState("");
  const list = useItems(search);
  const [lines, setLines] = useState<Line[]>([]);
  const [supplier, setSupplier] = useState("");
  const [choosingSupplier, setChoosingSupplier] = useState(false);
  const [invRef, setInvRef] = useState("");
  const [invType, setInvType] = useState<InvType>("CASH");
  const [days, setDays] = useState("30");
  const [asking, setAsking] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);


  const add = (p: Product) => {
    setDone(null);
    setLines((ls) => (ls.some((l) => l.product.id === p.id) ? ls : [...ls, { product: p, qty: "1", cost: money(p.costCents), retail: money(p.priceCents) }]));
  };
  const edit = (id: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.product.id === id ? { ...l, ...patch } : l)));
  const bump = (id: number, delta: number) => {
    setDone(null);
    setLines((ls) =>
      ls.flatMap((l) => {
        if (l.product.id !== id) return [l];
        const cur = Number(l.qty);
        const next = Math.round(((Number.isFinite(cur) ? cur : 0) + delta) * 1000) / 1000;
        return next <= 0 ? [] : [{ ...l, qty: showQty(next).replace(/,/g, "") }];
      }),
    );
  };

  const parsed = lines.map((l) => ({ l, q: Number(l.qty), cost: toCents(l.cost), retail: toCents(l.retail) }));
  const badLine = parsed.find((x) => !Number.isFinite(x.q) || x.q <= 0 || x.cost === null || x.retail === null);
  const total = parsed.reduce((sum, x) => sum + (x.cost ?? 0) * (Number.isFinite(x.q) ? x.q : 0), 0);

  const missing = !supplier.trim()
    ? "Pick the SUPPLIER."
    : !invRef.trim()
        ? "Type the INV REF NO (the number on their receipt)."
        : lines.length === 0
          ? "Tap the items that came in."
          : badLine
            ? `Check ${badLine.l.product.name}: Qty, Unit Price and Retail must be numbers.`
            : null;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await tabletApi.receive({
        lines: parsed.map((x) => ({ productId: x.l.product.id, qty: x.q, costCents: x.cost ?? 0, retailCents: x.retail ?? 0, freightCents: 0 })),
        invRef: invRef.trim(),
        invType,
        poNumber: "",
        termsDays: invType === "CHARGE" ? Number(days) || 0 : 0,
        supplier: supplier.trim(),
        purchasedAt: null,
        encodedBy: "",
      });
      setDone(`Saved delivery ${p.invRef} from ${p.supplier} · ${p.items.length} ${p.items.length === 1 ? "item" : "items"} added to stock`);
      setLines([]);
      setInvRef("");
      setAsking(false);
      setShowForm(false);
      list.reload();
    } catch (e) {
      setError(e as AppError);
      setAsking(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`tsell${showForm ? " is-invoice" : ""}`}>
      <section className="tsell__items" aria-label="Items that came in">
        <SearchBox value={search} onChange={setSearch} label="Search items to receive" />
        {done && (
          <p className="tdone" role="status">
            <Icon name="check" size={18} /> {done}
          </p>
        )}
        <ListState items={list.items} error={list.error} onRetry={list.reload} empty="No item matches. Try fewer letters or the item code." />
        <ul className="tlist">
          {list.items?.map((p) => {
            const picked = lines.find((l) => l.product.id === p.id);
            if (!picked) {
              return (
                <li key={p.id}>
                  <button type="button" className="titem titem--slim" onClick={() => add(p)} aria-label={`Receive ${p.name}`}>
                    <span className="titem__main">
                      <strong className="titem__name">{p.name}</strong>
                      <span className="titem__code">
                        {p.sku}
                        {p.location ? ` · Stante ${p.location}` : ""}
                      </span>
                      <ItemFacts p={p} />
                    </span>
                    <span className="titem__side">
                      <StockBadge p={p} />
                      <span className="titem__add" aria-hidden="true">
                        + Add
                      </span>
                    </span>
                  </button>
                </li>
              );
            }
            return (
              <li key={p.id}>
                <div className="titem titem--slim is-picked titem--row">
                  <div className="titem__main">
                    <strong className="titem__name">{p.name}</strong>
                    <span className="titem__code">
                      {p.sku}
                      {p.location ? ` · Stante ${p.location}` : ""}
                    </span>
                    <ItemFacts p={p} />
                  </div>
                  <div className="titem__side">
                    <StockBadge p={p} />
                    <div className="tstep" role="group" aria-label={`Qty of ${p.name} to receive`}>
                      <button type="button" className="tstep__btn" aria-label={`One less ${p.name}`} onClick={() => bump(p.id, -1)}>
                        −
                      </button>
                      <input
                        className="tstep__in"
                        inputMode="decimal"
                        aria-label={`Choose qty of ${p.name}`}
                        value={picked.qty}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => edit(p.id, { qty: e.target.value })}
                      />
                      <button type="button" className="tstep__btn" aria-label={`One more ${p.name}`} onClick={() => bump(p.id, 1)}>
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {list.items && <MoreOnScroll shown={list.items.length} total={list.total} busy={list.more} onMore={list.next} />}
      </section>

      <section className="tsell__invoice tpanel" aria-label="Delivery">
        <div className="tpanel__head">
          <h2>Delivery from a supplier</h2>
          <button type="button" className="tbtn tbtn--primary tsell__back" onClick={() => setShowForm(false)}>
            <Icon name="back" size={22} /> Back to items
          </button>
        </div>
        <div className="tform">
          <div className="tfield">
            <span id="tab-supplier-label">SUPPLIER</span>
            <button type="button" className="tpickbox" aria-labelledby="tab-supplier-label" aria-describedby="tab-supplier-now" onClick={() => setChoosingSupplier(true)}>
              <span id="tab-supplier-now" className={supplier ? "" : "tmuted"}>
                {supplier || "Tap to pick the supplier"}
              </span>
              <span className="tpickbox__go">Suppliers ›</span>
            </button>
          </div>
          <label className="tfield">
            <span>INV REF NO</span>
            <input value={invRef} onChange={(e) => setInvRef(e.target.value)} placeholder="Number on their receipt" />
          </label>
          <div className="tseg" role="radiogroup" aria-label="INV TYPE">
            {(["CASH", "CHARGE"] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={invType === t} className={invType === t ? "is-on" : ""} onClick={() => setInvType(t)}>
                {t}
              </button>
            ))}
          </div>
          {invType === "CHARGE" && (
            <label className="tfield">
              <span>TERMS (days)</span>
              <input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            </label>
          )}
        </div>

        {lines.length === 0 ? (
          <p className="tmuted">Tap the items that came in. Each starts at Qty 1 with its Unit Price and Retail.</p>
        ) : (
          <ul className="trecv">
            {lines.map((l) => (
              <li key={l.product.id}>
                <div className="trecv__head">
                  <strong>{l.product.name}</strong>
                  <button type="button" className="tbtn tbtn--ghost tbtn--small" aria-label={`Remove ${l.product.name}`} onClick={() => setLines((ls) => ls.filter((x) => x.product.id !== l.product.id))}>
                    Remove
                  </button>
                </div>
                <div className="trecv__boxes">
                  <label className="tfield">
                    <span>Qty</span>
                    <input inputMode="decimal" aria-label={`Qty of ${l.product.name}`} value={l.qty} onFocus={(e) => e.target.select()} onChange={(e) => edit(l.product.id, { qty: e.target.value })} />
                  </label>
                  <label className="tfield">
                    <span>Unit</span>
                    <input value={l.product.unit} readOnly tabIndex={-1} />
                  </label>
                  <label className="tfield">
                    <span>Unit Price</span>
                    <input inputMode="decimal" aria-label={`Unit Price of ${l.product.name}`} value={l.cost} onFocus={(e) => e.target.select()} onChange={(e) => edit(l.product.id, { cost: e.target.value })} />
                  </label>
                  <label className="tfield">
                    <span>Retail</span>
                    <input inputMode="decimal" aria-label={`Retail of ${l.product.name}`} value={l.retail} onFocus={(e) => e.target.select()} onChange={(e) => edit(l.product.id, { retail: e.target.value })} />
                  </label>
                </div>
              </li>
            ))}
          </ul>
        )}

        <p className="ttotal">
          <span>TOTAL</span>
          <strong aria-label="Delivery total">{peso(Math.round(total))}</strong>
        </p>
        {error && <ErrorBanner error={error} />}
        {missing && (lines.length > 0 || supplier) && <p className="tmuted">{missing}</p>}
        <div className="tactions">
          <button type="button" className="tbtn tbtn--ghost" disabled={lines.length === 0 || busy} onClick={() => setClearing(true)}>
            Clear
          </button>
          <button type="button" className="tbtn tbtn--primary tbtn--wide" disabled={missing !== null || busy} onClick={() => setAsking(true)}>
            SAVE
          </button>
        </div>
      </section>
      {clearing && (
        <ConfirmClear
          what={`The ${lines.length} ${lines.length === 1 ? "item" : "items"} on this delivery will be cleared. Nothing is saved.`}
          onYes={() => (setLines([]), setClearing(false))}
          onNo={() => setClearing(false)}
        />
      )}

      {/* Phones and narrow tablets: the delivery's details are one tap away at the bottom. */}
      {!showForm && (
        <button type="button" className="tcartbar" onClick={() => setShowForm(true)}>
          <span>
            {lines.length} {lines.length === 1 ? "item" : "items"}
          </span>
          <strong>{peso(Math.round(total))}</strong>
          <span>Delivery ›</span>
        </button>
      )}

      {choosingSupplier && (
        <SupplierPicker
          onPick={(name) => {
            setSupplier(name);
            setChoosingSupplier(false);
          }}
          onClose={() => setChoosingSupplier(false)}
        />
      )}

      {asking && (
        <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="Save delivery">
          <div className="tpanel tdialog">
            <h2>Save delivery</h2>
            <p>Are you sure all details are correct and final? The stock goes up at once.</p>
            <p className="tmuted">
              {supplier.trim()} · INV REF NO {invRef.trim()} · {invType} · {lines.length} {lines.length === 1 ? "item" : "items"} · {peso(Math.round(total))}
            </p>
            <ul className="tmuted">
              {parsed.map((x) => (
                <li key={x.l.product.id}>
                  {showQty(x.q)} {x.l.product.unit} {x.l.product.name}
                </li>
              ))}
            </ul>
            <div className="tactions">
              <button type="button" className="tbtn tbtn--ghost" disabled={busy} onClick={() => setAsking(false)}>
                No
              </button>
              <button type="button" className="tbtn tbtn--primary tbtn--wide" disabled={busy} onClick={() => void save()}>
                {busy ? "Saving…" : "Yes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * SUPPLIER: the store's suppliers by name, 30 at a time (more with Show more); typing finds them. One that isn't in the
 * list yet: "+ Add supplier" saves it now (Activity Log: Supplier added) and picks it. A real list, not a browser
 * suggestion list: those don't show on many phones and tablets (the store, 2026-12-20).
 */
function SupplierPicker({ onPick, onClose }: { onPick: (name: string) => void; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<PartyRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const req = useRef(0);

  const load = useCallback((text: string) => {
    const n = ++req.current;
    setError(null);
    tabletApi
      .suppliers(text.trim())
      .then((p) => {
        if (n !== req.current) return;
        setRows(p.items);
        setTotal(p.total);
      })
      .catch((e: AppError) => n === req.current && setError(e));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(search), search ? 250 : 0);
    return () => clearTimeout(t);
  }, [search, load]);
  const next = () => {
    if (!rows || more) return;
    setMore(true);
    tabletApi
      .suppliers(search.trim(), rows.length)
      .then((p) => setRows((old) => [...(old ?? []), ...p.items]))
      .catch((e: AppError) => setError(e))
      .finally(() => setMore(false));
  };
  const typed = search.trim().replace(/\s+/g, " ");
  const known = !!rows?.some((s) => s.name.trim().toLowerCase() === typed.toLowerCase());
  const add = () => {
    setAdding(true);
    setError(null);
    tabletApi
      .addSupplier(typed)
      .then((s) => onPick(s.name))
      .catch((e: AppError) => setError(e))
      .finally(() => setAdding(false));
  };

  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="Suppliers" onClick={adding ? undefined : onClose}>
      <div className="tpanel tpicker" onClick={(e) => e.stopPropagation()}>
        <div className="tpanel__head">
          <h2>Suppliers</h2>
          <button type="button" className="tbtn tbtn--ghost" disabled={adding} onClick={onClose}>
            Close
          </button>
        </div>
        <SearchBox value={search} onChange={setSearch} label="Search suppliers" placeholder="Type a name to find or add" />
        <ul className="tpicker__list">
          {typed && rows && !known && (
            <li>
              <button type="button" className="tpicker__row tpicker__row--new" disabled={adding} onClick={add}>
                <strong>{adding ? "Adding…" : `+ Add supplier: ${typed}`}</strong>
                <span className="tmuted">Not in the list yet: adds it and picks it</span>
              </button>
            </li>
          )}
          {rows?.map((s) => (
            <li key={s.id}>
              <button type="button" className="tpicker__row" onClick={() => onPick(s.name)}>
                <strong>{s.name}</strong>
                {(s.address || s.contact) && <span className="tmuted">{[s.address, s.contact].filter(Boolean).join(" · ")}</span>}
              </button>
            </li>
          ))}
        </ul>
        {error && <ErrorBanner error={error} onRetry={() => load(search)} />}
        {!rows && !error && <p className="tmuted tcenter">Loading suppliers…</p>}
        {rows?.length === 0 && !typed && <p className="tmuted tcenter">No suppliers yet. Type a name to add one.</p>}
        {rows && rows.length < total && (
          <button type="button" className="tbtn" disabled={more} onClick={next}>
            {more ? "Loading…" : "Show more suppliers"}
          </button>
        )}
      </div>
    </div>
  );
}
