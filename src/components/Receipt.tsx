import type { Sale, StoreSettings } from "../lib/api";
import { PAYMENT_LABELS, dateTime, peso, qty } from "../lib/format";

/**
 * Sales slip sized for 58/80 mm receipt printers (see `.receipt` in app.css; @media print
 * prints only this). It is NOT a BIR official receipt, and says so.
 */
export function Receipt({ sale, store }: { sale: Sale; store: StoreSettings | null }) {
  const t = sale.totals;
  return (
    <div className="receipt" aria-label={`Receipt ${sale.receiptNo}`}>
      <div className="receipt__head">
        <strong>{store?.storeName ?? "Store"}</strong>
        {store?.address && <span>{store.address}</span>}
        {store?.phone && <span>{store.phone}</span>}
        {store?.tin && <span>TIN {store.tin}</span>}
      </div>
      <div className="receipt__meta">
        <span>Sales slip #{sale.receiptNo}</span>
        <span>{dateTime(sale.createdAt)}</span>
        {sale.invRef && (
          <span>
            INV REF NO {sale.invRef} · {sale.invType}
            {sale.invType === "CHARGE" && sale.terms ? ` · ${sale.terms}` : ""}
          </span>
        )}
        {sale.customer && <span>Customer: {sale.customer}</span>}
        {sale.address && <span>{sale.address}</span>}
        {sale.poNumber && <span>P.O. No. {sale.poNumber}</span>}
      </div>

      <table className="receipt__items">
        <thead>
          <tr>
            <th className="num">Qty</th>
            <th>Unit</th>
            <th>Articles</th>
            <th className="num">Unit price</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((it, i) => (
            <tr key={i}>
              <td className="num">{qty(it.qty)}</td>
              <td>{it.unit}</td>
              <td>
                {it.name}
                {it.discountCents > 0 && (
                  <small>
                    <br />
                    less {peso(it.discountCents)}
                  </small>
                )}
              </td>
              <td className="num">{peso(it.priceCents)}</td>
              <td className="num">{peso(it.lineTotalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="receipt__totals">
        <dt>Subtotal</dt>
        <dd>{peso(t.subtotalCents)}</dd>
        {t.discountCents > 0 && (
          <>
            <dt>Discount</dt>
            <dd>−{peso(t.discountCents)}</dd>
          </>
        )}
        <dt className="strong">TOTAL</dt>
        <dd className="strong">{peso(t.totalCents)}</dd>
        {sale.paymentMethod === "Charge" ? (
          <>
            <dt>Charge (unpaid)</dt>
            <dd>{peso(t.totalCents)}</dd>
          </>
        ) : (
          <>
            <dt>{PAYMENT_LABELS[sale.paymentMethod]}</dt>
            <dd>{peso(sale.tenderedCents)}</dd>
          </>
        )}
        {sale.changeCents > 0 && (
          <>
            <dt>Change</dt>
            <dd>{peso(sale.changeCents)}</dd>
          </>
        )}
        {sale.reference && (
          <>
            <dt>Ref. no.</dt>
            <dd>{sale.reference}</dd>
          </>
        )}
        {t.withVat === false ? (
          <>
            <dt>Non-VAT sale</dt>
            <dd>{peso(t.totalCents)}</dd>
            <dt>VAT</dt>
            <dd>{peso(0)}</dd>
          </>
        ) : (
          <>
            <dt>VATable sales</dt>
            <dd>{peso(t.vatableCents)}</dd>
            <dt>VAT (12%)</dt>
            <dd>{peso(t.vatCents)}</dd>
          </>
        )}
      </dl>

      {sale.encodedBy && <p className="receipt__foot">Encoded by {sale.encodedBy}</p>}
      {store?.receiptFooter && <p className="receipt__foot">{store.receiptFooter}</p>}
      <p className="receipt__foot">THIS IS NOT AN OFFICIAL RECEIPT</p>
    </div>
  );
}
