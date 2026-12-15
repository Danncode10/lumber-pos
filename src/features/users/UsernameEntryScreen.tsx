import { useCallback, useEffect, useRef, useState } from "react";
import { LEVELS, usersApi, type Level, type User, type UserInput } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";

type Boxes = { username: string; staffName: string; level: Level; password: string; confirm: string };
const EMPTY: Boxes = { username: "", staffName: "", level: "cashier", password: "", confirm: "" };
const boxesOf = (u: User | null): Boxes => (u ? { username: u.username, staffName: u.staffName, level: u.level, password: "", confirm: "" } : EMPTY);

/** The shortest password allowed (`MIN_PASSWORD` in domain/users.rs, which has the last word). */
const MIN_PASSWORD = 4;

/** What each level may do, in a few words (docs/FEATURES.md → Log on, staff and levels). */
const LEVEL_HINT: Record<Level, string> = {
  cashier: "Cashier: rings up sales, takes payments and enters papers.",
  encoder: "Encoder: the same as a cashier, and also edits, deletes and enters returns.",
  admin: "Admin: everything, also the staff and the Utility menu's special jobs.",
};

/**
 * Setup → Employee (their Username Entry, `pass1`), admin only: Staff Information (Username, Password, Confirm
 * Password, Staff Name; ours adds Level), STAFF NICK NAME TO RETRIEVE with RETRIEVE, and New, Save, Edit, Update,
 * Remove, Cancel, Close. Ours also lists the staff under the boxes (click one to change it). The boxes are always open
 * and no button is greyed out (the user, 2026-12-15): with nobody picked the boxes are a new staff, with one picked
 * they change that staff, and a button that can't do anything yet says what to do first.
 */
