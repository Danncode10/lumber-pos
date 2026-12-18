import { useCallback, useEffect, useState } from "react";
import type { EditInvoice, EditLine, Sale } from "../lib/api";
import type { AppError } from "../lib/errors";
import { peso, qty as showQty } from "../lib/format";
import { ErrorBanner } from "../components/ErrorBanner";
import { Icon } from "../components/Icon";
import { tabletApi } from "./api";
import { QtySheet } from "./SellTab";

const when = (ms: number) =>
  new Date(ms).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Invoices (owner, 2026-12-18): a cashier fixes a saved invoice on the tablet, like Edit/Delete Cust. Sales Entry on
 * the PC: the invoices of the last 60 days newest first (or type the INV REF NO), tap one, tap an item to change its
 * Qty or take it off. Stock follows at once and the Activity Log keeps old → new with who did it. Deleting a whole
 * invoice stays on the PC for encoders and the admin.
 */
export function InvoicesTab() {
  const [rows, setRows] = useState<Sale[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<AppError | null>(null);
  const [more, setMore] = useState(false);
  const [ref, setRef] = useState("");
  const [finding, setFinding] = useState(false);
  const [findError, setFindError] = useState<AppError | null>(null);
  const [open, setOpen] = useState<EditInvoice | null>(null);

  const load = useCallback((from: number) => {
    setError(null);
    if (from > 0) setMore(true);
    tabletApi
      .invoices(from)
      .then((p) => {
        setRows((old) => (from === 0 ? p.items : [...(old ?? []), ...p.items]));
        setTotal(p.total);
      })
      .catch((e: AppError) => setError(e))
      .finally(() => setMore(false));
  }, []);
  useEffect(() => load(0), [load]);

  const openRef = (invRef: string) => {
    if (!invRef.trim()) return;
    setFinding(true);
    setFindError(null);
    tabletApi
      .invoice(invRef.trim())
      .then(setOpen)
      .catch((e: AppError) => setFindError(e))
      .finally(() => setFinding(false));
  };
  const withInvRef = rows?.filter((s) => s.invRef) ?? null;

  return (
    <div className="tstockpage">
      <form
        className="tinvfind"
        onSubmit={(e) => {
          e.preventDefault();
          openRef(ref);
        }}
      >
        <label className="tfield">
          <span>INV REF NO</span>
          <input inputMode="numeric" enterKeyHint="go" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Type the number on the paper invoice" />
        </label>
        <button type="submit" className="tbtn tbtn--primary" disabled={!ref.trim() || finding}>
          {finding ? "Opening…" : "Open"}
        </button>
      </form>
      {findError && <ErrorBanner error={findError} />}
      <h2 className="tsection">Invoices of the last 60 days</h2>
      <p className="tmuted tnote">
        The tablet fixes invoices of the last 60 days. An older one is fixed on the PC: Transaction → Edit/Delete Cust. Sales Entry (encoder or admin).
      </p>
      {error && <ErrorBanner error={error} onRetry={() => load(0)} />}
      {!withInvRef && !error && <p className="tmuted tcenter">Loading invoices…</p>}
      {withInvRef?.length === 0 && <p className="tmuted tcenter">No invoices in the last 60 days.</p>}
      <ul className="tlist">
        {withInvRef?.map((s) => (
          <li key={s.id}>
            <button type="button" className="titem" onClick={() => openRef(s.invRef)} aria-label={`Invoice ${s.invRef}`}>
              <span className="titem__main">
                <strong className="titem__name">INV REF NO {s.invRef}</strong>
                <span className="titem__code">
                  {when(s.createdAt)} · {s.customer || "Cash / Walk-in"} · {s.invType || "CASH"}
                  {s.encodedBy ? ` · by ${s.encodedBy}` : ""}
                </span>
              </span>
              <span className="titem__side">
                <strong className="tinv__total">{peso(s.totals.totalCents)}</strong>
                <span className="titem__add" aria-hidden="true">
                  Fix ›
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {rows && rows.length < total && (
        <div className="tcenter">
          <button type="button" className="tbtn tbtn--ghost" disabled={more} onClick={() => load(rows.length)}>
            {more ? "Loading…" : "Show more invoices"}
          </button>
        </div>
      )}
      {open && (
        <InvoiceSheet
          invoice={open}
          onChanged={(inv) => {
            setOpen(inv);
            load(0);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function InvoiceSheet({ invoice, onChanged, onClose }: { invoice: EditInvoice; onChanged: (inv: EditInvoice) => void; onClose: () => void }) {
  const [line, setLine] = useState<EditLine | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [removing, setRemoving] = useState<EditLine | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const run = (work: () => Promise<EditInvoice>, said: string) => {
    setBusy(true);
    setError(null);
    work()
      .then((inv) => {
        onChanged(inv);
        setDone(said);
        setLine(null);
        setRemoving(null);
      })
      .catch((e: AppError) => setError(e))
      .finally(() => setBusy(false));
  };

  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label={`INV REF NO ${invoice.invRef}`} onClick={busy ? undefined : onClose}>
      <div className="tpanel tpicker" onClick={(e) => e.stopPropagation()}>
        <div className="tpanel__head">
          <div>
            <h2>INV REF NO {invoice.invRef}</h2>
            <span className="titem__code">
              {when(invoice.soldAt)} · {invoice.customer || "Cash / Walk-in"} · {invoice.invType || "CASH"}
              {invoice.terms && invoice.terms !== "CASH" ? ` · ${invoice.terms}` : ""}
            </span>
          </div>
          <button type="button" className="tbtn tbtn--ghost" disabled={busy} onClick={onClose}>
            Close
          </button>
        </div>
        {done && (
          <p className="tdone" role="status">
            <Icon name="check" size={18} /> {done}
          </p>
        )}
        {error && !line && <ErrorBanner error={error} />}
        <div className="tpicker__list">
          {invoice.lines.length === 0 ? (
            <p className="tmuted">No items left on this invoice.</p>
          ) : (
            <table className="tlines tlines--invoice">
              <thead>
                <tr>
                  <th className="num">Qty</th>
                  <th>Unit</th>
                  <th>Sdesc</th>
                  <th className="num">Uprc</th>
                  <th className="num">Tamount</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((l) => (
                  <tr key={l.id} onClick={() => (setError(null), setLine(l))} aria-label={`Fix ${l.name}`}>
                    <td className="num tlines__qty">{showQty(l.qty)}</td>
                    <td className="tlines__unit">{l.unit}</td>
                    <td>
                      {l.name}
                      <small>tap to change the Qty or take it off</small>
                    </td>
                    <td className="num">{peso(l.priceCents)}</td>
                    <td className="num tlines__amt">{peso(l.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="ttotal">
          <span>Total Amount</span>
          <strong>{peso(invoice.totalCents)}</strong>
        </p>
      </div>

      {line && !removing && (
        <QtySheet
          key={line.id}
          item={{ name: line.name, sku: line.sku, unit: line.unit, priceCents: line.priceCents }}
          start={line.qty}
          editing
          busy={busy}
          error={error}
          onAdd={(q) =>
            q === line.qty
              ? setLine(null)
              : run(() => tabletApi.editLine(line.id, q, line.priceCents), `${line.name}: Qty ${showQty(line.qty)} → ${showQty(q)} ${line.unit}. Stock updated.`)
          }
          onRemove={() => setRemoving(line)}
          onClose={() => setLine(null)}
        />
      )}
      {removing && (
        <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="Take the item off" onClick={(e) => e.stopPropagation()}>
          <div className="tpanel tdialog">
            <h2>Take it off the invoice?</h2>
            <p>
              {showQty(removing.qty)} {removing.unit} {removing.name} ({peso(removing.amountCents)}) comes off INV REF NO {invoice.invRef} and goes back to
              stock.
            </p>
            {error && <ErrorBanner error={error} />}
            <div className="tactions">
              <button type="button" className="tbtn tbtn--ghost" disabled={busy} onClick={() => (setRemoving(null), setLine(null))}>
                No
              </button>
              <button
                type="button"
                className="tbtn tbtn--primary tbtn--wide"
                disabled={busy}
                onClick={() => run(() => tabletApi.deleteLine(removing.id), `${removing.name} taken off. Its Qty went back to stock.`)}
              >
                {busy ? "Saving…" : "Yes, take it off"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
