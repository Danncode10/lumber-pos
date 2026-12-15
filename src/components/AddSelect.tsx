import { useRef, useState, type FormEvent } from "react";
import type { AppError } from "../lib/errors";
import { ErrorBanner } from "./ErrorBanner";
import { Field, noteId } from "./Field";
import { Modal } from "./Modal";

/** Not a name: the last choice, which opens the small window. */
const ADD = "\u0000add";
const tidy = (s: string) => s.trim().replace(/\s+/g, " ");

type Props = {
  id: string;
  value: string;
  /** The names in the list, or null while they load. */
  options: string[] | null;
  disabled?: boolean;
  /** Shown in the box while it is off. */
  offText?: string;
  /** "bank", "expense": the last choice reads "+ Add new bank…". */
  what: string;
  /** False: the last choice says who can add one (Rust checks again). */
  mayAdd?: boolean;
  /** The small window: its title, the name's label and hint, and a second box when one is needed. */
  title: string;
  label: string;
  hint: string;
  second?: { label: string; hint: string };
  onPick: (name: string) => void;
  /** Saves the new name and answers how it was stored. */
  onAdd: (name: string, second: string) => Promise<string>;
};

/**
 * A dropdown whose list is kept in Setup, with "+ Add new …" as its last choice: nobody has to leave what they are
 * doing for Setup. A name already in the list is picked, not added twice.
 */
export function AddSelect({ id, value, options, disabled = false, offText = "", what, mayAdd = true, title, label, hint, second, onPick, onAdd }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const box = useRef<HTMLSelectElement>(null);

  const open = () => {
    setName("");
    setOther("");
    setError(null);
    setAdding(true);
  };
  const close = () => {
    setAdding(false);
    box.current?.focus();
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const typed = tidy(name);
    if (!typed) return setError({ kind: "invalid", message: `Type the ${label}.` });
    // Already in the list: that is the one they mean.
    const same = options?.find((o) => o.toLowerCase() === typed.toLowerCase());
    if (same) {
      onPick(same);
      return close();
    }
    setBusy(true);
    setError(null);
    try {
      onPick(await onAdd(typed, other));
      close();
    } catch (err) {
      setError(err as AppError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <select ref={box} id={id} className="input" disabled={disabled} value={disabled ? "" : value} onChange={(e) => (e.target.value === ADD ? open() : onPick(e.target.value))}>
        <option value="">{disabled ? offText : ""}</option>
        {[...new Set([...(value ? [value] : []), ...(options ?? [])])].map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        {mayAdd ? (
          <option value={ADD}>+ Add new {what}…</option>
        ) : (
          <option value={ADD} disabled>
            Not here? Ask an encoder or the admin to add it
          </option>
        )}
      </select>
      {adding && (
        <Modal title={title} onClose={close} locked={busy}>
          <form className="form" onSubmit={(e) => void add(e)}>
            <Field id={`${id}-new`} label={label} hint={hint}>
              <input id={`${id}-new`} className="input" value={name} maxLength={60} autoFocus aria-describedby={noteId(`${id}-new`)} onChange={(e) => setName(e.target.value)} />
            </Field>
            {second && (
              <Field id={`${id}-newno`} label={second.label} hint={second.hint}>
                <input id={`${id}-newno`} className="input" value={other} maxLength={30} aria-describedby={noteId(`${id}-newno`)} onChange={(e) => setOther(e.target.value)} />
              </Field>
            )}
            {error && <ErrorBanner error={error} />}
            <div className="dialog__actions">
              <button type="button" className="btn" onClick={close} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? "Adding…" : `Add ${what}`}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
