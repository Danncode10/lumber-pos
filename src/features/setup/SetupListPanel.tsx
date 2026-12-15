import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { LeaveDialog } from "../../components/Work";

const PAGE = 50;

export type PanelRow = { id: number | string; name: string; number?: string };

/** Where a panel's rows come from and what it may change. Without `save` the list is only for looking. */
export type PanelSource = {
  list: (query: string, offset: number, limit: number) => Promise<{ items: PanelRow[]; total: number }>;
  /** `items`: how many items moved to the new name with it (Stante Location, Category). */
  save?: (id: PanelRow["id"] | null, name: string, number: string) => Promise<PanelRow & { items?: number }>;
  hide?: (id: PanelRow["id"]) => Promise<void>;
};

type Props = {
  /** The old screen's section title (e.g. "Stante Location", "Expense"). */
  title: string;
  nameLabel: string;
  /** Banks: "Starting Bank Account No." / "Starting Check Account No.". */
  numberLabel?: string;
  /** One line under the number box: what the number is for. */
  numberHint?: string;
  /** Delete in most screens, Remove in the Expense Header. */
  removeLabel?: "Delete" | "Remove";
  /** Under Delete's question: what happens to it. */
  removeNote?: string;
  /** One line under the title (a list that is only for looking says so). */
  note?: string;
  source: PanelSource;
  onDirty?: (dirty: boolean) => void;
};

/**
 * One list of the old Setup screens (Bank Name Entry, Setup Location, Expense Header), made simple: Find and the list.
 * Point at a row and a pencil shows; click it (or the row) and the row itself opens to change or delete it. Add New at
 * the top opens an empty one. Their Start = Add New; their Edit → Update = the pencil → Save.
 */
