import { useCallback, useEffect, useRef, useState } from "react";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { LeaveDialog, WorkSay, type Tip } from "../../components/Work";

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
  /** One line under the number box: what the number is for. */
  numberHint?: string;
  /** Delete in most screens, Remove in the Expense Header. */
  removeLabel?: "Delete" | "Remove";
  source: PanelSource;
  onDirty?: (dirty: boolean) => void;
  /** Three lists beside each other (Setup Location): the box above its list instead of beside it. */
  narrow?: boolean;
  /** Exit in this panel's button bar (screens with one list). */
  onExit?: () => void;
};

/**
 * One list of the old Setup screens (Bank Name Entry, Setup Location, Expense Header) in the modern look: the box(es),
 * Find and the list, and Start, Save, Edit, Update, Delete (or Remove), Cancel. The boxes are always open: nothing picked
 * = a new entry, a picked row = change it. Start empties the boxes for a new entry.
 */
export function SetupListPanel({ title, nameLabel, numberLabel, numberHint, removeLabel = "Delete", source, onDirty, narrow, onExit }: Props) {
  const [rows, setRows] = useState<PanelRow[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [picked, setPicked] = useState<PanelRow | null>(null);
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [asking, setAsking] = useState<"remove" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [tip, setTip] = useState<Tip<"name"> | null>(null);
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

  const dirty = name !== (picked?.name ?? "") || number !== (picked?.number ?? "");
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);

  const canEdit = Boolean(source.save) && !source.addOnly;
  /** The boxes can be typed in: always, except over a row this list can't change. */
  const open = picked ? canEdit : Boolean(source.save);

  const quiet = () => {
    setError(null);
    setTip(null);
    setDone(null);
  };
  const show = (r: PanelRow | null) => {
    setPicked(r);
    setName(r?.name ?? "");
    setNumber(r?.number ?? "");
    quiet();
  };
  const focusName = () => requestAnimationFrame(() => nameRef.current?.select());
  const say = (message: string, at: "name" | null = null) => {
    quiet();
    setTip({ message, at });
    if (at) nameRef.current?.focus();
  };
  const orAsk = (go: () => void) => (dirty ? setLeaving(() => go) : go());
  const pick = (r: PanelRow) => picked?.id !== r.id && orAsk(() => show(r));

  const start = () =>
    orAsk(() => {
      show(null);
      focusName();
    });
  const cancel = () => show(dirty ? picked : null);
  const PICK_FIRST = "Click one in the list first.";

  const save = async () => {
    if (!source.save) return;
    if (picked && !canEdit) return say("This one can't be changed: press Start to add a new one.");
    if (picked && !dirty) return say(`Nothing to save: change something in ${picked.name} first.`);
    if (!name.trim()) return say(`Type the ${nameLabel}.`, "name");
    const was = picked;
    setBusy(true);
    quiet();
    try {
      const saved = await source.save(was ? was.id : null, name, number);
      // After a new one the boxes are empty again, so the next thing typed never changes the one just saved.
      show(was ? saved : null);
      if (!was) focusName();
      setDone(`${saved.name} was ${was ? "updated" : "saved"}.`);
      await load(offset, query);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const edit = () => (picked ? focusName() : say(PICK_FIRST));
  const update = () => {
    if (picked) void save();
    else say(dirty ? "This is a new one: press Save." : PICK_FIRST);
  };
  const askRemove = () => {
    if (!picked) say(PICK_FIRST);
    else
      orAsk(() => {
        show(picked);
        setAsking("remove");
      });
  };

  const remove = async () => {
    setAsking(null);
    if (!source.hide || !picked) return;
    setBusy(true);
    setError(null);
    try {
      await source.hide(picked.id);
      show(null);
      setDone(`${picked.name} was ${removeLabel === "Remove" ? "removed" : "deleted"}.`);
      await load(offset, query);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const soon = (can: boolean) => (can ? undefined : "Soon");
  const columns = numberLabel ? 2 : 1;

  return (
    <section className="work" aria-labelledby={`${id}-title`}>
      <div className={`work__body${narrow ? " work__body--stack" : ""}`}>
        <div
          className="work__pane"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
              e.preventDefault();
              void save();
            }
          }}
        >
          <div className="work__head">
            <h2 id={`${id}-title`}>{title}</h2>
            {open && <span className={`work__state${picked ? " is-changing" : ""}`}>{picked ? `Changing ${picked.name}` : "New"}</span>}
          </div>
          <Field id={`${id}-name`} label={nameLabel} error={tip?.at === "name" ? tip.message : null}>
            <input
              id={`${id}-name`}
              aria-describedby={noteId(`${id}-name`)}
              aria-invalid={tip?.at === "name"}
              ref={nameRef}
              className="input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                quiet();
              }}
              readOnly={!open}
              maxLength={60}
            />
          </Field>
          {numberLabel && (
            <Field id={`${id}-number`} label={numberLabel} hint={numberHint}>
              <input
                id={`${id}-number`}
                aria-describedby={noteId(`${id}-number`)}
                className="input"
                value={number}
                onChange={(e) => {
                  setNumber(e.target.value);
                  quiet();
                }}
                readOnly={!open}
                maxLength={30}
              />
            </Field>
          )}
        </div>

        <div className="work__pane">
          <div className="work__find">
            <label htmlFor={`${id}-find`} className="label">
              Find
            </label>
            <input id={`${id}-find`} className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {loadError && <ErrorBanner error={loadError} onRetry={() => void load(offset, query)} />}
          <div className={`work__list${narrow ? " work__list--narrow" : ""}`}>
            <table className="table table--click" aria-label={title}>
              <thead>
                <tr>
                  <th>{nameLabel}</th>
                  {numberLabel && <th>{numberLabel}</th>}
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
                      {query ? `Nothing matches "${query}".` : source.save ? "Nothing yet: type the first one, then press Save." : "Nothing yet."}
                    </td>
                  </tr>
                )}
                {rows.map((r) => (
                  <tr key={r.id} className={picked?.id === r.id ? "is-pick" : undefined} aria-selected={picked?.id === r.id} tabIndex={0} onClick={() => pick(r)} onKeyDown={(e) => e.key === "Enter" && pick(r)}>
                    <td className={numberLabel ? "strong" : undefined}>{r.name}</td>
                    {numberLabel && <td>{r.number}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager offset={offset} limit={PAGE} total={total} onPage={(at) => void load(at, query)} label={`${title} pages`} />
        </div>
      </div>

      <div className="work__foot">
        <WorkSay error={error} tip={tip} done={done} />
        <div className={`work__bar${narrow ? " work__bar--three" : ""}`}>
          <button type="button" className="btn" onClick={start} disabled={busy || !source.save} title={soon(Boolean(source.save))}>
            Start
          </button>
          <button type="button" className={`btn${source.save && !(picked && canEdit) ? " btn--primary" : ""}`} onClick={() => void save()} disabled={busy || !source.save} title={soon(Boolean(source.save))}>
            Save
          </button>
          <button type="button" className="btn" onClick={edit} disabled={busy || !canEdit} title={soon(canEdit)}>
            Edit{canEdit ? "" : " (Soon)"}
          </button>
          <button type="button" className={`btn${picked && canEdit ? " btn--primary" : ""}`} onClick={update} disabled={busy || !canEdit} title={soon(canEdit)}>
            Update
          </button>
          <button type="button" className="btn btn--danger-quiet" onClick={askRemove} disabled={busy || !source.hide} title={soon(Boolean(source.hide))}>
            {removeLabel}
            {source.hide ? "" : " (Soon)"}
          </button>
          <button type="button" className="btn" onClick={cancel} disabled={busy || !source.save}>
            Cancel
          </button>
          {onExit && (
            <button type="button" className="btn btn--ghost work__close" onClick={onExit} disabled={busy}>
              Exit
            </button>
          )}
        </div>
      </div>

      {leaving && (
        <LeaveDialog
          onStay={() => setLeaving(null)}
          onLeave={() => {
            setLeaving(null);
            leaving();
          }}
        />
      )}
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
    </section>
  );
}
