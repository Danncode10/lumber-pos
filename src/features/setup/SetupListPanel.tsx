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
  /** "… was saved.", shown by the screen in its title row so the lists never move; null when the next one starts. */
  onDone?: (text: string | null) => void;
};

/**
 * One list of the old Setup screens (Bank Name Entry, Setup Location, Expense Header), made simple: Find and the list.
 * Point at a row and a pencil shows; click it (or the row) and a small window opens to change or delete it. Add New at
 * the top opens the same window empty, so the list never moves. Their Start = Add New; their Edit → Update = the
 * pencil → Save. One window at a time: a question takes the place of the form, which comes back as it was.
 */
export function SetupListPanel({ title, nameLabel, numberLabel, numberHint, removeLabel = "Delete", removeNote = "It disappears from the list; adding the same name again brings it back.", note, source, onDirty, onDone }: Props) {
  const [rows, setRows] = useState<PanelRow[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  /** The row in the window, or "new". */
  const [editing, setEditing] = useState<PanelRow | "new" | null>(null);
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  /** What is wrong with the name (under its box), or anything else that failed. */
  const [error, setError] = useState<AppError | null>(null);
  /** Asking before what was typed is lost. */
  const [leaving, setLeaving] = useState(false);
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
  const formOpen = editing !== null && !asking && !leaving;
  useEffect(() => {
    if (formOpen) nameRef.current?.select();
  }, [formOpen]);

  const canEdit = Boolean(source.save);
  const show = (next: PanelRow | "new" | null) => {
    setEditing(next);
    setName(next && next !== "new" ? next.name : "");
    setNumber(next && next !== "new" ? (next.number ?? "") : "");
    setError(null);
    onDone?.(null);
  };
  const close = () => (dirty ? setLeaving(true) : show(null));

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
    onDone?.(null);
    try {
      const saved = await source.save(row ? row.id : null, name, number);
      show(null);
      const moved = saved.items ?? 0;
      onDone?.(`${saved.name} was ${row ? "updated" : "saved"}.${moved > 0 ? ` ${moved.toLocaleString("en-PH")} ${moved === 1 ? "item" : "items"} moved with it.` : ""}`);
      await load(offset, query);
    } catch (err) {
      setError(err as AppError);
      nameRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!source.hide || !row) return;
    setBusy(true);
    setError(null);
    try {
      await source.hide(row.id);
      show(null);
      onDone?.(`${row.name} was ${removeLabel === "Remove" ? "removed" : "deleted"}.`);
      await load(rows.length === 1 ? Math.max(0, offset - PAGE) : offset, query);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setAsking(false);
      setBusy(false);
    }
  };

  const columns = (numberLabel ? 2 : 1) + (canEdit ? 1 : 0);

  return (
    <section className="work" aria-labelledby={`${id}-title`}>
      <div className="work__pane">
        <div className="work__head work__head--add">
          <h2 id={`${id}-title`}>{title}</h2>
          {canEdit && (
            <button type="button" className="btn btn--primary" onClick={() => show("new")} disabled={busy}>
              Add New
            </button>
          )}
          {note && <span className="muted">{note}</span>}
        </div>
        <div className="work__find">
          <label htmlFor={`${id}-find`} className="label">
            Find
          </label>
          <input
            id={`${id}-find`}
            className="input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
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
              {rows.map((r) => (
                <tr key={r.id} className={row?.id === r.id ? "is-pick" : undefined} onClick={canEdit ? () => show(r) : undefined}>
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
                          show(r);
                        }}
                      >
                        <Icon name="pencil" size={16} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager offset={offset} limit={PAGE} total={total} onPage={(at) => void load(at, query)} label={`${title} pages`} />
      </div>

      {formOpen && (
        <Modal title={`${row ? "Edit" : "Add New"} ${title}`} onClose={close} locked={busy}>
          <form className="form" onSubmit={(e) => void save(e)}>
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
            <div className="dialog__actions">
              {row && source.hide && (
                <button type="button" className="btn btn--danger-quiet dialog__remove" onClick={() => setAsking(true)} disabled={busy}>
                  {removeLabel}
                </button>
              )}
              <button type="button" className="btn" onClick={close} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {leaving && (
        <LeaveDialog
          text="What you typed will be lost."
          onStay={() => setLeaving(false)}
          onLeave={() => {
            setLeaving(false);
            show(null);
          }}
        />
      )}
      {asking && row && (
        <Modal title={`${removeLabel} ${nameLabel}`} onClose={() => setAsking(false)} locked={busy}>
          <p>
            {removeLabel} <strong>{row.name}</strong>?
          </p>
          <p className="muted">{removeNote}</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(false)} disabled={busy} autoFocus>
              No
            </button>
            <button className="btn btn--danger" onClick={() => void remove()} disabled={busy}>
              Yes
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
