import { useCallback, useEffect, useRef, useState } from "react";
import { partiesApi, type Party, type PartyRow } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { peso, toCents } from "../../lib/format";

const PAGE = 50;

type Mode = "view" | "adding" | "editing";
type Boxes = { name: string; address: string; contact: string; creditLimit: string };
const EMPTY: Boxes = { name: "", address: "", contact: "", creditLimit: "" };

/** The old screen's words for each party. */
const WORDS: Record<Party, { title: string; column: string; noun: string }> = {
  supplier: { title: "Supplier's Entry", column: "Supplier", noun: "Suppliers" },
  customer: { title: "Customer's Entry", column: "Customer", noun: "Customers" },
};

function boxesOf(r: PartyRow): Boxes {
  return { name: r.name, address: r.address, contact: r.contact, creditLimit: r.creditLimitCents ? (r.creditLimitCents / 100).toFixed(2) : "" };
}

/**
 * Setup → Supplier / Customer, like the old Supplier's Entry and Customer's Entry: the boxes on top (Cust. no,
 * Company, Address, Contact no, and Credit Limit for customers), the black grid below, and Add New, Cancel,
 * Save, Edit, Update, Delete, Exit. Click a row to show it in the boxes. Save, Update and Delete ask first.
 */
export function PartyEntryScreen({ party, onExit, onDirty }: { party: Party; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const words = WORDS[party];
  const isCustomer = party === "customer";
  const [rows, setRows] = useState<PartyRow[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [picked, setPicked] = useState<PartyRow | null>(null);
  const [mode, setMode] = useState<Mode>("view");
  const [boxes, setBoxes] = useState<Boxes>(EMPTY);
  const [asking, setAsking] = useState<"save" | "update" | "delete" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (at: number, q: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const page = await partiesApi.list(party, q, at, PAGE);
        setRows(page.items);
        setTotal(page.total);
        setOffset(at);
      } catch (e) {
        setLoadError(e as AppError);
      } finally {
        setLoading(false);
      }
    },
    [party],
  );

  // Search as the user types (short pause), from the first page.
  useEffect(() => {
    const t = setTimeout(() => void load(0, query), query ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, query]);

  useEffect(() => {
    if (mode !== "view") nameRef.current?.focus();
  }, [mode]);

  const pick = (r: PartyRow) => {
    if (mode !== "view") return;
    setPicked(r);
    setBoxes(boxesOf(r));
    setError(null);
    setDone(null);
  };

  const set = (k: keyof Boxes) => (e: React.ChangeEvent<HTMLInputElement>) => setBoxes((b) => ({ ...b, [k]: e.target.value }));

  const addNew = () => {
    setMode("adding");
    setPicked(null);
    setBoxes(EMPTY);
    setError(null);
    setDone(null);
  };
  const edit = () => {
    if (!picked) return;
    setMode("editing");
    setError(null);
    setDone(null);
  };
  const cancel = () => {
    setMode("view");
    setBoxes(picked ? boxesOf(picked) : EMPTY);
    setError(null);
  };

  /** Checks the boxes before asking; null = fine. */
  const problem = (): string | null => {
    if (!boxes.name.trim()) return "Type the Company name.";
    if (isCustomer && boxes.creditLimit.trim() && toCents(boxes.creditLimit) === null) return "Credit Limit must be a number (e.g. 5000).";
    return null;
  };
  const ask = (what: "save" | "update") => {
    const p = problem();
    if (p) {
      setError({ kind: "invalid", message: p });
      return;
    }
    setAsking(what);
  };

  const commit = async () => {
    const what = asking;
    setAsking(null);
    setBusy(true);
    setError(null);
    try {
      if (what === "delete" && picked) {
        await partiesApi.hide(party, picked.id);
        setDone(`${picked.name} was deleted.`);
        setPicked(null);
        setBoxes(EMPTY);
      } else {
        const saved = await partiesApi.save(party, {
          id: what === "update" && picked ? picked.id : null,
          name: boxes.name,
          address: boxes.address,
          contact: boxes.contact,
          creditLimitCents: isCustomer ? (toCents(boxes.creditLimit) ?? 0) : 0,
        });
        setPicked(saved);
        setBoxes(boxesOf(saved));
        setMode("view");
        setDone(what === "save" ? `${saved.name} was added (Cust. no. ${saved.code}).` : `${saved.name} was updated.`);
      }
      await load(offset, query);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const editing = mode !== "view";
  // Adding or editing: leaving through a menu asks first (App), and so does Exit.
  useEffect(() => onDirty?.(editing), [editing, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  const columns = isCustomer ? 6 : 4;

  return (
    <section className="page entry" aria-labelledby="entry-title">
      <h1 id="entry-title" className="entry__title">
        {words.title}
      </h1>

      <div className="entry__boxes">
        <label htmlFor="pe-code">Cust. no.</label>
        <input id="pe-code" className="input entry__code" value={mode === "adding" ? "" : (picked?.code ?? "")} placeholder={mode === "adding" ? "New" : ""} readOnly tabIndex={-1} />
        <label htmlFor="pe-name">Company</label>
        <input id="pe-name" ref={nameRef} className="input" value={boxes.name} onChange={set("name")} readOnly={!editing} maxLength={80} />
        <label htmlFor="pe-address">Address</label>
        <input id="pe-address" className="input" value={boxes.address} onChange={set("address")} readOnly={!editing} maxLength={120} />
        <label htmlFor="pe-contact">Contact no.</label>
        <input id="pe-contact" className="input" value={boxes.contact} onChange={set("contact")} readOnly={!editing} maxLength={60} />
        {isCustomer && (
          <>
            <label htmlFor="pe-limit">Credit Limit</label>
            <input
              id="pe-limit"
              className="input entry__money"
              inputMode="decimal"
              value={boxes.creditLimit}
              onChange={set("creditLimit")}
              readOnly={!editing}
              placeholder={editing ? "0.00" : ""}
            />
          </>
        )}
      </div>

      {error && <ErrorBanner error={error} />}
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}

      <div className="row entry__search">
        <label htmlFor="pe-search" className="muted">
          Find
        </label>
        <input
          id="pe-search"
          className="input"
          type="search"
          placeholder={`${words.column} or Cust. no.`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={editing}
        />
      </div>

      {loadError && <ErrorBanner error={loadError} onRetry={() => void load(offset, query)} />}
      <div className="entry__grid">
        <table className="billgrid" aria-label={words.noun}>
          <thead>
            <tr>
              <th className="billgrid__desc">{words.column}</th>
              <th>Code</th>
              <th>Address</th>
              {isCustomer ? (
                <>
                  <th className="num" title="Comes with Payment (Transaction menu)">
                    Avail. Balance
                  </th>
                  <th className="num" title="Comes with Payment (Transaction menu)">
                    PDC
                  </th>
                  <th className="num">Credit Limit</th>
                </>
              ) : (
                <th>Contact No.</th>
              )}
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && (
              <tr>
                <td colSpan={columns} className="billgrid__plain">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && !loadError && rows.length === 0 && (
              <tr>
                <td colSpan={columns} className="billgrid__plain">
                  {query ? `No ${words.column.toLowerCase()} matches "${query}".` : `No ${words.noun.toLowerCase()} yet: press Add New.`}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className={picked?.id === r.id ? "is-pick" : undefined} onClick={() => pick(r)} aria-selected={picked?.id === r.id}>
                <td className="billgrid__desc">{r.name}</td>
                <td className="num">{r.code}</td>
                <td>{r.address}</td>
                {isCustomer ? (
                  <>
                    <td className="num">{r.balanceCents ? peso(r.balanceCents) : ""}</td>
                    <td className="num">{r.pdcCents ? peso(r.pdcCents) : ""}</td>
                    <td className="num">{r.creditLimitCents ? peso(r.creditLimitCents) : ""}</td>
                  </>
                ) : (
                  <td>{r.contact}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager offset={offset} limit={PAGE} total={total} onPage={(at) => void load(at, query)} label={`${words.noun} pages`} />

      <div className="entry__buttons">
        <button type="button" className="btn" onClick={addNew} disabled={editing || busy}>
          Add New
        </button>
        <button type="button" className="btn" onClick={cancel} disabled={!editing || busy}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" onClick={() => ask("save")} disabled={mode !== "adding" || busy}>
          Save
        </button>
        <button type="button" className="btn" onClick={edit} disabled={editing || !picked || busy}>
          Edit
        </button>
        <button type="button" className="btn btn--primary" onClick={() => ask("update")} disabled={mode !== "editing" || busy}>
          Update
        </button>
        <button type="button" className="btn btn--danger" onClick={() => setAsking("delete")} disabled={editing || !picked || busy}>
          Delete
        </button>
        <button type="button" className="btn" onClick={() => (editing ? setAsking("exit") : onExit())} disabled={busy}>
          Exit
        </button>
      </div>

      {asking === "exit" && (
        <Modal title="Exit without saving?" onClose={() => setAsking(null)}>
          <p>What you typed in the boxes will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(null)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={onExit}>
              Exit without saving
            </button>
          </div>
        </Modal>
      )}
      {asking && asking !== "exit" && (
        <Modal
          title={asking === "save" ? `Add new ${words.noun} Entry` : asking === "update" ? `Update ${words.noun} Entry` : `Delete ${words.noun} Entry`}
          onClose={() => setAsking(null)}
        >
          <p>
            {asking === "save"
              ? `Save new ${words.noun} Name?`
              : asking === "update"
                ? `Are you sure you want to Update this ${words.noun} Name?`
                : `Are you sure you want to Delete this ${words.noun} Name?`}
          </p>
          <p>
            <strong>{asking === "delete" ? picked?.name : boxes.name.trim()}</strong>
          </p>
          {asking === "delete" && (
            <p className="muted">It disappears from the lists; old sales and purchases still show it. Adding the same name again brings it back.</p>
          )}
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(null)} autoFocus>
              No
            </button>
            <button className={`btn ${asking === "delete" ? "btn--danger" : "btn--primary"}`} onClick={() => void commit()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
