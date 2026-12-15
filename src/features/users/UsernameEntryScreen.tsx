import { useCallback, useEffect, useRef, useState } from "react";
import { LEVELS, usersApi, type Level, type User, type UserInput } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";

type Boxes = { username: string; staffName: string; level: Level; password: string; confirm: string };
const EMPTY: Boxes = { username: "", staffName: "", level: "cashier", password: "", confirm: "" };
const boxesOf = (u: User | null): Boxes => (u ? { username: u.username, staffName: u.staffName, level: u.level, password: "", confirm: "" } : EMPTY);

/** A box on this screen; a tip can belong to one. */
type Box = "username" | "password" | "confirm" | "name" | "retrieve";

/** The shortest password allowed (`MIN_PASSWORD` in domain/users.rs, which has the last word). */
const MIN_PASSWORD = 4;

const NOT_SAME = "Password and Confirm Password are not the same.";

/** What each level may do, in a few words (docs/FEATURES.md → Log on, staff and levels). */
const LEVEL_HINT: Record<Level, string> = {
  cashier: "Rings up sales, takes payments and enters papers.",
  encoder: "The same as a cashier, and also edits, deletes and enters returns.",
  admin: "Everything, also the staff and the Utility menu's special jobs.",
};

/**
 * Setup → Employee (their Username Entry, `pass1`), admin only: Staff Information (Username, Password, Confirm
 * Password, Staff Name; ours adds Level), STAFF NICK NAME TO RETRIEVE with RETRIEVE, and New, Save, Edit, Update,
 * Remove, Cancel, Close. Ours also lists the staff under the boxes (click one to change it). The boxes are always open
 * and no button is greyed out (the user, 2026-12-15): with nobody picked the boxes are a new staff, with one picked
 * they change that staff, and a button that can't do anything yet says what to do first.
 *
 * The model for `/modernize-ui`: one card (`work`), the boxes left, search and list right, their buttons in their order
 * in the bar at the bottom.
 */