export function SetupListPanel({ title, nameLabel, numberLabel, numberHint, removeLabel = "Delete", removeNote = "It disappears from the list; adding the same name again brings it back.", note, source, onDirty }: Props) {
  const [rows, setRows] = useState<PanelRow[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  /** The row open for changing, or "new". */
  const [editing, setEditing] = useState<PanelRow | "new" | null>(null);
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  /** What is wrong with the name (under its box), or anything else that failed. */
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  /** Something that would lose what was typed, waiting for a yes. */
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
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

  const row = editing === "new" ? null : editing;
  const dirty = editing !== null && (name !== (row?.name ?? "") || number !== (row?.number ?? ""));
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => {
    if (editing) nameRef.current?.select();
  }, [editing]);

  const canEdit = Boolean(source.save);
  const show = (next: PanelRow | "new" | null) => {
    setEditing(next);
    setName(next && next !== "new" ? next.name : "");
    setNumber(next && next !== "new" ? (next.number ?? "") : "");
    setError(null);
    setDone(null);
  };
  const orAsk = (go: () => void) => (dirty ? setLeaving(() => go) : go());
  const open = (next: PanelRow | "new") => {
    if (!canEdit || busy || (next === "new" ? editing === "new" : row?.id === next.id)) return;
    orAsk(() => show(next));
  };
  const close = () => orAsk(() => show(null));

  const wrong = (message: string) => {
    setError({ kind: "invalid", message });
    nameRef.current?.focus();
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!source.save || !editing || busy) return;
    if (!name.trim()) return wrong(`Type the ${nameLabel}.`);
    if (row && !dirty) return show(null);
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const saved = await source.save(row ? row.id : null, name, number);
      // After a new one the box is empty again, ready for the next.
      show(row ? null : "new");
      const moved = saved.items ?? 0;
      setDone(`${saved.name} was ${row ? "updated" : "saved"}.${moved > 0 ? ` ${moved.toLocaleString("en-PH")} ${moved === 1 ? "item" : "items"} moved with it.` : ""}`);
      nameRef.current?.focus();
      await load(offset, query);
    } catch (err) {
      setError(err as AppError);
      nameRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setAsking(false);
    if (!source.hide || !row) return;
    setBusy(true);
    setError(null);
    try {
      await source.hide(row.id);
      show(null);
      setDone(`${row.name} was ${removeLabel === "Remove" ? "removed" : "deleted"}.`);
      await load(rows.length === 1 ? Math.max(0, offset - PAGE) : offset, query);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const columns = (numberLabel ? 2 : 1) + (canEdit ? 1 : 0);

  const form = editing && (
    <form
      className="rowform"
      aria-label={row ? `Edit ${row.name}` : `Add New ${nameLabel}`}
      onSubmit={(e) => void save(e)}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <Field id={`${id}-name`} label={nameLabel} error={error?.kind === "invalid" ? error.message : null}>
        <input
          id={`${id}-name`}
          ref={nameRef}
          className="input"
          aria-describedby={noteId(`${id}-name`)}
          aria-invalid={error?.kind === "invalid"}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
            setDone(null);
          }}
          maxLength={60}
        />
      </Field>
      {numberLabel && (
        <Field id={`${id}-number`} label={numberLabel} hint={numberHint}>
          <input id={`${id}-number`} className="input" aria-describedby={noteId(`${id}-number`)} value={number} onChange={(e) => setNumber(e.target.value)} maxLength={30} />
        </Field>
      )}
      {error && error.kind !== "invalid" && <ErrorBanner error={error} />}
      <div className="rowform__bar">
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn" onClick={close} disabled={busy}>
          Cancel
        </button>
        {row && source.hide && (
          <button type="button" className="btn btn--danger-quiet rowform__remove" onClick={() => setAsking(true)} disabled={busy}>
            {removeLabel}
          </button>
        )}
      </div>
    </form>
  );

  return (
    <section className="work" aria-labelledby={`${id}-title`}>
      <div className="work__pane">
        <div className="work__head work__head--add">
          <h2 id={`${id}-title`}>{title}</h2>
          {canEdit && editing !== "new" && (
            <button type="button" className="btn btn--primary" onClick={() => open("new")} disabled={busy}>
              Add New
            </button>
          )}
          {note && <span className="muted">{note}</span>}
        </div>
        {editing === "new" && form}
        {done && (
          <p className="banner banner--ok" role="status">
            {done}
          </p>
        )}
        <div className="work__find">
          <label htmlFor={`${id}-find`} className="label">
            Find
          </label>
          <input
            id={`${id}-find`}
            className="input"
            type="search"
            value={query}
            onChange={(e) => {
              const q = e.target.value;
              if (row) orAsk(() => (show(null), setQuery(q)));
              else setQuery(q);
            }}
          />
        </div>
        {loadError && <ErrorBanner error={loadError} onRetry={() => void load(offset, query)} />}
        <div className="work__list work__list--rows">
          <table className={`table${canEdit ? " table--click" : ""}`} aria-label={title}>
            <thead>
              <tr>
                <th>{nameLabel}</th>
                {numberLabel && <th>{numberLabel}</th>}
                {canEdit && (
                  <th className="rowedit">
                    <span className="sr-only">Edit</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 && (
                <tr>
                  <td colSpan={columns} className="muted">
                    Loading…
                  </td>
                </tr>
              )}
              {!loading && !loadError && rows.length === 0 && (
                <tr>
                  <td colSpan={columns} className="muted">
                    {query ? `Nothing matches "${query}".` : canEdit ? "Nothing yet: press Add New." : "Nothing yet."}
                  </td>
                </tr>
              )}
              {rows.map((r) =>
                row?.id === r.id ? (
                  <tr key={r.id} className="is-pick is-open">
                    <td colSpan={columns}>{form}</td>
                  </tr>
                ) : (
                  <tr key={r.id} onClick={canEdit ? () => open(r) : undefined}>
                    <td className={numberLabel ? "strong" : undefined}>{r.name}</td>
                    {numberLabel && <td>{r.number}</td>}
                    {canEdit && (
                      <td className="rowedit">
                        <button
                          type="button"
                          className="rowedit__btn"
                          aria-label={`Edit ${r.name}`}
                          title="Edit"
                          onClick={(e) => {
                            e.stopPropagation();
                            open(r);
                          }}
                        >
                          <Icon name="pencil" size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
        <Pager offset={offset} limit={PAGE} total={total} onPage={(at) => (row ? orAsk(() => (show(null), void load(at, query))) : void load(at, query))} label={`${title} pages`} />
      </div>

      {leaving && (
        <LeaveDialog
          text="What you typed will be lost."
          onStay={() => setLeaving(null)}
          onLeave={() => {
            setLeaving(null);
            leaving();
          }}
        />
      )}
      {asking && row && (
        <Modal title={`${removeLabel} ${nameLabel}`} onClose={() => setAsking(false)}>
          <p>
            {removeLabel} <strong>{row.name}</strong>?
          </p>
          <p className="muted">{removeNote}</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(false)} autoFocus>
              No
            </button>
            <button className="btn btn--danger" onClick={() => void remove()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
