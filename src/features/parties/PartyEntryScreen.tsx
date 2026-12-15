import { useCallback, useEffect, useRef, useState } from "react";
import { partiesApi, type Party, type PartyRow } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { LeaveDialog, WorkSay, type Tip } from "../../components/Work";
import { peso, toCents } from "../../lib/format";

const PAGE = 50;

type Boxes = { code: string; name: string; address: string; contact: string; creditLimit: string };
type Box = "code" | "name" | "limit";
const EMPTY: Boxes = { code: "", name: "", address: "", contact: "", creditLimit: "" };

/** The old screen's words for each party. */
const WORDS: Record<Party, { title: string; column: string; noun: string }> = {
  supplier: { title: "Supplier's Entry", column: "Supplier", noun: "Suppliers" },
  customer: { title: "Customer's Entry", column: "Customer", noun: "Customers" },
};

function boxesOf(r: PartyRow | null): Boxes {
  if (!r) return EMPTY;
  return { code: r.code, name: r.name, address: r.address, contact: r.contact, creditLimit: r.creditLimitCents ? (r.creditLimitCents / 100).toFixed(2) : "" };
}

/**
 * Setup → Supplier / Customer, the old Supplier's Entry and Customer's Entry in the modern look: the boxes on top
 * (Code, theirs: Cust. no, Company, Address, Contact no, and Credit Limit for customers), Find and the list below, and Add New, Cancel,
 * Save, Edit, Update, Delete, Exit. The boxes are always open: nobody picked = a new one, a picked row = change that one.
 * Save, Update and Delete ask first.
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
  const [boxes, setBoxes] = useState<Boxes>(EMPTY);
  const [asking, setAsking] = useState<"save" | "update" | "delete" | null>(null);
  /** Something that would lose what was typed, waiting for a yes. */
  const [leaving, setLeaving] = useState<{ verb: string; go: () => void } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [tip, setTip] = useState<Tip<Box> | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const limitRef = useRef<HTMLInputElement>(null);
  const base = boxesOf(picked);
  const dirty = (Object.keys(base) as (keyof Boxes)[]).some((k) => boxes[k] !== base[k]);
  const one = words.column.toLowerCase();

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

  const quiet = () => {
    setError(null);
    setTip(null);
    setDone(null);
  };
  /** Put a row (or, with null, a new one) in the boxes. */
  const show = (r: PartyRow | null) => {
    setPicked(r);
    setBoxes(boxesOf(r));
    quiet();
  };
  const focusName = () => requestAnimationFrame(() => nameRef.current?.select());
  const say = (message: string, at: Box | null = null) => {
    quiet();
    setTip({ message, at });
    if (at) ({ code: codeRef, name: nameRef, limit: limitRef })[at].current?.focus();
  };
  /** Do it now, or ask first when something typed would be lost. */
  const orAsk = (go: () => void, verb = "Leave") => (dirty ? setLeaving({ verb, go }) : go());

  const pick = (r: PartyRow) => picked?.id !== r.id && orAsk(() => show(r));
  const set = (k: keyof Boxes) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setBoxes((b) => ({ ...b, [k]: e.target.value }));
    quiet();
  };

  const addNew = () =>
    orAsk(() => {
      show(null);
      focusName();
    });
  const PICK_FIRST = `Click a ${one} in the list first.`;
  const edit = () => (picked ? focusName() : say(PICK_FIRST));
  const cancel = () => show(dirty ? picked : null);

  /** Save (a new one) or Update (the picked one): check the boxes, then ask. */
  const save = () => {
    if (picked && !dirty) return say(`Nothing to save: change something in ${picked.name}'s boxes first.`);
    if (picked?.code && !boxes.code.trim()) return say("Type the Code.", "code");
    if (!boxes.name.trim()) return say("Type the Company name.", "name");
    if (isCustomer && boxes.creditLimit.trim() && toCents(boxes.creditLimit) === null) return say("Credit Limit must be a number (e.g. 5000).", "limit");
    quiet();
    setAsking(picked ? "update" : "save");
  };
  const update = () => {
    if (picked) save();
    else say(dirty ? `This is a new ${one}: press Save.` : PICK_FIRST);
  };
  const remove = () => {
    if (!picked) say(PICK_FIRST);
    else
      orAsk(() => {
        show(picked);
        setAsking("delete");
      });
  };

  /** The sparkle in the Code box: put the next free number in it. */
  const giveCode = async () => {
    quiet();
    setBusy(true);
    try {
      const code = await partiesApi.nextCode(party);
      setBoxes((b) => ({ ...b, code }));
      codeRef.current?.focus();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };
  /** Rust refused the Code in the box: mark it red (the message names who has it). */
  const codeTaken = error?.kind === "invalid" && error.message.startsWith("Code ");

  const commit = async () => {
    const what = asking;
    setAsking(null);
    setBusy(true);
    setError(null);
    try {
      if (what === "delete" && picked) {
        await partiesApi.hide(party, picked.id);
        show(null);
        setDone(`${picked.name} was deleted.`);
      } else {
        const saved = await partiesApi.save(party, {
          id: what === "update" && picked ? picked.id : null,
          code: boxes.code,
          name: boxes.name,
          address: boxes.address,
          contact: boxes.contact,
          creditLimitCents: isCustomer ? (toCents(boxes.creditLimit) ?? 0) : 0,
        });
        // After a new one the boxes are empty again, so the next thing typed never changes the one just saved.
        show(what === "save" ? null : saved);
        if (what === "save") focusName();
        setDone(what === "save" ? `${saved.name} was added (Code ${saved.code}).` : `${saved.name} was updated.`);
      }
      await load(offset, query);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  // Something typed and not saved: leaving through a menu asks first (App), and so does Exit.
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  const columns = isCustomer ? 6 : 4;

  return (
    <section className="page" aria-labelledby="entry-title">
      <header className="page__head">
        <h1 id="entry-title">{words.title}</h1>
        <span className={`work__state${picked ? " is-changing" : ""}`}>{picked ? `Changing ${picked.name}` : `New ${one}`}</span>
      </header>

      <div className="work">
        <div className="work__body work__body--stack">
          <div
            className="work__pane party__boxes"
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
                e.preventDefault();
                save();
              }
            }}
          >
            <Field id="pe-code" label="Code" error={tip?.at === "code" ? tip.message : null}>
              <div className="inputbtn">
                <input
                  id="pe-code"
                  aria-describedby={noteId("pe-code")}
                  aria-invalid={tip?.at === "code" || codeTaken}
                  ref={codeRef}
                  className="input"
                  value={boxes.code}
                  onChange={set("code")}
                  placeholder={picked ? "" : "Next number"}
                  maxLength={20}
                />
                <button type="button" className="inputbtn__btn" onClick={() => void giveCode()} disabled={busy} aria-label="Give the next free code" title="Give the next free code">
                  <Icon name="sparkle" size={18} />
                </button>
              </div>
            </Field>
            <Field id="pe-name" label="Company" error={tip?.at === "name" ? tip.message : null}>
              <input id="pe-name" aria-describedby={noteId("pe-name")} aria-invalid={tip?.at === "name"} ref={nameRef} className="input" value={boxes.name} onChange={set("name")} maxLength={80} />
            </Field>
            <Field id="pe-address" label="Address">
              <input id="pe-address" className="input" value={boxes.address} onChange={set("address")} maxLength={120} />
            </Field>
            <Field id="pe-contact" label="Contact no.">
              <input id="pe-contact" className="input" value={boxes.contact} onChange={set("contact")} maxLength={60} />
            </Field>
            {isCustomer && (
              <Field id="pe-limit" label="Credit Limit" error={tip?.at === "limit" ? tip.message : null}>
                <input
                  id="pe-limit"
                  aria-describedby={noteId("pe-limit")}
                  aria-invalid={tip?.at === "limit"}
                  ref={limitRef}
                  className="input num"
                  inputMode="decimal"
                  value={boxes.creditLimit}
                  onChange={set("creditLimit")}
                  placeholder="0.00"
                />
              </Field>
            )}
          </div>

          <div className="work__pane">
            <div className="work__find">
              <label htmlFor="pe-search" className="label">
                Find
              </label>
              <input id="pe-search" className="input" type="search" placeholder={`${words.column} or Code`} value={query} onChange={(e) => setQuery(e.target.value)} />
              <Pager offset={offset} limit={PAGE} total={total} onPage={(at) => void load(at, query)} label={`${words.noun} pages`} />
            </div>
            {loadError && <ErrorBanner error={loadError} onRetry={() => void load(offset, query)} />}
            <div className="work__list work__list--stack">
              <table className="table table--click" aria-label={words.noun}>
                <thead>
                  <tr>
                    <th>{words.column}</th>
                    <th className="num">Code</th>
                    <th>Address</th>
                    {isCustomer ? (
                      <>
                        <th className="num">Avail. Balance</th>
                        <th className="num">PDC</th>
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
                      <td colSpan={columns} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {!loading && !loadError && rows.length === 0 && (
                    <tr>
                      <td colSpan={columns} className="muted">
                        {query ? `No ${one} matches "${query}".` : `No ${words.noun.toLowerCase()} yet: type the first one in the boxes, then press Save.`}
                      </td>
                    </tr>
                  )}
                  {rows.map((r) => (
                    <tr key={r.id} className={picked?.id === r.id ? "is-pick" : undefined} aria-selected={picked?.id === r.id} tabIndex={0} onClick={() => pick(r)} onKeyDown={(e) => e.key === "Enter" && pick(r)}>
                      <td className="strong">{r.name}</td>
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
          </div>
        </div>

        <div className="work__foot">
          <WorkSay error={error} tip={tip} done={done} />
          <div className="work__bar">
            <button type="button" className="btn" onClick={addNew} disabled={busy}>
              Add New
            </button>
            <button type="button" className="btn" onClick={cancel} disabled={busy}>
              Cancel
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
              Delete
            </button>
            <button type="button" className="btn btn--ghost work__close" onClick={() => orAsk(onExit, "Exit")} disabled={busy}>
              Exit
            </button>
          </div>
        </div>
      </div>

      {leaving && (
        <LeaveDialog
          verb={leaving.verb}
          onStay={() => setLeaving(null)}
          onLeave={() => {
            setLeaving(null);
            leaving.go();
          }}
        />
      )}
      {asking && (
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
