import { useCallback, useEffect, useRef, useState } from "react";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";

const PAGE = 50;

export type PanelRow = { id: number | string; name: string; number?: string };

/** Where a panel's rows come from and what it may change. A missing save / hide leaves those buttons "Soon". */
export type PanelSource = {
  list: (query: string, offset: number, limit: number) => Promise<{ items: PanelRow[]; total: number }>;
  save?: (id: PanelRow["id"] | null, name: string, number: string) => Promise<PanelRow>;
  /** Only new entries (Start → Save); Edit / Update stay "Soon". */
  addOnly?: boolean;
  hide?: (id: PanelRow["id"]) => Promise<void>;
};

type Props = {
  /** The old screen's section title (e.g. "Stante Location", "Expense"). */
  title: string;
  nameLabel: string;
  /** Banks: "Starting Bank Account No." / "Starting Check Account No.". */
  numberLabel?: string;
  /** Delete in most screens, Remove in the Expense Header. */
  removeLabel?: "Delete" | "Remove";
  source: PanelSource;
  onDirty?: (dirty: boolean) => void;
};

type Mode = "view" | "adding" | "editing";

/**
 * One list of the old Setup screens (Bank Name Entry, Setup Location, Expense Header): the box(es), the black
 * grid, and Start, Save, Edit, Update, Delete (or Remove), Cancel. Start empties the boxes for a new entry.
 */
export function SetupListPanel({ title, nameLabel, numberLabel, removeLabel = "Delete", source, onDirty }: Props) {
  const [rows, setRows] = useState<PanelRow[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [picked, setPicked] = useState<PanelRow | null>(null);
  const [mode, setMode] = useState<Mode>("view");
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [asking, setAsking] = useState<"remove" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const id = title.replace(/\W+/g, "-").toLowerCase();

  const load = useCallback(
    async (at: number, q: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const page = await source.list(q, at, PAGE);
        setRows(page.items);
        setTotal(page.total);
        setOffset(at);
      } catch (e) {
        setLoadError(e as AppError);
      } finally {
        setLoading(false);
      }
    },
    [source],
  );

  useEffect(() => {
    const t = setTimeout(() => void load(0, query), query ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, query]);

  const editing = mode !== "view";
  useEffect(() => onDirty?.(editing), [editing, onDirty]);
  useEffect(() => {
    if (editing) nameRef.current?.focus();
  }, [editing]);

  const show = (r: PanelRow | null) => {
    setPicked(r);
    setName(r?.name ?? "");
    setNumber(r?.number ?? "");
  };

  const start = () => {
    show(null);
    setMode("adding");
    setError(null);
    setDone(null);
  };
  const cancel = () => {
    setMode("view");
    show(picked);
    setError(null);
  };

  const save = async () => {
    if (!source.save) return;
    if (!name.trim()) {
      setError({ kind: "invalid", message: `Type the ${nameLabel}.` });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await source.save(mode === "editing" && picked ? picked.id : null, name, number);
      setMode("view");
      show(saved);
      setDone(`${saved.name} was ${mode === "editing" ? "updated" : "saved"}.`);
      await load(offset, query);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setAsking(null);
    if (!source.hide || !picked) return;
    setBusy(true);
    setError(null);
    try {
      await source.hide(picked.id);
      setDone(`${picked.name} was ${removeLabel === "Remove" ? "removed" : "deleted"}.`);
      show(null);
      await load(offset, query);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const canEdit = Boolean(source.save) && !source.addOnly;
  const soon = (can: boolean) => (can ? undefined : "Soon");
  const columns = numberLabel ? 2 : 1;

  return (
    <div className="panel-box entry" aria-labelledby={`${id}-title`}>
      <h2 className="panel-box__title" id={`${id}-title`}>
        {title}
      </h2>
      <div className="entry__boxes">
        <label htmlFor={`${id}-name`}>{nameLabel}</label>
        <input id={`${id}-name`} ref={nameRef} className="input" value={name} onChange={(e) => setName(e.target.value)} readOnly={!editing} maxLength={60} />
        {numberLabel && (
          <>
            <label htmlFor={`${id}-number`}>{numberLabel}</label>
            <input id={`${id}-number`} className="input entry__money" value={number} onChange={(e) => setNumber(e.target.value)} readOnly={!editing} maxLength={30} />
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
        <label htmlFor={`${id}-find`} className="muted">
          Find
        </label>
        <input id={`${id}-find`} className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} disabled={editing} />
      </div>
      {loadError && <ErrorBanner error={loadError} onRetry={() => void load(offset, query)} />}
      <div className="entry__grid entry__grid--short">
        <table className="billgrid" aria-label={title}>
          <thead>
            <tr>
              <th className="billgrid__desc">{nameLabel}</th>
              {numberLabel && <th>{numberLabel}</th>}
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
                  {query ? `Nothing matches "${query}".` : source.save ? "Nothing yet: press Start." : "Nothing yet."}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr
                key={r.id}
                className={picked?.id === r.id ? "is-pick" : undefined}
                aria-selected={picked?.id === r.id}
                onClick={() => {
                  if (editing) return;
                  show(r);
                  setDone(null);
                  setError(null);
                }}
              >
                <td className="billgrid__desc">{r.name}</td>
                {numberLabel && <td>{r.number}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager offset={offset} limit={PAGE} total={total} onPage={(at) => void load(at, query)} label={`${title} pages`} />
      <div className="entry__buttons">
        <button type="button" className="btn" onClick={start} disabled={editing || busy || !source.save} title={soon(Boolean(source.save))}>
          Start
        </button>
        <button type="button" className="btn btn--primary" onClick={() => void save()} disabled={mode !== "adding" || busy}>
          Save
        </button>
        <button type="button" className="btn" onClick={() => setMode("editing")} disabled={editing || !picked || busy || !canEdit} title={soon(canEdit)}>
          Edit{canEdit ? "" : " (Soon)"}
        </button>
        <button type="button" className="btn btn--primary" onClick={() => void save()} disabled={mode !== "editing" || busy}>
          Update
        </button>
        <button
          type="button"
          className="btn btn--danger"
          onClick={() => setAsking("remove")}
          disabled={editing || !picked || busy || !source.hide}
          title={soon(Boolean(source.hide))}
        >
          {removeLabel}
          {source.hide ? "" : " (Soon)"}
        </button>
        <button type="button" className="btn" onClick={cancel} disabled={!editing || busy}>
          Cancel
        </button>
      </div>
      {asking && picked && (
        <Modal title={`${removeLabel} ${nameLabel}`} onClose={() => setAsking(null)}>
          <p>
            {removeLabel} <strong>{picked.name}</strong>?
          </p>
          <p className="muted">It disappears from the list; saving the same name again brings it back.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(null)} autoFocus>
              No
            </button>
            <button className="btn btn--danger" onClick={() => void remove()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
