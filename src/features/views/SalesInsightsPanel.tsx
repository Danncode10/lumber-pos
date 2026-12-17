import type { ItemInsights, ItemRank } from "../../lib/api";
import { qty as showQty } from "../../lib/format";
import { amount } from "../billing/format";

function stockBadge(stock: number | null, unit: string, reorderLevel: number) {
  if (stock === null) return <span className="ins__badge ins__badge--warn">Stock NaN</span>;
  const low = reorderLevel > 0 && stock <= reorderLevel;
  const out = stock <= 0;
  return (
    <span className={`ins__badge${out ? " ins__badge--danger" : low ? " ins__badge--warn" : ""}`}>
      {showQty(stock)} {unit} left{out ? " · Out" : low ? " · Low" : ""}
    </span>
  );
}

function pctWidth(value: number, max: number): string {
  if (max <= 0 || value <= 0) return "2%";
  return `${Math.max(4, Math.min(100, Math.round((value / max) * 100)))}%`;
}

/**
 * Visual Shop Insights panel inside Monitoring → View Sales Per Item: shows most profitable items, fastest-moving
 * items, most frequently restocked items, top customers, and low-margin pricing alerts at a glance for any period.
 */
export function SalesInsightsPanel({
  data,
  loading,
  rangeText,
  filterLabel,
  onPickProduct,
  onClearFilter,
  onShowTable,
}: {
  data: ItemInsights | null;
  loading: boolean;
  rangeText: string;
  filterLabel: string | null;
  onPickProduct: (id: number, label: string) => void;
  onClearFilter: () => void;
  onShowTable: () => void;
}) {
  if (loading && !data) {
    return (
      <div className="ins__empty muted" role="status">
        Loading shop insights…
      </div>
    );
  }
  if (!data) return null;

  const { summary, mostProfitable, fastestMoving, mostRestocked, topCustomers, lowMargin } = data;
  const maxProfit = Math.max(1, ...mostProfitable.map((x) => Math.max(0, x.profitCents)));
  const maxFast = Math.max(1, ...fastestMoving.map((x) => x.invoices));
  const maxRestock = Math.max(1, ...mostRestocked.map((x) => x.deliveries));
  const maxCust = Math.max(1, ...topCustomers.map((x) => Math.max(0, x.revenueCents)));

  const renderItemClick = (x: ItemRank | { productId: number; name: string; sku: string }) => () =>
    onPickProduct(x.productId, `${x.name} (${x.sku})`);

  return (
    <div className="ins">
      {filterLabel && (
        <div className="ins__focus">
          <span>
            Showing 1 item: <strong>{filterLabel}</strong>
          </span>
          <div className="ins__focus-actions">
            <button type="button" className="btn" onClick={onShowTable}>
              View sales in Table
            </button>
            <button type="button" className="btn btn--primary" onClick={onClearFilter}>
              ← Back to all items
            </button>
          </div>
        </div>
      )}

      <dl className="salesview__stats" aria-label="Insights summary">
        <div className="salesview__stat">
          <dt>Total Sales {filterLabel ? `· ${filterLabel}` : ""}</dt>
          <dd>{amount(summary.revenueCents)}</dd>
          <span className="ins__sub">Cost {amount(summary.costCents)}</span>
        </div>
        <div className="salesview__stat salesview__stat--profit">
          <dt>Total Profit &amp; Margin</dt>
          <dd>
            {amount(summary.profitCents)}{" "}
            <span className="ins__margin">{summary.marginPct.toFixed(1)}%</span>
          </dd>
          <span className="ins__sub">Profit share of every ₱100 sold</span>
        </div>
        <div className="salesview__stat">
          <dt>Sales Activity</dt>
          <dd>{summary.invoicesCount.toLocaleString("en-PH")} invoices</dd>
          <span className="ins__sub">
            {showQty(summary.qtySold)} units · {summary.uniqueItemsSold} items sold
          </span>
        </div>
        <div className="salesview__stat">
          <dt>Restock Deliveries</dt>
          <dd>{summary.restockDeliveries.toLocaleString("en-PH")} deliveries</dd>
          <span className="ins__sub">{rangeText}</span>
        </div>
      </dl>

      <div className="ins__grid">
        {!filterLabel && (
          <article className="ins__card">
            <header className="ins__head">
              <div>
                <h3>Most Profitable Items</h3>
                <p className="muted">Your biggest money-makers — protect their stock &amp; pricing.</p>
              </div>
            </header>
            {mostProfitable.length === 0 ? (
              <p className="muted ins__none">No sales in this period.</p>
            ) : (
              <ul className="ins__list">
                {mostProfitable.map((x, idx) => (
                  <li key={x.productId}>
                    <button type="button" className="ins__row" onClick={renderItemClick(x)} title="Click to inspect this item">
                      <div className="ins__top">
                        <span className="ins__name">
                          <span className="ins__rank">{idx + 1}</span>
                          {x.name}
                        </span>
                        <span className="ins__val strong">
                          {amount(x.profitCents)} <span className="ins__pct">{x.marginPct.toFixed(1)}%</span>
                        </span>
                      </div>
                      <div className="ins__track">
                        <span className="ins__bar ins__bar--profit" style={{ width: pctWidth(x.profitCents, maxProfit) }} />
                      </div>
                      <div className="ins__meta">
                        <span>
                          Sold {showQty(x.qty)} {x.unit} ({amount(x.revenueCents)})
                        </span>
                        {stockBadge(x.stock, x.unit, x.reorderLevel)}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>
        )}

        {!filterLabel && (
          <article className="ins__card">
            <header className="ins__head">
              <div>
                <h3>Fastest-Moving Items</h3>
                <p className="muted">Bought most often — watch for Low badges so you never run out.</p>
              </div>
            </header>
            {fastestMoving.length === 0 ? (
              <p className="muted ins__none">No sales in this period.</p>
            ) : (
              <ul className="ins__list">
                {fastestMoving.map((x, idx) => (
                  <li key={x.productId}>
                    <button type="button" className="ins__row" onClick={renderItemClick(x)} title="Click to inspect this item">
                      <div className="ins__top">
                        <span className="ins__name">
                          <span className="ins__rank">{idx + 1}</span>
                          {x.name}
                        </span>
                        <span className="ins__val strong">
                          {x.invoices} {x.invoices === 1 ? "sale" : "sales"} · {showQty(x.qty)} {x.unit}
                        </span>
                      </div>
                      <div className="ins__track">
                        <span className="ins__bar ins__bar--fast" style={{ width: pctWidth(x.invoices, maxFast) }} />
                      </div>
                      <div className="ins__meta">
                        <span>Sales {amount(x.revenueCents)}</span>
                        {stockBadge(x.stock, x.unit, x.reorderLevel)}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>
        )}

        <article className="ins__card">
          <header className="ins__head">
            <div>
              <h3>{filterLabel ? "Restock Deliveries for This Item" : "Most Frequently Restocked"}</h3>
              <p className="muted">
                {filterLabel
                  ? "Supplier deliveries of this item in the selected period."
                  : "Items you keep reordering — candidates for bulk buying or higher reorder levels."}
              </p>
            </div>
          </header>
          {mostRestocked.length === 0 ? (
            <p className="muted ins__none">No supplier deliveries in this period.</p>
          ) : (
            <ul className="ins__list">
              {mostRestocked.map((x, idx) => (
                <li key={x.productId}>
                  <button type="button" className="ins__row" onClick={renderItemClick(x)} title="Click to filter to this item">
                    <div className="ins__top">
                      <span className="ins__name">
                        <span className="ins__rank">{idx + 1}</span>
                        {x.name}
                      </span>
                      <span className="ins__val strong">
                        {x.deliveries} {x.deliveries === 1 ? "delivery" : "deliveries"} · +{showQty(x.qtyReceived)} {x.unit}
                      </span>
                    </div>
                    <div className="ins__track">
                      <span className="ins__bar ins__bar--restock" style={{ width: pctWidth(x.deliveries, maxRestock) }} />
                    </div>
                    <div className="ins__meta">
                      <span>Bought {amount(x.spendCents)}</span>
                      {stockBadge(x.stock, x.unit, x.reorderLevel)}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="ins__card">
          <header className="ins__head">
            <div>
              <h3>Top Customers{filterLabel ? " for This Item" : ""}</h3>
              <p className="muted">Biggest buyers in this period — who drives your volume.</p>
            </div>
          </header>
          {topCustomers.length === 0 ? (
            <p className="muted ins__none">No customer sales in this period.</p>
          ) : (
            <ul className="ins__list">
              {topCustomers.map((c, idx) => (
                <li key={`${c.customer}-${idx}`} className="ins__row ins__row--static">
                  <div className="ins__top">
                    <span className="ins__name">
                      <span className="ins__rank">{idx + 1}</span>
                      {c.customer}
                    </span>
                    <span className="ins__val strong">{amount(c.revenueCents)}</span>
                  </div>
                  <div className="ins__track">
                    <span className="ins__bar ins__bar--cust" style={{ width: pctWidth(c.revenueCents, maxCust) }} />
                  </div>
                  <div className="ins__meta">
                    <span>
                      {c.invoices} {c.invoices === 1 ? "invoice" : "invoices"} · {showQty(c.qty)} units
                    </span>
                    <span className="ins__badge">Profit {amount(c.profitCents)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>

      {lowMargin.length > 0 && (
        <article className="ins__card ins__card--warn">
          <header className="ins__head">
            <div>
              <h3>Pricing Watch · Low Margin (&lt; 8%) or Loss</h3>
              <p className="muted">Check these selling prices against your latest supplier cost in Setup → Product Entry.</p>
            </div>
          </header>
          <div className="ins__watch">
            {lowMargin.map((x) => (
              <button key={x.productId} type="button" className="ins__watch-item" onClick={renderItemClick(x)}>
                <span className="strong">{x.name}</span>
                <span className="muted">
                  Sold {amount(x.revenueCents)} · Cost {amount(x.costCents)}
                </span>
                <span className={`ins__badge ${x.profitCents <= 0 ? "ins__badge--danger" : "ins__badge--warn"}`}>
                  {amount(x.profitCents)} ({x.marginPct.toFixed(1)}%)
                </span>
              </button>
            ))}
          </div>
        </article>
      )}
    </div>
  );
}
