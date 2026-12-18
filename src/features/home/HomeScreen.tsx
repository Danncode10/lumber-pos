import { useCallback, useEffect, useState } from "react";
import { expensesApi, productsApi, type CashFlow, type LowStock, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dayRange, peso, qty, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { LogoBadge } from "../../components/Logo";
import { Icon, type IconName } from "../../components/Icon";
import type { MenuItem } from "../shell/menus";
import { menuOf } from "../shell/menus";
import { CheckIssuePanel } from "./CheckIssuePanel";
import { UtangPanel } from "./UtangPanel";
import { TabletSwitch } from "./TabletSwitch";
import { useIsAdmin } from "../auth/AuthGate";

/** Big buttons for the daily work, in the old program's words (each is also in the menu). */
const QUICK: { itemId: string; icon: IconName }[] = [
  { itemId: "sales-entry", icon: "cart" },
  { itemId: "purchase-entry", icon: "box" },
  { itemId: "expense-entry", icon: "receipt" },
  { itemId: "product-entry", icon: "tag" },
  { itemId: "view-sales", icon: "search" },
  { itemId: "sales-reports", icon: "layers" },
];

type Data = { flow: CashFlow; low: LowStock };

/** The main window: today at a glance and the daily work one click away. */
export function HomeScreen({ store, onPick }: { store: StoreSettings | null; onPick: (item: MenuItem) => void }) {
  // Today's sales and sales minus expenses are for the admin only (owner, 2026-12-18).
  const isAdmin = useIsAdmin();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [from, to] = dayRange(today());
      const [flow, low] = await Promise.all([expensesApi.cashFlow(from, to), productsApi.lowStock()]);
      setData({ flow, low });
    } catch (err) {
      setError(err as AppError);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const date = new Date().toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  return (
    <section className="home" aria-labelledby="home-title">
      <div className="home__hero">
        <LogoBadge size={84} />
        <div>
          <p className="home__date">{date}</p>
          <h1 id="home-title">{store?.storeName || "Big A Lumber and Hardware"}</h1>
          <p className="home__lead">Everything from the old menus is up top: Setup, Transaction, Monitoring, Report, Utility (Alt + the underlined letter).</p>
        </div>
        <TabletSwitch onOpenDevices={menuOf("connected-devices") ? () => onPick(menuOf("connected-devices")!.item) : null} />
      </div>

      {error && <ErrorBanner error={error} onRetry={() => void load()} />}

      {data && data.low.notCounted > 0 && (
        <div className="banner banner--warn home__nan" role="note">
          <span>
            <strong>
              {data.low.notCounted.toLocaleString("en-PH")} {data.low.notCounted === 1 ? "item has" : "items have"} Stock on Hand NaN (not counted yet).
            </strong>{" "}
            Count them in the shop and type the count in Product Entry (Edit → Stock on Hand). They can still be sold.
          </span>
          {menuOf("product-entry") && (
            <button type="button" className="btn" onClick={() => onPick(menuOf("product-entry")!.item)}>
              Open Product Entry
            </button>
          )}
        </div>
      )}

      <h2 className="home__title home__title--big">Daily work</h2>
      <div className="quick quick--big" aria-label="Daily work">
        {QUICK.map(({ itemId, icon }) => {
          const found = menuOf(itemId);
          if (!found) return null;
          return (
            <button key={itemId} type="button" className="quick__item" onClick={() => onPick(found.item)}>
              <span className="quick__icon">
                <Icon name={icon} size={30} />
              </span>
              <span className="quick__text">
                <strong>{found.item.label}</strong>
                <small>
                  {found.menu.label} menu{found.item.hint ? ` · ${found.item.hint}` : ""}
                </small>
              </span>
            </button>
          );
        })}
      </div>

      <div className="tiles" aria-live="polite">
        {isAdmin && (
        <div className="tile">
          <span className="tile__label">Sales today</span>
          <span className="tile__value">{data ? peso(data.flow.salesCents) : "…"}</span>
          <span className="tile__note">{data ? `${data.flow.salesCount} ${data.flow.salesCount === 1 ? "sale" : "sales"}` : "Loading…"}</span>
        </div>
        )}
        <div className="tile">
          <span className="tile__label">Expenses today</span>
          <span className="tile__value">{data ? peso(data.flow.expenseCents) : "…"}</span>
          <span className="tile__note">{data ? `${data.flow.expenseCount} entered` : "Loading…"}</span>
        </div>
        {isAdmin && (
        <div className="tile">
          <span className="tile__label">Sales minus expenses</span>
          <span className="tile__value">{data ? peso(data.flow.netCents) : "…"}</span>
          <span className="tile__note">today</span>
        </div>
        )}
        <div className="tile">
          <span className="tile__label">Low on stock</span>
          <span className={`tile__value${data && data.low.total > 0 ? " is-low" : ""}`}>{data ? data.low.total.toLocaleString("en-PH") : "…"}</span>
          <span className="tile__note">{data ? (data.low.total === 0 ? "nothing to reorder" : "items to reorder") : "Loading…"}</span>
        </div>
      </div>

      <h2 className="home__title">Utang to collect</h2>
      <UtangPanel onSeeAll={() => onPick(menuOf("charges")!.item)} />

      {data && data.low.total > 0 && (
        <>
          <h2 className="home__title">
            Low on stock{data.low.total > 8 ? ` (the 8 lowest of ${data.low.total.toLocaleString("en-PH")}; all in Reports)` : ""}
          </h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Item code</th>
                  <th>Description</th>
                  <th className="num">Stock on Hand</th>
                  <th className="num">Reorder at</th>
                </tr>
              </thead>
              <tbody>
                {data.low.items.slice(0, 8).map((p) => (
                  <tr key={p.id}>
                    <td>{p.sku}</td>
                    <td>{p.name}</td>
                    <td className="num is-low">
                      {qty(p.stock)} {p.unit}
                    </td>
                    <td className="num">{qty(p.reorderLevel)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <h2 className="home__title">Check Issue</h2>
      <CheckIssuePanel />

    </section>
  );
}