export function UsernameEntryScreen({ me, onMe, onExit }: { me: User; onMe: (u: User) => void; onExit: () => void }) {
  const [staff, setStaff] = useState<User[] | null>(null);
  const [picked, setPicked] = useState<User | null>(null);
  const [boxes, setBoxes] = useState<Boxes>(EMPTY);
  const [retrieve, setRetrieve] = useState("");
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"save" | "update" | "remove" | null>(null);
  /** Something that would lose what was typed, waiting for a yes. */
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const usernameBox = useRef<HTMLInputElement>(null);
  const passwordBox = useRef<HTMLInputElement>(null);
  const confirmBox = useRef<HTMLInputElement>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const base = boxesOf(picked);
  const dirty = (Object.keys(base) as (keyof Boxes)[]).some((k) => boxes[k] !== base[k]);

  const load = useCallback(async () => {
    try {
      setStaff(await usersApi.list());
    } catch (e) {
      setError(e as AppError);
    }
  }, []);
  useEffect(() => void load(), [load]);

  /** Put a staff (or, with null, a new one) in the boxes. */
  const show = (u: User | null) => {
    setPicked(u);
    setBoxes(boxesOf(u));
    setError(null);
    setDone(null);
  };
  const focusUsername = () => requestAnimationFrame(() => usernameBox.current?.select());
  const say = (message: string) => {
    setDone(null);
    setError({ kind: "invalid", message });
  };
  /** Do it now, or ask first when something typed would be lost. */
  const orAsk = (go: () => void) => (dirty ? setLeaving({ go }) : go());

  const addNew = () =>
    orAsk(() => {
      show(null);
      focusUsername();
    });

  const doRetrieve = () => {
    const t = retrieve.trim().toLowerCase();
    if (!t) return say("Type the staff's name first, or click them in the list.");
    if (!staff) return;
    const u = staff.find((s) => s.staffName.toLowerCase().includes(t) || s.username.toLowerCase() === t);
    if (u) orAsk(() => show(u));
    else say(`No staff named "${retrieve.trim()}".`);
  };

  /** The first thing missing in the boxes, with its box (Rust checks again on saving). */
  const missing = (): [string, React.RefObject<HTMLInputElement | null>] | null => {
    if (!boxes.username.trim()) return ["Type the Username.", usernameBox];
    if (!picked || boxes.password || boxes.confirm) {
      if ([...boxes.password].length < MIN_PASSWORD) return [`The Password needs at least ${MIN_PASSWORD} letters or numbers.`, passwordBox];
      if (boxes.password !== boxes.confirm) return ["Password and Confirm Password are not the same.", confirmBox];
    }
    if (!boxes.staffName.trim()) return ["Type the Staff Name.", nameBox];
    return null;
  };

  /** Save (a new staff) or Update (the picked one): check the boxes, then ask. */
  const save = () => {
    if (picked && !dirty) return say(`Nothing to save: change something in ${picked.username}'s boxes first.`);
    const problem = missing();
    if (problem) {
      say(problem[0]);
      problem[1].current?.focus();
      return;
    }
    setError(null);
    setAsking(picked ? "update" : "save");
  };
  const PICK_FIRST = "Click a staff in the list first.";
  const update = () => {
    if (picked) save();
    else say(dirty ? "This is a new staff: press Save." : PICK_FIRST);
  };
  const edit = () => (picked ? focusUsername() : say(PICK_FIRST));
  const remove = () => {
    if (!picked) say(PICK_FIRST);
    else if (picked.id === me.id) say("You can't remove yourself.");
    else orAsk(() => {
      show(picked);
      setAsking("remove");
    });
  };
  const cancel = () => show(dirty ? picked : null);

  const commit = async () => {
    const was = asking;
    setBusy(true);
    try {
      const input: UserInput = { ...boxes };
      if (was === "save") {
        const u = await usersApi.create(input);
        await load();
        // Empty boxes again, so the next thing typed is the next new staff and never changes this one.
        show(null);
        focusUsername();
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
        show(null);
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

  const set = (k: keyof Boxes) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setBoxes((b) => ({ ...b, [k]: e.target.value }));
    setError(null);
    setDone(null);
  };
  const mismatch = boxes.confirm !== "" && boxes.password !== boxes.confirm;

  return (
    <section className="page entry" aria-labelledby="users-title">
      <h1 id="users-title" className="entry__title">
        Username Entry
      </h1>

      <fieldset
        className="users__info"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
            e.preventDefault();
            save();
          }
        }}
      >
        <legend>Staff Information</legend>
        <p className="users__hint">
          {picked ? (
            <>
              Changing <strong>{picked.username}</strong>: type over what is wrong, then <strong>Update</strong>. For a new staff, press <strong>New</strong>.
            </>
          ) : (
            <>
              New staff: fill in the boxes, then <strong>Save</strong>. To change someone, click them in the list below.
            </>
          )}
        </p>
        <div className="entry__boxes">
          <label htmlFor="ue-username">Username</label>
          <input id="ue-username" ref={usernameBox} className="input" value={boxes.username} onChange={set("username")} maxLength={40} autoComplete="off" />
          <label htmlFor="ue-password">Password</label>
          <input id="ue-password" ref={passwordBox} type="password" className="input" value={boxes.password} onChange={set("password")} placeholder={picked ? "Leave empty to keep the old one" : "At least 4 letters or numbers"} autoComplete="new-password" />
          <label htmlFor="ue-confirm">Confirm Password</label>
          <input id="ue-confirm" ref={confirmBox} type="password" className="input" value={boxes.confirm} onChange={set("confirm")} aria-invalid={mismatch} autoComplete="new-password" />
          <label htmlFor="ue-name">Staff Name</label>
          <input id="ue-name" ref={nameBox} className="input" value={boxes.staffName} onChange={set("staffName")} maxLength={40} />
          <label htmlFor="ue-level">Level</label>
          <select id="ue-level" aria-describedby="ue-level-hint" className="input" value={boxes.level} onChange={set("level")}>
            {LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
          <p id="ue-level-hint" className="users__level muted">
            {LEVEL_HINT[boxes.level]}
          </p>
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
        <input id="ue-retrieve" className="input" value={retrieve} onChange={(e) => setRetrieve(e.target.value)} />
        <button type="submit" className="btn" disabled={busy}>
          RETRIEVE
        </button>
      </form>

      <div className="entry__grid users__grid">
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
              <tr key={u.id} className={picked?.id === u.id ? "is-pick" : undefined} aria-selected={picked?.id === u.id} tabIndex={0} onClick={() => picked?.id !== u.id && orAsk(() => show(u))} onKeyDown={(e) => e.key === "Enter" && picked?.id !== u.id && orAsk(() => show(u))}>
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
        <button type="button" className="btn" onClick={addNew} disabled={busy}>
          New
        </button>
        <button type="button" className={`btn${picked ? "" : " btn--primary"}`} onClick={save} disabled={busy}>
          Save
        </button>
        <button type="button" className="btn" onClick={edit} disabled={busy}>
          Edit
        </button>
        <button type="button" className={`btn${picked ? " btn--primary" : ""}`} onClick={update} disabled={busy}>
          Update
        </button>
        <button type="button" className="btn btn--danger" onClick={remove} disabled={busy}>
          Remove
        </button>
        <button type="button" className="btn" onClick={cancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => orAsk(onExit)} disabled={busy}>
          Close
        </button>
      </div>

      {leaving && (
        <Modal title="Leave without saving?" onClose={() => setLeaving(null)}>
          <p>What you typed in the boxes will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setLeaving(null)} autoFocus>
              Keep working
            </button>
            <button
              className="btn btn--danger"
              onClick={() => {
                setLeaving(null);
                leaving.go();
              }}
            >
              Leave without saving
            </button>
          </div>
        </Modal>
      )}
      {asking && (
        <Modal title={asking === "save" ? "Save new Username" : asking === "update" ? "Update Username" : "Remove Username"} onClose={() => setAsking(null)} locked={busy}>
          <p>
            {asking === "save" ? "Save this staff? They can log on with this Username and Password." : asking === "update" ? "Update this staff?" : "Remove this staff? They can't log on any more; the activity log keeps their name."}
          </p>
          <p>
            <strong>
              {asking === "save" ? boxes.username.trim() : picked?.username}
              {asking === "update" && boxes.username.trim() !== picked?.username ? ` → ${boxes.username.trim()}` : ""}
            </strong>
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
