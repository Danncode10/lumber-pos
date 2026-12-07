import { useCallback, useEffect, useRef, useState } from "react";
import { LEVELS, usersApi, type Level, type User, type UserInput } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";

type Mode = "view" | "adding" | "editing";
type Boxes = { username: string; staffName: string; level: Level; password: string; confirm: string };
const EMPTY: Boxes = { username: "", staffName: "", level: "cashier", password: "", confirm: "" };

/**
 * Setup → Employee (their Username Entry, `pass1`), admin only: Staff Information (Username, Password, Confirm
 * Password, Staff Name; ours adds Level), STAFF NICK NAME TO RETRIEVE with RETRIEVE, and New, Save, Edit, Update,
 * Remove, Cancel, Close. Ours also lists the staff under the boxes (click one to retrieve it).
 */
export function UsernameEntryScreen({ me, onMe, onExit }: { me: User; onMe: (u: User) => void; onExit: () => void }) {
  const [staff, setStaff] = useState<User[] | null>(null);
  const [picked, setPicked] = useState<User | null>(null);
  const [boxes, setBoxes] = useState<Boxes>(EMPTY);
  const [mode, setMode] = useState<Mode>("view");
  const [retrieve, setRetrieve] = useState("");
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"save" | "update" | "remove" | "exit" | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const editing = mode !== "view";

  const load = useCallback(async () => {
    try {
      setStaff(await usersApi.list());
    } catch (e) {
      setError(e as AppError);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const show = (u: User) => {
    setPicked(u);
    setBoxes({ username: u.username, staffName: u.staffName, level: u.level, password: "", confirm: "" });
    setMode("view");
    setError(null);
    setDone(null);
  };

  const doRetrieve = () => {
    const t = retrieve.trim().toLowerCase();
    if (!t || !staff) return;
    const u = staff.find((s) => s.staffName.toLowerCase().includes(t) || s.username.toLowerCase() === t);
    if (u) show(u);
    else setError({ kind: "not_found", message: `No staff named "${retrieve.trim()}".` });
  };

  const start = (m: Mode) => {
    if (m === "adding") {
      setPicked(null);
      setBoxes(EMPTY);
    } else if (picked) {
      setBoxes({ username: picked.username, staffName: picked.staffName, level: picked.level, password: "", confirm: "" });
    }
    setMode(m);
    setError(null);
    setDone(null);
    requestAnimationFrame(() => first.current?.focus());
  };

  const cancel = () => {
    if (picked) show(picked);
    else {
      setBoxes(EMPTY);
      setMode("view");
    }
  };

  const commit = async () => {
    const was = asking;
    setBusy(true);
    try {
      const input: UserInput = { ...boxes };
      if (was === "save") {
        const u = await usersApi.create(input);
        await load();
        show(u);
        setDone(`Saved: ${u.username} can log on.`);
      } else if (was === "update" && picked) {
        const u = await usersApi.update(picked.id, input);
        if (u.id === me.id) onMe(u);
        await load();
        show(u);
        setDone(`Updated: ${u.username}.`);
      } else if (was === "remove" && picked) {
        await usersApi.remove(picked.id);
        await load();
        setPicked(null);
        setBoxes(EMPTY);
        setDone(`Removed: ${picked.username} can't log on any more.`);
      }
      setAsking(null);
    } catch (e) {
      setAsking(null);
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof Boxes) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setBoxes((b) => ({ ...b, [k]: e.target.value }));
  const mismatch = editing && boxes.confirm !== "" && boxes.password !== boxes.confirm;

  return (
    <section className="page entry" aria-labelledby="users-title">
      <h1 id="users-title" className="entry__title">
        Username Entry
      </h1>

      <fieldset className="users__info">
        <legend>Staff Information</legend>
        <div className="entry__boxes">
          <label htmlFor="ue-username">Username</label>
          <input id="ue-username" ref={first} className="input" value={boxes.username} onChange={set("username")} readOnly={!editing} maxLength={40} autoComplete="off" />
          <label htmlFor="ue-password">Password</label>
          <input id="ue-password" type="password" className="input" value={boxes.password} onChange={set("password")} readOnly={!editing} placeholder={mode === "editing" ? "Leave empty to keep it" : ""} autoComplete="new-password" />
          <label htmlFor="ue-confirm">Confirm Password</label>
          <input id="ue-confirm" type="password" className="input" value={boxes.confirm} onChange={set("confirm")} readOnly={!editing} aria-invalid={mismatch} autoComplete="new-password" />
          <label htmlFor="ue-name">Staff Name</label>
          <input id="ue-name" className="input" value={boxes.staffName} onChange={set("staffName")} readOnly={!editing} maxLength={40} />
          <label htmlFor="ue-level">Level</label>
          <select id="ue-level" className="input" value={boxes.level} onChange={set("level")} disabled={!editing}>
            {LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        {mismatch && (
          <p className="field-error" role="alert">
            Password and Confirm Password are not the same.
          </p>
        )}
      </fieldset>

      {error && <ErrorBanner error={error} onRetry={staff === null ? () => void load() : undefined} />}
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}

      <form
        className="row entry__search"
        onSubmit={(e) => {
          e.preventDefault();
          doRetrieve();
        }}
      >
        <label htmlFor="ue-retrieve" className="muted">
          STAFF NICK NAME TO RETRIEVE
        </label>
        <input id="ue-retrieve" className="input" value={retrieve} onChange={(e) => setRetrieve(e.target.value)} disabled={editing} />
        <button type="submit" className="btn" disabled={editing || !retrieve.trim()}>
          RETRIEVE
        </button>
      </form>

      <div className="entry__grid">
        <table className="billgrid" aria-label="Staff">
          <thead>
            <tr>
              <th>Username</th>
              <th className="billgrid__desc">Staff Name</th>
              <th>Level</th>
            </tr>
          </thead>
          <tbody>
            {staff === null && (
              <tr>
                <td colSpan={3} className="billgrid__plain">
                  Loading…
                </td>
              </tr>
            )}
            {staff?.map((u) => (
              <tr key={u.id} className={picked?.id === u.id ? "is-pick" : undefined} aria-selected={picked?.id === u.id} onClick={() => !editing && show(u)}>
                <td>{u.username}</td>
                <td className="billgrid__desc">
                  {u.staffName}
                  {u.id === me.id ? " (you)" : ""}
                </td>
                <td>{LEVELS.find((l) => l.value === u.level)?.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="entry__buttons">
        <button type="button" className="btn" onClick={() => start("adding")} disabled={editing || busy}>
          New
        </button>
        <button type="button" className="btn btn--primary" onClick={() => setAsking("save")} disabled={mode !== "adding" || busy}>
          Save
        </button>
        <button type="button" className="btn" onClick={() => start("editing")} disabled={editing || !picked || busy}>
          Edit
        </button>
        <button type="button" className="btn btn--primary" onClick={() => setAsking("update")} disabled={mode !== "editing" || busy}>
          Update
        </button>
        <button type="button" className="btn btn--danger" onClick={() => setAsking("remove")} disabled={editing || !picked || picked.id === me.id || busy}>
          Remove
        </button>
        <button type="button" className="btn" onClick={cancel} disabled={!editing || busy}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => (editing ? setAsking("exit") : onExit())} disabled={busy}>
          Close
        </button>
      </div>

      {asking === "exit" && (
        <Modal title="Close without saving?" onClose={() => setAsking(null)}>
          <p>What you typed in the boxes will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(null)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={onExit}>
              Close without saving
            </button>
          </div>
        </Modal>
      )}
      {asking && asking !== "exit" && (
        <Modal title={asking === "save" ? "Save new Username" : asking === "update" ? "Update Username" : "Remove Username"} onClose={() => setAsking(null)} locked={busy}>
          <p>
            {asking === "save" ? "Save this staff? They can log on with this Username and Password." : asking === "update" ? "Update this staff?" : "Remove this staff? They can't log on any more; the activity log keeps their name."}
          </p>
          <p>
            <strong>{asking === "remove" ? picked?.username : boxes.username.trim()}</strong>
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(null)} autoFocus disabled={busy}>
              No
            </button>
            <button className={`btn ${asking === "remove" ? "btn--danger" : "btn--primary"}`} onClick={() => void commit()} disabled={busy}>
              Yes
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
