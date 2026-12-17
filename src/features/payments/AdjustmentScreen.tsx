import { useCallback, useEffect, useRef, useState } from "react";
import { adjustmentsApi, partiesApi, type AdjKind, type Adjustment, type Party, type PartyRow } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { LeaveDialog, WorkSay, type Tip } from "../../components/Work";
import { amount } from "../billing/format";
import { AddPartyDialog } from "../parties/AddPartyDialog";

const PAGE = 50;
const plain = (cents: number) => amount(cents).replace("₱", "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-PH");
function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Box = "adj-name" | "adj-ref" | "adj-amount";

/** Exported for any tests referencing the old helper. */
export function adjustWords(party: Party, kind: AdjKind) {
  const who = party === "customer" ? "Customer" : "Supplier";
  return {
    who,
    title: kind === "plus" ? `Adjust Payment + for ${who}s` : `Adjust Payment Less for ${who}s`,
    amountLabel: kind === "plus" ? "Interest Amount" : "Adjust Payment less Amount",
  };
}

/**
 * Transaction → Payment Adjustment ▸ Customer / Supplier (unified screen): add (+), subtract (-), search, edit and
 * delete balance adjustments all in one place. Cashiers can add and view; encoders and admins can also edit or delete.
 */
export function AdjustmentScreen({
  party,
  kind: initialKind = "plus",
  mayEdit = true,
  onExit,
  onDirty,
}: {
  party: Party;
  kind?: AdjKind | undefined;
  mayEdit?: boolean;
  onExit: () => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const who = party === "customer" ? "Customer" : "Supplier";

  // ── Form state (left pane: new or editing a picked saved adjustment) ────────
  const [picked, setPicked] = useState<Adjustment | null>(null);
  const [kind, setKind] = useState<AdjKind>(initialKind);
  const [name, setName] = useState("");
  const [matches, setMatches] = useState<PartyRow[]>([]);
  const [chosen, setChosen] = useState<PartyRow | null>(null);
  const [date, setDate] = useState(today());
  const [refNo, setRefNo] = useState("");
  const [description, setDescription] = useState("");
  const [money, setMoney] = useState("");
  const [edited, setEdited] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ask, setAsk] = useState<"save" | "update" | "delete" | "clear" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [tip, setTip] = useState<Tip<Box> | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const nameBox = useRef<HTMLInputElement>(null);

  // ── Saved adjustments list (right pane) ─────────────────────────────────────
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Adjustment[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [listError, setListError] = useState<AppError | null>(null);

  const dirty = picked ? edited : Boolean(name || refNo || description || money);
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const loadList = useCallback(async () => {
    try {
      const page = await adjustmentsApi.list(party, query, offset, PAGE);
      setRows(page.items);
      setTotal(page.total);
      setListError(null);
    } catch (e) {
      setListError(e as AppError);
    }
  }, [party, query, offset]);
  useEffect(() => setOffset(0), [query]);
  useEffect(() => {
    const t = window.setTimeout(() => void loadList(), 120);
    return () => window.clearTimeout(t);
  }, [loadList]);

  useEffect(() => {
    if (picked || !name.trim() || chosen?.name === name) {
      setMatches([]);
      return;
    }
    const t = window.setTimeout(() => {
      partiesApi
        .list(party, name, 0, 8)
        .then((p) => setMatches(p.items))
        .catch((e) => setError(e as AppError));
    }, 120);
    return () => window.clearTimeout(t);
  }, [picked, name, party, chosen]);

  const quiet = () => {
    setError(null);
    setTip(null);
    setDone(null);
  };

  const resetForm = (nextKind = kind) => {
    setPicked(null);
    setKind(nextKind);
    setName("");
    setChosen(null);
    setMatches([]);
    setDate(today());
    setRefNo("");
    setDescription("");
    setMoney("");
    setEdited(false);
    quiet();
    nameBox.current?.focus();
  };

  const pickRow = (a: Adjustment) => {
    if (!mayEdit) {
      setTip({ at: null, message: "Only an encoder or the admin can edit or delete saved adjustments." });
      return;
    }
    if (dirty && picked?.id !== a.id) {
      setTip({ at: null, message: picked ? "Press Update or Cancel before picking another one." : "Save or Clear your new adjustment first." });
      return;
    }
    setPicked(a);
    setKind(a.kind);
    setName(a.partyName);
    setChosen(null);
    setMatches([]);
    setDate(ymd(a.at));
    setRefNo(a.refNo);
    setDescription(a.description);
    setMoney((a.amountCents / 100).toFixed(2));
    setEdited(false);
    quiet();
  };

  const chooseParty = (p: PartyRow) => {
    setChosen(p);
    setName(p.name);
    setMatches([]);
    quiet();
  };

  const change = (fn: () => void) => {
    fn();
    if (picked) setEdited(true);
    quiet();
  };

  const cents = toCents(money);
  const nextBal = !picked && chosen && cents !== null && cents > 0 ? chosen.balanceCents + (kind === "plus" ? cents : -cents) : null;

  const trySubmit = () => {
    const missing: [Box, string] | null =
      !picked && !chosen
        ? ["adj-name", `Pick the ${who.toLowerCase()} from the list.`]
        : !refNo.trim()
          ? ["adj-ref", "Type the Inv No. (e.g. INT-1)."]
          : cents === null || cents <= 0
            ? ["adj-amount", "Type an amount above 0."]
            : null;
    quiet();
    if (missing) {
      setTip({ at: missing[0], message: missing[1] });
      document.getElementById(missing[0])?.focus();
      return;
    }
    setAsk(picked ? "update" : "save");
  };

  const saveNew = async () => {
    setAsk(null);
    if (!chosen) return;
    setBusy(true);
    try {
      const a = await adjustmentsApi.save({
        party,
        partyId: chosen.id,
        kind,
        at: date === today() ? null : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now()),
        refNo,
        description,
        amountCents: cents ?? 0,
      });
      resetForm(kind);
      setDone(`Saved: ${a.kind === "plus" ? "+" : "−"}${amount(a.amountCents)} for ${a.partyName} (Inv No. ${a.refNo}).`);
      await loadList();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    setAsk(null);
    if (!picked) return;
    setBusy(true);
    try {
      const after = await adjustmentsApi.update(picked.id, {
        party,
        partyId: picked.partyId,
        kind,
        at: date === ymd(picked.at) ? picked.at : Math.min(new Date(`${date}T12:00:00`).getTime(), Date.now()),
        refNo,
        description,
        amountCents: cents ?? 0,
      });
      setPicked(after);
      setEdited(false);
      setDone(`Updated Inv No. ${after.refNo} (${after.partyName}).`);
      await loadList();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setAsk(null);
    if (!picked) return;
    setBusy(true);
    try {
      const ref = picked.refNo;
      const whoName = picked.partyName;
      await adjustmentsApi.delete(party, picked.id);
      resetForm(kind);
      setDone(`Deleted Inv No. ${ref} (${whoName}).`);
      await loadList();
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const wrong = (at: Box) => (tip?.at === at ? tip.message : null);

  return (
    <section className="page--desk" aria-labelledby="adjust-title">
      <h1 id="adjust-title" className="sr-only">
        {who} Payment Adjustments
      </h1>
      <div className="work work--fill">
        <div className="work__body work__body--desk">
          <div className="work__pane">
            <div className="work__head">
              <h2>{picked ? `Editing ${picked.partyName}` : `New ${who} Adjustment`}</h2>
              {picked ? (
                <button type="button" className="btn" disabled={busy} onClick={() => (edited ? setAsk("clear") : resetForm(kind))}>
                  + New adjustment
                </button>
              ) : (
                <span className="work__state">{kind === "plus" ? "Adds to balance (+)" : "Subtracts (−)"}</span>
              )}
            </div>
            <p className="muted pay__note">
              {party === "customer"
                ? "Add (+) extra utang (late interest, fee) or subtract (−) from what a customer owes (rebate, discount) — no invoice needed."
                : "Add (+) or subtract (−) from what the shop owes a supplier — no delivery bill needed."}
            </p>

            <div className="field">
              <span id="adj-kind" className="label">
                Type
              </span>
              <div className="segmented" role="radiogroup" aria-labelledby="adj-kind">
                <label className={`segmented__item segmented__item--radio${kind === "plus" ? " is-on" : ""}`}>
                  <input type="radio" name="adj-kind" disabled={busy} checked={kind === "plus"} onChange={() => change(() => setKind("plus"))} />
                  Add (+) · owes more
                </label>
                <label className={`segmented__item segmented__item--radio${kind === "minus" ? " is-on" : ""}`}>
                  <input type="radio" name="adj-kind" disabled={busy} checked={kind === "minus"} onChange={() => change(() => setKind("minus"))} />
                  Subtract (−) · owes less
                </label>
              </div>
            </div>

            {picked ? (
              <div className="field">
                <span className="label">{who}</span>
                <span className="field__text strong">{picked.partyName}</span>
              </div>
            ) : (
              <Field
                id="adj-name"
                label={`Company / ${who}'s Name`}
                error={wrong("adj-name")}
                hint={
                  chosen ? (
                    <>
                      Code <output aria-label="Code">{chosen.code}</output> · Balance now: <strong>{amount(chosen.balanceCents)}</strong>
                      {nextBal !== null && (
                        <>
                          {" "}
                          → after this: <strong>{amount(nextBal)}</strong>
                        </>
                      )}
                    </>
                  ) : (
                    "Type part of the name, then click it in the list."
                  )
                }
              >
                <div className="row adjust__pick">
                  <input
                    id="adj-name"
                    ref={nameBox}
                    className="input"
                    autoComplete="off"
                    autoFocus
                    aria-describedby={noteId("adj-name")}
                    aria-invalid={wrong("adj-name") !== null}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setChosen(null);
                      quiet();
                    }}
                  />
                  {!chosen && (
                    <button type="button" className="btn" onClick={() => setAdding(true)}>
                      + Add {party}
                    </button>
                  )}
                  {matches.length > 0 && (
                    <ul className="adjust__matches" role="listbox" aria-label={`${who}s found`}>
                      {matches.map((m) => (
                        <li key={m.id} role="option" aria-selected={false}>
                          <button type="button" className="btn btn--ghost" onClick={() => chooseParty(m)}>
                            {m.name} <span className="muted">{m.code}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Field>
            )}

            <div className="work__two">
              <Field id="adj-date" label="Date">
                <input id="adj-date" className="input" type="date" max={today()} disabled={busy} value={date} onChange={(e) => change(() => setDate(e.target.value || today()))} />
              </Field>
              <Field id="adj-ref" label="Inv No." hint="Any ref no. (e.g. INT-1 or LESS-1)" error={wrong("adj-ref")}>
                <input id="adj-ref" className="input" maxLength={20} disabled={busy} placeholder={kind === "plus" ? "INT-1" : "LESS-1"} aria-describedby={noteId("adj-ref")} aria-invalid={wrong("adj-ref") !== null} value={refNo} onChange={(e) => change(() => setRefNo(e.target.value))} />
              </Field>
            </div>

            <Field id="adj-desc" label="Reason (Description)">
              <input
                id="adj-desc"
                className="input"
                maxLength={120}
                disabled={busy}
                placeholder={kind === "plus" ? "Why they owe more (e.g. late interest, delivery fee)" : "Why they owe less (e.g. rebate, discount, correction)"}
                value={description}
                onChange={(e) => change(() => setDescription(e.target.value))}
              />
            </Field>

            <Field
              id="adj-amount"
              label={kind === "plus" ? "Amount to add (+)" : "Amount to subtract (−)"}
              hint={kind === "plus" ? `Adds to what the ${party === "customer" ? "customer owes us" : "store owes the supplier"}.` : `Takes off what the ${party === "customer" ? "customer owes us" : "store owes the supplier"}.`}
              error={wrong("adj-amount")}
            >
              <input id="adj-amount" className="input num" inputMode="decimal" disabled={busy} aria-describedby={noteId("adj-amount")} aria-invalid={wrong("adj-amount") !== null} value={money} onChange={(e) => change(() => setMoney(e.target.value))} />
            </Field>

            <WorkSay error={error} tip={tip} done={done} />
            <div className="desk__end">
              <div className="work__bar">
                {picked ? (
                  <>
                    {edited && (
                      <>
                        <button type="button" className="btn btn--primary" disabled={busy} onClick={trySubmit}>
                          {busy ? "Updating…" : "Update"}
                        </button>
                        <button type="button" className="btn" disabled={busy} onClick={() => pickRow(picked)}>
                          Cancel
                        </button>
                      </>
                    )}
                    {!edited && (
                      <button type="button" className="btn btn--danger-quiet" disabled={busy} onClick={() => setAsk("delete")}>
                        Delete
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button type="button" className="btn btn--primary" disabled={busy} onClick={trySubmit}>
                      {busy ? "Saving…" : "Save"}
                    </button>
                    {dirty && (
                      <button type="button" className="btn" disabled={busy} onClick={() => setAsk("clear")}>
                        Clear
                      </button>
                    )}
                  </>
                )}
                <button type="button" className="btn btn--ghost work__close" disabled={busy} onClick={() => (dirty ? setAsk("exit") : onExit())}>
                  Exit
                </button>
              </div>
            </div>
          </div>

          <div className="work__pane">
            <div className="work__find">
              <label htmlFor="adj-find" className="label">
                Search
              </label>
              <input id="adj-find" className="input" type="search" placeholder={`${who}, Inv. no or Reason…`} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="work__list work__list--dense">
              <table className="table table--click" aria-label={`${who} adjustments`}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Inv. no</th>
                    <th>{who}</th>
                    <th>Type</th>
                    <th className="num">Amount</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {rows === null && !listError && (
                    <tr>
                      <td colSpan={6} className="muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {rows?.length === 0 && (
                    <tr>
                      <td colSpan={6} className="muted">
                        {query ? `No adjustment matches "${query}".` : "No saved adjustments yet."}
                      </td>
                    </tr>
                  )}
                  {rows?.map((a) => (
                    <tr
                      key={a.id}
                      tabIndex={0}
                      className={picked?.id === a.id ? "is-pick" : undefined}
                      aria-selected={picked?.id === a.id}
                      onClick={() => pickRow(a)}
                      onKeyDown={(e) => e.key === "Enter" && pickRow(a)}
                    >
                      <td>{day(a.at)}</td>
                      <td className="strong">{a.refNo}</td>
                      <td className="work__name">{a.partyName}</td>
                      <td>{a.kind === "plus" ? "+ Plus" : "− Less"}</td>
                      <td className="num strong">{plain(a.amountCents)}</td>
                      <td>{a.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {listError && <ErrorBanner error={listError} onRetry={loadList} />}
            <p className="muted work__count">
              {mayEdit ? "Click any row to edit or delete it." : "Only an encoder or admin can edit or delete saved adjustments."}
            </p>
            <Pager offset={offset} limit={PAGE} total={total} onPage={setOffset} label="Adjustment pages" />
          </div>
        </div>
      </div>

      {adding && (
        <AddPartyDialog
          party={party}
          name={name}
          onClose={() => setAdding(false)}
          onAdded={(p) => {
            setAdding(false);
            chooseParty(p);
          }}
        />
      )}
      {ask === "save" && chosen && (
        <Modal title={`Save ${who} Adjustment`} onClose={() => setAsk(null)}>
          <p>Are you sure all detail are correct and final?</p>
          <p className="muted">
            {chosen.name} · Inv No. {refNo.trim()} · {kind === "plus" ? `adds ${amount(cents ?? 0)}` : `subtracts ${amount(cents ?? 0)}`}
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--primary" onClick={() => void saveNew()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {ask === "update" && picked && (
        <Modal title="Update Adjustment" onClose={() => setAsk(null)}>
          <p>Are you sure you want to update Inv No. {refNo.trim()}?</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--primary" onClick={() => void saveEdit()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {ask === "delete" && picked && (
        <Modal title="Delete Adjustment" onClose={() => setAsk(null)}>
          <p>Are you sure you want to delete this adjustment?</p>
          <p className="muted">
            {picked.kind === "plus" ? "+ Plus" : "− Less"} {amount(picked.amountCents)}, Inv No. {picked.refNo} ({picked.partyName}).
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--danger" onClick={() => void remove()}>
              Yes, delete
            </button>
          </div>
        </Modal>
      )}
      {(ask === "exit" || ask === "clear") && (
        <LeaveDialog
          verb={ask === "exit" ? "Exit" : "Clear"}
          text="The adjustment not saved yet will be lost."
          onStay={() => setAsk(null)}
          onLeave={() => {
            setAsk(null);
            if (ask === "exit") onExit();
            else resetForm(kind);
          }}
        />
      )}
    </section>
  );
}
