import type { PurchaseInsights } from "../../lib/api";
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
 * Visual Supplier Purchase Insights panel inside Monitoring → View Supplier Purchase Entry:
 * shows top suppliers by spend, biggest spend items, most frequently restocked items, highest freight costs,
 * and a Supplier Price Hike Watch when unit costs jumped ≥ 5% in the selected period.
 */
export function PurchaseInsightsPanel({
  data,
  loading,
  rangeText,
  filterLabel,
  onPickSupplier,
  onClearFilter,
  onShowTable,
}: {
  data: PurchaseInsights | null;
  loading: boolean;
  rangeText: string;
  filterLabel: string | null;
  onPickSupplier: (id: number, label: string) => void;
  onClearFilter: () => void;
  onShowTable: () => void;
}) {
  if (loading && !data) {
    return (
      <div className="ins__empty muted" role="status">
        Loading purchase insights…
      </div>
    );
  }
  if (!data) return null;

  const { summary, topSuppliers, topSpendItems, mostRestocked, topFreight, costHikes } = data;
  const maxSup = Math.max(1, ...topSuppliers.map((x) => Math.max(0, x.spendCents)));
  const maxSpendItem = Math.max(1, ...topSpendItems.map((x) => Math.max(0, x.spendCents)));
  const maxRestock = Math.max(1, ...mostRestocked.map((x) => x.deliveries));
  const maxFreight = Math.max(1, ...topFreight.map((x) => Math.max(0, x.freightCents)));

  return (
    <div className="ins">
      {filterLabel && (
        <div className="ins__focus">
          <span>
            Showing 1 supplier: <strong>{filterLabel}</strong>
          </span>
          <div className="ins__focus-actions">
            <button type="button" className="btn" onClick={onShowTable}>
              View deliveries in Table
            </button>
            <button type="button" className="btn btn--primary" onClick={onClearFilter}>
              ← Back to all suppliers
            </button>
          </div>
        </div>
      )}

      <dl className="salesview__stats" aria-label="Purchase insights summary">
        <div className="salesview__stat salesview__stat--profit">
          <dt>Total Purchased</dt>
          <dd>{amount(summary.spendCents)}</dd>
          <span className="ins__sub">
            Cash {amount(summary.cashCents)} · Charge {amount(summary.creditCents)}
          </span>
        </div>
        <div className="salesview__stat">
          <dt>Total Freight</dt>
          <dd>
            {amount(summary.freightCents)}{" "}
            {summary.spendCents > 0 && <span className="ins__margin">{summary.freightPct.toFixed(1)}%</span>}
          </dd>
          <span className="ins__sub">Share of purchase spend</span>
        </div>
        <div className="salesview__stat">
          <dt>Deliveries Received</dt>
          <dd>{summary.deliveriesCount.toLocaleString("en-PH")} deliveries</dd>
          <span className="ins__sub">
            +{showQty(summary.qtyReceived)} units · {summary.uniqueItems} items
          </span>
        </div>
        <div className="salesview__stat">
          <dt>Active Suppliers</dt>
          <dd>{summary.suppliersCount.toLocaleString("en-PH")} suppliers</dd>
          <span className="ins__sub">{rangeText}</span>
        </div>
      </dl>

      <div className="ins__grid">
        {!filterLabel && (
          <article className="ins__card">
            <header className="ins__head">
              <div>
                <h3>Top Suppliers by Spend</h3>
                <p className="muted">Where your buying budget goes — use this to negotiate bulk discounts.</p>
              </div>
            </header>
            {topSuppliers.length === 0 ? (
              <p className="muted ins__none">No supplier deliveries in this period.</p>
            ) : (
              <ul className="ins__list">
                {topSuppliers.map((s, idx) => (
                  <li key={s.supplierId}>
                    <button type="button" className="ins__row" onClick={() => onPickSupplier(s.supplierId, s.supplier)} title="Click to inspect this supplier">
                      <div className="ins__top">
                        <span className="ins__name">
                          <span className="ins__rank">{idx + 1}</span>
                          {s.supplier}
                        </span>
                        <span className="ins__val strong">
                          {amount(s.spendCents)} <span className="ins__pct">{s.sharePct.toFixed(1)}%</span>
                        </span>
                      </div>
                      <div className="ins__track">
                        <span className="ins__bar ins__bar--profit" style={{ width: pctWidth(s.spendCents, maxSup) }} />
                      </div>
                      <div className="ins__meta">
                        <span>
                          {s.deliveries} {s.deliveries === 1 ? "delivery" : "deliveries"} · Cash {amount(s.cashCents)} · Charge {amount(s.creditCents)}
                        </span>
                        {s.freightCents > 0 && <span className="ins__badge">Freight {amount(s.freightCents)}</span>}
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
              <h3>Biggest Spend by Item</h3>
              <p className="muted">Products tying up the most cash — check stock left before reordering.</p>
            </div>
          </header>
          {topSpendItems.length === 0 ? (
            <p className="muted ins__none">No items delivered in this period.</p>
          ) : (
            <ul className="ins__list">
              {topSpendItems.map((x, idx) => (
                <li key={x.productId} className="ins__row ins__row--static">
                  <div className="ins__top">
                    <span className="ins__name">
                      <span className="ins__rank">{idx + 1}</span>
                      {x.name}
                    </span>
                    <span className="ins__val strong">{amount(x.spendCents)}</span>
                  </div>
                  <div className="ins__track">
                    <span className="ins__bar ins__bar--fast" style={{ width: pctWidth(x.spendCents, maxSpendItem) }} />
                  </div>
                  <div className="ins__meta">
                    <span>
                      +{showQty(x.qtyReceived)} {x.unit} across {x.deliveries} {x.deliveries === 1 ? "delivery" : "deliveries"}
                    </span>
                    {stockBadge(x.stock, x.unit, x.reorderLevel)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="ins__card">
          <header className="ins__head">
            <div>
              <h3>Most Frequently Restocked Items</h3>
              <p className="muted">Items reordered again and again — buy in bigger batches to save freight.</p>
            </div>
          </header>
          {mostRestocked.length === 0 ? (
            <p className="muted ins__none">No supplier deliveries in this period.</p>
          ) : (
            <ul className="ins__list">
              {mostRestocked.map((x, idx) => (
                <li key={x.productId} className="ins__row ins__row--static">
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
                    <span>Total bought {amount(x.spendCents)}</span>
                    {stockBadge(x.stock, x.unit, x.reorderLevel)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>

        {!filterLabel && (
          <article className="ins__card">
            <header className="ins__head">
              <div>
                <h3>Highest Freight Costs</h3>
                <p className="muted">Suppliers with the highest delivery charges in this period.</p>
              </div>
            </header>
            {topFreight.length === 0 ? (
              <p className="muted ins__none">No freight charges recorded in this period.</p>
            ) : (
              <ul className="ins__list">
                {topFreight.map((s, idx) => (
                  <li key={s.supplierId}>
                    <button type="button" className="ins__row" onClick={() => onPickSupplier(s.supplierId, s.supplier)} title="Click to inspect this supplier">
                      <div className="ins__top">
                        <span className="ins__name">
                          <span className="ins__rank">{idx + 1}</span>
                          {s.supplier}
                        </span>
                        <span className="ins__val strong">{amount(s.freightCents)}</span>
                      </div>
                      <div className="ins__track">
                        <span className="ins__bar ins__bar--cust" style={{ width: pctWidth(s.freightCents, maxFreight) }} />
                      </div>
                      <div className="ins__meta">
                        <span>
                          {s.deliveries} {s.deliveries === 1 ? "delivery" : "deliveries"} · Spend {amount(s.spendCents)}
                        </span>
                        <span className="ins__badge">
                          {s.spendCents > 0 ? `${((s.freightCents / s.spendCents) * 100).toFixed(1)}% of bill` : "—"}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>
        )}
      </div>

      {costHikes.length > 0 && (
        <article className="ins__card ins__card--warn">
          <header className="ins__head">
            <div>
              <h3>Supplier Price Hike Watch (+5% or more)</h3>
              <p className="muted">Unit costs went up across deliveries in this period — check if your retail price should adjust too.</p>
            </div>
          </header>
          <div className="ins__watch">
            {costHikes.map((h) => (
              <div key={h.productId} className="ins__watch-item">
                <span className="strong">{h.name}</span>
                <span className="muted">
                  {amount(h.firstCostCents)} → {amount(h.lastCostCents)} per {h.unit} ({h.deliveries} deliveries)
                </span>
                <span className="ins__badge ins__badge--warn">+{h.changePct.toFixed(1)}% cost hike</span>
              </div>
            ))}
          </div>
        </article>
      )}
    </div>
  );
}
