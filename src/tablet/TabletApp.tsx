import { useCallback, useEffect, useRef, useState } from "react";
import type { CartLine, InvType, Product, Quote } from "../lib/api";
import type { AppError } from "../lib/errors";
import { peso, qty as showQty, stockText } from "../lib/format";
import { CHARGE_TERMS } from "../lib/terms";
import { ErrorBanner } from "../components/ErrorBanner";
import { LogoBadge } from "../components/Logo";
import { TABLET_LOGGED_OFF, tabletApi, type Me } from "./api";

/** How often the tablet tells the PC it is still there (Connected Devices shows it online). */
const HEARTBEAT_MS = 15_000;
const WALK_IN = "Cash / Walk-in";

/**
 * The cashier tablet (8.2): opened in a tablet's browser at the address Utility → Connected Devices shows on the
 * store PC. Log on, then sell: find items, tap to add, INV REF NO, CASH or CHARGE, SAVE. The PC saves it like
 * Customer Sales Entry (same prices from the database, stock down at once, Encode by = who is logged on).
 */
export function TabletApp() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  useEffect(() => {
    tabletApi
      .me()
      .then(setMe)
      .catch(() => setMe(null));
    const out = () => setMe(null);
    window.addEventListener(TABLET_LOGGED_OFF, out);
    return () => window.removeEventListener(TABLET_LOGGED_OFF, out);
  }, []);

  // Heartbeat: keeps the device "online" on the PC and notices a Disconnect.
  useEffect(() => {
    if (!me) return;
    const t = setInterval(() => void tabletApi.me().catch(() => {}), HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [me]);

  if (me === undefined) return <main className="tab tab--center muted">Connecting to the store PC…</main>;
  if (me === null) return <TabletLogOn onDone={setMe} />;
  return (
    <TabletSell
      me={me}
      onLogOff={() => {
        void tabletApi.logOff().finally(() => setMe(null));
      }}
    />
  );
}

function TabletLogOn({ onDone }: { onDone: (m: Me) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  return (
    <main className="tab tab--center">
      <form
        className="tab__card"
        aria-labelledby="tab-logon"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          tabletApi
            .logOn(username, password)
            .then(onDone)
            .catch((err: AppError) => {
              setError(err);
              setPassword("");
              setBusy(false);
            });
        }}
      >
        <div className="tab__brand">
          <LogoBadge size={72} />
          <div>
            <strong className="tab__big">BIG A</strong>
            <span>Lumber &amp; Hardware</span>
          </div>
        </div>
        <h1 id="tab-logon">User Validation</h1>
        <label className="tab__field">
          <span>Username</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" disabled={busy} />
        </label>
        <label className="tab__field">
          <span>Password</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" disabled={busy} />
        </label>
        {error && <ErrorBanner error={error} />}
        <button type="submit" className="tab__btn tab__btn--primary" disabled={busy || !username.trim() || !password}>
          {busy ? "Checking…" : "OK"}
        </button>
      </form>
    </main>
  );
}

type Line = { product: Product; qty: number };

