import { useCallback, useEffect, useState } from "react";
import { adjustmentsApi, type AdjKind, type Adjustment, type Party } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";

const PAGE = 50;
const plain = (cents: number) => amount(cents).replace("₱", "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH");
function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const TYPE: Record<AdjKind, string> = { plus: "Plus", minus: "Less" };

type Form = { date: string; refNo: string; description: string; money: string; kind: AdjKind };
const formOf = (a: Adjustment): Form => ({ date: ymd(a.at), refNo: a.refNo, description: a.description, money: (a.amountCents / 100).toFixed(2), kind: a.kind });

/**
 * Transaction → Payment Adjustment ▸ Customer / Supplier ▸ Edit/Delete (the old `edaplc1` / `edapls1`): the grid
 * (Trandate, Inv. no, Customer, Amount, Description, + Adjust Type), and below Date, Ref Inv No., Description,
 * Adjust, Adjust Type (Less / Plus), Customer's Name; type over → Update, Delete, Cancel, Exit.
 */
export function EditAdjustmentScreen({ party, onExit, onDirty }: { party: Party; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const who = party === "customer" ? "Customer" : "Supplier";
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Adjustment[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [listError, setListError] = useState<AppError | null>(null);
  const [picked, setPicked] = useState<Adjustment | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState<"update" | "delete" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => onDirty?.(editing), [editing, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const load = useCallback(async () => {
    try {
      const page = await adjustmentsApi.list(party, query, offset, PAGE);
      setRows(page.items);
      setTotal(page.total);
      setListError(null);
    } catch (e) {
      setListError(e as AppError);
    }
  }, [party, query, offset]);
  useEffect(() => setOffset(0), [query]);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [load]);

  const pick = (a: Adjustment) => {
    if (editing) return setError({ kind: "invalid", message: "Press Update to keep the change, or Cancel, before going to another one." });
    setPicked(a);
    setForm(formOf(a));
    setError(null);
    setDone(null);
  };
  /** Typing in a picked one's boxes starts the change: no Edit first. */
  const set = (patch: Partial<Form>) => {
    setForm((f) => (f ? { ...f, ...patch } : f));
    setEditing(true);
    setDone(null);
    setError(null);
  };

  const tryUpdate = () => {
    if (!form) return;
    const cents = toCents(form.money);
    if (!form.refNo.trim()) return setError({ kind: "invalid", message: "Type the Ref Inv No." });
    if (cents === null || cents <= 0) return setError({ kind: "invalid", message: "Type the Adjust amount." });
    setError(null);
    setAsk("update");
  };

  const update = async () => {
    setAsk(null);
    if (!form || !picked) return;
    setBusy(true);
    try {
      const after = await adjustmentsApi.update(picked.id, {
        party,
        partyId: picked.partyId,
        kind: form.kind,
        at: form.date === ymd(picked.at) ? picked.at : Math.min(new Date(`${form.date}T12:00:00`).getTime(), Date.now()),
        refNo: form.refNo,
        description: form.description,
        amountCents: toCents(form.money) ?? 0,
      });
      setEditing(false);
      setPicked(after);
      setForm(formOf(after));
      setDone("Successfully Update");
      await load();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setAsk(null);
    if (!picked) return;
    setBusy(true);
    try {
      await adjustmentsApi.delete(party, picked.id);
      setPicked(null);
      setForm(null);
      setDone("Successfully Deleted");
      await load();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const off = !picked || busy;

  return (
    <section className="entry" aria-labelledby="edadj-title">
      <h1 id="edadj-title" className="entry__title">
        Edit / Delete Adjust Payment Less / Plus for {who}
      </h1>
      <div className="edpay__search">
        <label htmlFor="edadj-find">Search</label>
        <input id="edadj-find" className="input" placeholder={`${who}, Inv. no or Description`} value={query} disabled={editing} onChange={(e) => setQuery(e.target.value)} autoFocus />
      </div>
      <div className="edpay__grid">
        <table className="billgrid" aria-label={`${who} adjustments`}>
          <thead>
            <tr>
              <th>Trandate</th>
              <th>Inv. no</th>
              <th className="billgrid__desc">{who}</th>
              <th className="num">Amount</th>
              <th className="billgrid__desc">Description</th>
              <th>Adjust Type</th>
            </tr>
          </thead>
          <tbody>
            {rows === null && !listError && (
              <tr>
                <td colSpan={6} className="billgrid__plain">
                  Loading…
                </td>
              </tr>
            )}
            {rows?.length === 0 && (
              <tr>
                <td colSpan={6} className="billgrid__plain">
                  {query ? `No adjustment matches "${query}".` : "No adjustments yet (Adjustment + or Adjustment -)."}
                </td>
              </tr>
            )}
            {rows?.map((a) => (
              <tr key={a.id} className={picked?.id === a.id ? "is-pick" : undefined} aria-selected={picked?.id === a.id} onClick={() => pick(a)}>
                <td>{day(a.at)}</td>
                <td>{a.refNo}</td>
                <td className="billgrid__desc">{a.partyName}</td>
                <td className="num">{plain(a.amountCents)}</td>
                <td className="billgrid__desc">{a.description}</td>
                <td>{TYPE[a.kind]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {listError && <ErrorBanner error={listError} onRetry={load} />}
      {total > PAGE && (
        <p className="billing__more muted">
          {offset + 1}–{Math.min(offset + PAGE, total)} of {total.toLocaleString("en-PH")}{" "}
          <button type="button" className="btn btn--link" disabled={offset === 0 || editing} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
            ‹ Newer
          </button>{" "}
          <button type="button" className="btn btn--link" disabled={offset + PAGE >= total || editing} onClick={() => setOffset(offset + PAGE)}>
            Older ›
          </button>
        </p>
      )}

      <div className="edpay__boxes">
        <label htmlFor="edadj-date">Date</label>
        <label htmlFor="edadj-ref">Ref Inv No.</label>
        <label htmlFor="edadj-desc">Description</label>
        <label htmlFor="edadj-amount">Adjust</label>
        <input id="edadj-date" className="input" type="date" max={today()} disabled={off} value={form?.date ?? ""} onChange={(e) => set({ date: e.target.value || today() })} />
        <input id="edadj-ref" className="input" maxLength={20} disabled={off} value={form?.refNo ?? ""} onChange={(e) => set({ refNo: e.target.value })} />
        <input id="edadj-desc" className="input" maxLength={120} disabled={off} value={form?.description ?? ""} onChange={(e) => set({ description: e.target.value })} />
        <input id="edadj-amount" className="input num" inputMode="decimal" disabled={off} value={form?.money ?? ""} onChange={(e) => set({ money: e.target.value })} />
        <label htmlFor="edadj-type">Adjust Type</label>
        <label htmlFor="edadj-name">{who}'s Name</label>
        <span />
        <span />
        <select id="edadj-type" className="input" disabled={off} value={form?.kind ?? ""} onChange={(e) => set({ kind: e.target.value as AdjKind })}>
          {!form && <option value="" />}
          <option value="minus">Less</option>
          <option value="plus">Plus</option>
        </select>
        <input id="edadj-name" className="input" readOnly tabIndex={-1} value={picked?.partyName ?? ""} />
      </div>

      {error && <ErrorBanner error={error} />}
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}
      <div className="entry__buttons">
        <button type="button" className="btn" disabled={!editing || busy} onClick={() => { setEditing(false); setForm(picked ? formOf(picked) : null); setError(null); }}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" disabled={!editing || busy} onClick={tryUpdate}>
          Update
        </button>
        <button type="button" className="btn btn--danger" disabled={!picked || editing || busy} onClick={() => setAsk("delete")}>
          Delete
        </button>
        <button type="button" className="btn" onClick={() => (editing ? setAsk("exit") : onExit())}>
          Exit
        </button>
      </div>

      {ask === "update" && (
        <Modal title="Update Adjustment" onClose={() => setAsk(null)}>
          <p>Are you sure you want to Update this Entry?</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--primary" onClick={() => void update()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {ask === "delete" && picked && (
        <Modal title="Delete Adjustment" onClose={() => setAsk(null)}>
          <p>Are you sure you want to Delete this Entry?</p>
          <p className="muted">
            {TYPE[picked.kind]} {amount(picked.amountCents)}, Inv No. {picked.refNo} ({picked.partyName}).
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--danger" onClick={() => void remove()}>
              Yes, delete
            </button>
          </div>
        </Modal>
      )}
      {ask === "exit" && (
        <Modal title="Exit without updating?" onClose={() => setAsk(null)}>
          <p>The changes not updated yet will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={onExit}>
              Exit without updating
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