export function UsernameEntryScreen({ me, onMe, onExit }: { me: User; onMe: (u: User) => void; onExit: () => void }) {
  const [staff, setStaff] = useState<User[] | null>(null);
  const [picked, setPicked] = useState<User | null>(null);
  const [boxes, setBoxes] = useState<Boxes>(EMPTY);
  const [retrieve, setRetrieve] = useState("");
  const [error, setError] = useState<AppError | null>(null);
  /** What to do first, under the box it belongs to (or above the buttons). */
  const [tip, setTip] = useState<{ message: string; at: Box | null } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"save" | "update" | "remove" | null>(null);
  /** Something that would lose what was typed, waiting for a yes. */
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const usernameBox = useRef<HTMLInputElement>(null);
  const passwordBox = useRef<HTMLInputElement>(null);
  const confirmBox = useRef<HTMLInputElement>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const retrieveBox = useRef<HTMLInputElement>(null);
  const base = boxesOf(picked);
  const dirty = (Object.keys(base) as (keyof Boxes)[]).some((k) => boxes[k] !== base[k]);

  const load = useCallback(async () => {
    try {
      setStaff(await usersApi.list());
      setError(null);
    } catch (e) {
      setError(e as AppError);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const quiet = () => {
    setError(null);
    setTip(null);
    setDone(null);
  };

  /** Put a staff (or, with null, a new one) in the boxes. */
  const show = (u: User | null) => {
    setPicked(u);
    setBoxes(boxesOf(u));
    quiet();
  };
  const focusUsername = () => requestAnimationFrame(() => usernameBox.current?.select());
  const say = (message: string, at: Box | null = null) => {
    quiet();
    setTip({ message, at });
    if (at) ({ username: usernameBox, password: passwordBox, confirm: confirmBox, name: nameBox, retrieve: retrieveBox })[at].current?.focus();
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
    if (!t) return say("Type the staff's name first, or click them in the list.", "retrieve");
    if (!staff) return;
    const u = staff.find((s) => s.staffName.toLowerCase().includes(t) || s.username.toLowerCase() === t);
    if (u) orAsk(() => show(u));
    else say(`No staff named "${retrieve.trim()}".`, "retrieve");
  };

  /** The first thing missing in the boxes, with its box (Rust checks again on saving). */
  const missing = (): [string, Box] | null => {
    if (!boxes.username.trim()) return ["Type the Username.", "username"];
    if (!picked || boxes.password || boxes.confirm) {
      if ([...boxes.password].length < MIN_PASSWORD) return [`The Password needs at least ${MIN_PASSWORD} letters or numbers.`, "password"];
      if (boxes.password !== boxes.confirm) return [NOT_SAME, "confirm"];
    }
    if (!boxes.staffName.trim()) return ["Type the Staff Name.", "name"];
    return null;
  };

  /** Save (a new staff) or Update (the picked one): check the boxes, then ask. */
  const save = () => {
    if (picked && !dirty) return say(`Nothing to save: change something in ${picked.username}'s boxes first.`);
    const problem = missing();
    if (problem) return say(...problem);
    quiet();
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

  const set = (k: keyof Boxes) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setBoxes((b) => ({ ...b, [k]: e.target.value }));
    quiet();
  };
  const tipAt = (at: Box) => (tip?.at === at ? tip.message : null);
  const mismatch = boxes.confirm !== "" && boxes.password !== boxes.confirm;
  const pick = (u: User) => picked?.id !== u.id && orAsk(() => show(u));

  return (
    <section className="page" aria-labelledby="users-title">
      <header className="page__head">
        <div>
          <h1 id="users-title">Username Entry</h1>
          <p className="muted">Who can log on, and what each one may do.</p>
        </div>
      </header>

      <div className="work">
        <div className="work__body">
          <section
            className="work__pane"
            aria-labelledby="ue-info"
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
                e.preventDefault();
                save();
              }
            }}
          >
            <div className="work__head">
              <h2 id="ue-info">Staff Information</h2>
              <span className={`work__state${picked ? " is-changing" : ""}`}>{picked ? `Changing ${picked.username}` : "New staff"}</span>
            </div>
            <Field id="ue-username" label="Username" error={tipAt("username")}>
              <input id="ue-username" aria-describedby={noteId("ue-username")} aria-invalid={tip?.at === "username"} ref={usernameBox} className="input" value={boxes.username} onChange={set("username")} maxLength={40} autoComplete="off" />
            </Field>
            <div className="work__two">
              <Field id="ue-password" label="Password" hint={picked ? "Leave empty to keep the old one." : `At least ${MIN_PASSWORD} letters or numbers.`} error={tipAt("password")}>
                <input id="ue-password" aria-describedby={noteId("ue-password")} aria-invalid={tip?.at === "password"} ref={passwordBox} type="password" className="input" value={boxes.password} onChange={set("password")} autoComplete="new-password" />
              </Field>
              <Field id="ue-confirm" label="Confirm Password" hint="Type it again." error={mismatch ? NOT_SAME : tipAt("confirm")}>
                <input id="ue-confirm" aria-describedby={noteId("ue-confirm")} aria-invalid={mismatch || tip?.at === "confirm"} ref={confirmBox} type="password" className="input" value={boxes.confirm} onChange={set("confirm")} autoComplete="new-password" />
              </Field>
            </div>
            <Field id="ue-name" label="Staff Name" error={tipAt("name")}>
              <input id="ue-name" aria-describedby={noteId("ue-name")} aria-invalid={tip?.at === "name"} ref={nameBox} className="input" value={boxes.staffName} onChange={set("staffName")} maxLength={40} />
            </Field>
            <div className="field">
              <span className="label" id="ue-level">
                Level
              </span>
              <div className="segmented" role="radiogroup" aria-labelledby="ue-level" aria-describedby={noteId("ue-level")}>
                {LEVELS.map((l) => (
                  <label key={l.value} className={`segmented__item segmented__item--radio${boxes.level === l.value ? " is-on" : ""}`}>
                    <input type="radio" name="ue-level" value={l.value} checked={boxes.level === l.value} onChange={set("level")} />
                    {l.label}
                  </label>
                ))}
              </div>
              <p id={noteId("ue-level")} className="field__hint">
                {LEVEL_HINT[boxes.level]}
              </p>
            </div>
          </section>

          <section className="work__pane" aria-label="Staff list">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                doRetrieve();
              }}
            >
              <Field id="ue-retrieve" label="Staff nick name to retrieve" error={tipAt("retrieve")}>
                <div className="row">
                  <input
                    id="ue-retrieve"
                    aria-describedby={noteId("ue-retrieve")}
                    ref={retrieveBox}
                    className="input"
                    value={retrieve}
                    onChange={(e) => {
                      setRetrieve(e.target.value);
                      setTip(null);
                    }}
                  />
                  <button type="submit" className="btn" disabled={busy}>
                    Retrieve
                  </button>
                </div>
              </Field>
            </form>
            <div className="work__list">
              <table className="table table--click" aria-label="Staff">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Staff Name</th>
                    <th>Level</th>
                  </tr>
                </thead>
                <tbody>
                  {staff === null && !error && (
                    <tr>
                      <td colSpan={3} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {staff?.map((u) => (
                    <tr key={u.id} className={picked?.id === u.id ? "is-pick" : undefined} aria-selected={picked?.id === u.id} tabIndex={0} onClick={() => pick(u)} onKeyDown={(e) => e.key === "Enter" && pick(u)}>
                      <td className="strong">{u.username}</td>
                      <td>
                        {u.staffName}
                        {u.id === me.id && <span className="muted"> (you)</span>}
                      </td>
                      <td>{LEVELS.find((l) => l.value === u.level)?.label}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="work__foot">
          {(error || done || (tip && !tip.at)) && (
            <div className="work__say">
              {error && <ErrorBanner error={error} onRetry={staff === null ? () => void load() : undefined} />}
              {tip && !tip.at && (
                <p className="banner banner--warn" role="alert">
                  {tip.message}
                </p>
              )}
              {done && (
                <p className="banner banner--ok" role="status">
                  {done}
                </p>
              )}
            </div>
          )}

          <div className="work__bar">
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
            <button type="button" className="btn btn--danger-quiet" onClick={remove} disabled={busy}>
              Remove
            </button>
            <button type="button" className="btn" onClick={cancel} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn btn--ghost work__close" onClick={() => orAsk(onExit)} disabled={busy}>
              Close
            </button>
          </div>
        </div>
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