function TabletSell({ me, onLogOff }: { me: Me; onLogOff: () => void }) {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<Product[] | null>(null);
  const [itemsError, setItemsError] = useState<AppError | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [invType, setInvType] = useState<InvType>("CASH");
  const [terms, setTerms] = useState("");
  const [customer, setCustomer] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const [invRef, setInvRef] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const req = useRef(0);

  const find = useCallback(async (text: string) => {
    const id = ++req.current;
    try {
      const page = await tabletApi.products(text.trim());
      if (id === req.current) {
        setItems(page.items.filter((p) => p.active));
        setItemsError(null);
      }
    } catch (e) {
      if (id === req.current) setItemsError(e as AppError);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void find(search), 200);
    return () => clearTimeout(t);
  }, [search, find]);

  // Prices and totals always come from the PC's database.
  useEffect(() => {
    if (lines.length === 0) {
      setQuote(null);
      return;
    }
    const cart: CartLine[] = lines.map((l) => ({ productId: l.product.id, qty: l.qty }));
    let live = true;
    tabletApi
      .quote(cart)
      .then((q) => live && setQuote(q))
      .catch((e: AppError) => live && setError(e));
    return () => {
      live = false;
    };
  }, [lines]);

  useEffect(() => {
    if (invType !== "CHARGE" || customer.trim().length < 2) return;
    const t = setTimeout(() => {
      tabletApi
        .customers(customer.trim())
        .then((cs) => setNames(cs.map((c) => c.name)))
        .catch(() => setNames([]));
    }, 250);
    return () => clearTimeout(t);
  }, [customer, invType]);

  const add = (p: Product) => {
    setDone(null);
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product.id === p.id);
      if (i < 0) return [...ls, { product: p, qty: 1 }];
      return ls.map((l, k) => (k === i ? { ...l, qty: l.qty + 1 } : l));
    });
  };
  const setQty = (id: number, q: number) => setLines((ls) => (q <= 0 ? ls.filter((l) => l.product.id !== id) : ls.map((l) => (l.product.id === id ? { ...l, qty: q } : l))));

  const missing =
    lines.length === 0 ? "Tap an item to add it." : !invRef.trim() ? "Type the INV REF NO (the number on the paper invoice)." : invType === "CHARGE" && !customer.trim() ? "A CHARGE invoice needs the CUSTOMER." : invType === "CHARGE" && !terms ? "Pick the TERMS." : null;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const sale = await tabletApi.checkout({
        lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
        discount: { kind: "none", value: 0 },
        payment: { method: invType === "CASH" ? "Cash" : "Charge", tenderedCents: 0, reference: "" },
        customer: invType === "CASH" ? WALK_IN : customer.trim(),
        withVat: true,
        invoice: { invRef: invRef.trim(), invType, terms: invType === "CASH" ? "CASH" : terms, poNumber: "", address: "", encodedBy: "", soldAt: null },
      });
      setDone(`Saved INV REF NO ${sale.invRef} · ${peso(sale.totals.totalCents)}`);
      setLines([]);
      setInvRef("");
      setCustomer("");
      setInvType("CASH");
      setTerms("");
      setAsking(false);
      void find(search);
    } catch (e) {
      setError(e as AppError);
      setAsking(false);
    } finally {
      setBusy(false);
    }
  };

  const priced = (id: number) => quote?.lines.find((l) => l.productId === id);

  return (
    <main className="tab">
      <header className="tab__top">
        <strong>{me.storeName || "Big A"}</strong>
        <span className="muted">
          {me.user.staffName} ({me.user.username})
        </span>
        <button type="button" className="tab__btn" onClick={onLogOff}>
          Log off
        </button>
      </header>
      <div className="tab__body">
        <section className="tab__items" aria-label="Items">
          <input className="tab__search" placeholder="Search item code or description…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search items" />
          {itemsError && <ErrorBanner error={itemsError} onRetry={() => void find(search)} />}
          {items === null && <p className="muted">Loading…</p>}
          {items?.length === 0 && <p className="muted">No item matches.</p>}
          <ul className="tab__list">
            {items?.map((p) => (
              <li key={p.id}>
                <button type="button" className="tab__item" onClick={() => add(p)}>
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {p.sku} · {stockText(p)} {p.unit}
                    </small>
                  </span>
                  <span className="tab__price">{peso(p.priceCents)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="tab__cart" aria-label="Invoice">
          <h2>Invoice</h2>
          {lines.length === 0 && <p className="muted">Tap an item on the left to add it.</p>}
          <ul className="tab__lines">
            {lines.map((l) => {
              const q = priced(l.product.id);
              return (
                <li key={l.product.id}>
                  <span className="tab__lname">
                    {l.product.name}
                    <small>{q ? `${peso(q.priceCents)} each` : ""}</small>
                  </span>
                  <span className="tab__qty">
                    <button type="button" className="tab__btn" aria-label={`Less ${l.product.name}`} onClick={() => setQty(l.product.id, l.qty - 1)}>
                      −
                    </button>
                    <input
                      inputMode="decimal"
                      aria-label={`Qty of ${l.product.name}`}
                      value={showQty(l.qty)}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n) && n >= 0) setQty(l.product.id, n);
                      }}
                    />
                    <button type="button" className="tab__btn" aria-label={`More ${l.product.name}`} onClick={() => setQty(l.product.id, l.qty + 1)}>
                      +
                    </button>
                  </span>
                  <span className="tab__amt">{q ? peso(q.lineTotalCents) : ""}</span>
                </li>
              );
            })}
          </ul>
          <p className="tab__total">
            TOTAL DUE <strong aria-label="TOTAL DUE">{peso(quote?.totals.totalCents ?? 0)}</strong>
          </p>

          <div className="tab__form">
            <div className="tab__toggle" role="radiogroup" aria-label="INV TYPE">
              {(["CASH", "CHARGE"] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={invType === t} className={`tab__btn${invType === t ? " tab__btn--primary" : ""}`} onClick={() => setInvType(t)}>
                  {t}
                </button>
              ))}
            </div>
            <label className="tab__field">
              <span>INV REF NO</span>
              <input value={invRef} onChange={(e) => setInvRef(e.target.value)} />
            </label>
            {invType === "CHARGE" && (
              <>
                <label className="tab__field">
                  <span>CUSTOMER</span>
                  <input list="tab-customers" value={customer} onChange={(e) => setCustomer(e.target.value)} />
                  <datalist id="tab-customers">
                    {names.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </label>
                <label className="tab__field">
                  <span>TERMS</span>
                  <select value={terms} onChange={(e) => setTerms(e.target.value)}>
                    <option value="">—</option>
                    {CHARGE_TERMS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </div>
          {error && <ErrorBanner error={error} />}
          {done && (
            <p className="tab__done" role="status">
              {done}
            </p>
          )}
          {missing && lines.length > 0 && <p className="muted">{missing}</p>}
          <div className="tab__actions">
            <button type="button" className="tab__btn" disabled={lines.length === 0 || busy} onClick={() => setLines([])}>
              Clear
            </button>
            <button type="button" className="tab__btn tab__btn--primary" disabled={missing !== null || busy} onClick={() => setAsking(true)}>
              SAVE
            </button>
          </div>
        </section>
      </div>

      {asking && (
        <div className="tab__backdrop" role="dialog" aria-modal="true" aria-label="Billing">
          <div className="tab__card">
            <h2>Billing</h2>
            <p>Are you sure all details are correct and final?</p>
            <p className="muted">
              INV REF NO {invRef.trim()} · {invType}
              {invType === "CHARGE" ? ` · ${customer.trim()} · ${terms}` : ""} · TOTAL DUE {peso(quote?.totals.totalCents ?? 0)}
            </p>
            <div className="tab__actions">
              <button type="button" className="tab__btn" disabled={busy} onClick={() => setAsking(false)}>
                No
              </button>
              <button type="button" className="tab__btn tab__btn--primary" disabled={busy} onClick={() => void save()}>
                {busy ? "Saving…" : "Yes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
