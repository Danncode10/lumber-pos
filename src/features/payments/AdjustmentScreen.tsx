import { useEffect, useRef, useState } from "react";
import { adjustmentsApi, partiesApi, type AdjKind, type Party, type PartyRow } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents, today } from "../../lib/format";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { LeaveDialog, WorkSay, type Tip } from "../../components/Work";
import { amount } from "../billing/format";
import { AddPartyDialog } from "../parties/AddPartyDialog";

type Box = "adj-name" | "adj-ref" | "adj-amount";

/** Their captions: Adjust Payment + / Less for Customers / Supplier, and the amount box of each. */
export function adjustWords(party: Party, kind: AdjKind) {
  const who = party === "customer" ? "Customer" : "Supplier";
  return {
    who,
    title: kind === "plus" ? `Adjust Payment + for ${who}s` : `Adjust Payment Less for ${who}s`,
    amountLabel: kind === "plus" ? "Interest Amount" : "Adjust Payment less Amount",
  };
}

/**
 * Transaction → Payment Adjustment ▸ Customer / Supplier ▸ Adjustment + / Adjustment - (the old `adjpyc1/2`,
 * `adjpys1/2`): Company / Customer's Name (with its code), Date, Inv No., Description and the amount → Save. The boxes are open right
 * away (no Start first); a name not in the list is added with + Add.
 * Plus adds to what they owe, Less takes off.
 */
export function AdjustmentScreen({ party, kind, onExit, onDirty }: { party: Party; kind: AdjKind; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const words = adjustWords(party, kind);
  const [name, setName] = useState("");
  const [matches, setMatches] = useState<PartyRow[]>([]);
  const [chosen, setChosen] = useState<PartyRow | null>(null);
  const [date, setDate] = useState(today());
  const [refNo, setRefNo] = useState("");
  const [description, setDescription] = useState("");
  const [money, setMoney] = useState("");
  const [ask, setAsk] = useState<"save" | "cancel" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [tip, setTip] = useState<Tip<Box> | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const nameBox = useRef<HTMLInputElement>(null);

  const dirty = Boolean(name || refNo || description || money);
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  useEffect(() => {
    if (!name.trim() || chosen?.name === name) {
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
  }, [name, party, chosen]);

  const quiet = () => {
    setError(null);
    setTip(null);
    setDone(null);
  };

  const clear = () => {
    setName("");
    setChosen(null);
    setMatches([]);
    setDate(today());
    setRefNo("");
    setDescription("");
    setMoney("");
    quiet();
    nameBox.current?.focus();
  };

  const choose = (p: PartyRow) => {
    setChosen(p);
    setName(p.name);
    setMatches([]);
    quiet();
  };

  const trySave = () => {
    const cents = toCents(money);
    const missing: [Box, string] | null = !chosen
      ? ["adj-name", `Pick the ${words.who.toLowerCase()} from the list.`]
      : !refNo.trim()
        ? ["adj-ref", "Type the Inv No."]
        : cents === null || cents <= 0
          ? ["adj-amount", `Type the ${words.amountLabel}.`]
          : null;
    quiet();
    if (!missing) return setAsk("save");
    setTip({ at: missing[0], message: missing[1] });
    document.getElementById(missing[0])?.focus();
  };

  const save = async () => {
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
        amountCents: toCents(money) ?? 0,
      });
      clear();
      setDone(`Successfully Save: ${kind === "plus" ? "+" : "less"} ${amount(a.amountCents)} for ${a.partyName} (Inv No. ${a.refNo}).`);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const wrong = (at: Box) => (tip?.at === at ? tip.message : null);
  const edit = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    quiet();
  };

  const cents = toCents(money);
  const nextBal = chosen && cents !== null && cents > 0 ? chosen.balanceCents + (kind === "plus" ? cents : -cents) : null;

  return (
    <section className="page" aria-labelledby="adjust-title">
      <header className="page__head">
        <h1 id="adjust-title">{words.title}</h1>
      </header>
      <div className="work adjust">
        <div className="work__pane">
          <p className="muted pay__note">
            {kind === "plus"
              ? `Add an extra amount the ${party === "customer" ? "customer owes the shop" : "shop owes the supplier"} (like late interest or a fee) — no invoice needed.`
              : `Take an amount off what the ${party === "customer" ? "customer owes the shop" : "shop owes the supplier"} (like a rebate or goodwill discount) — no invoice needed.`}
          </p>
          <Field
            id="adj-name"
            label={`Company / ${words.who}'s Name`}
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
                onChange={edit((v) => {
                  setName(v);
                  setChosen(null);
                })}
              />
              {!chosen && (
                <button type="button" className="btn" onClick={() => setAdding(true)}>
                  + Add {party}
                </button>
              )}
              {matches.length > 0 && (
                <ul className="adjust__matches" role="listbox" aria-label={`${words.who}s found`}>
                  {matches.map((m) => (
                    <li key={m.id} role="option" aria-selected={false}>
                      <button type="button" className="btn btn--ghost" onClick={() => choose(m)}>
                        {m.name} <span className="muted">{m.code}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Field>
          <div className="work__two">
            <Field id="adj-date" label="Date">
              <input id="adj-date" className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value || today())} />
            </Field>
            <Field id="adj-ref" label="Inv No." hint="Any ref no. for this adjustment (e.g. INT-1)" error={wrong("adj-ref")}>
              <input id="adj-ref" className="input" maxLength={20} placeholder={kind === "plus" ? "INT-1" : "LESS-1"} aria-describedby={noteId("adj-ref")} aria-invalid={wrong("adj-ref") !== null} value={refNo} onChange={edit(setRefNo)} />
            </Field>
          </div>
          <Field id="adj-desc" label="Reason (Description)">
            <input
              id="adj-desc"
              className="input"
              maxLength={120}
              placeholder={kind === "plus" ? "Why they owe more (e.g. late interest, delivery fee)" : "Why they owe less (e.g. rebate, discount, correction)"}
              value={description}
              onChange={edit(setDescription)}
            />
          </Field>
          <Field id="adj-amount" label={words.amountLabel} hint={kind === "plus" ? `Adds to what the ${party === "customer" ? "customer owes us" : "store owes the supplier"}.` : `Takes off what the ${party === "customer" ? "customer owes us" : "store owes the supplier"}.`} error={wrong("adj-amount")}>
            <input id="adj-amount" className="input num" inputMode="decimal" aria-describedby={noteId("adj-amount")} aria-invalid={wrong("adj-amount") !== null} value={money} onChange={edit(setMoney)} />
          </Field>
        </div>
        <div className="work__foot">
          <WorkSay error={error} tip={tip} done={done} />
          <div className="work__bar">
            <button type="button" className="btn btn--primary" disabled={busy} onClick={trySave}>
              {busy ? "Saving…" : "Save"}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => (dirty ? setAsk("cancel") : clear())}>
              Cancel
            </button>
            <button type="button" className="btn btn--ghost work__close" disabled={busy} onClick={() => (dirty ? setAsk("exit") : onExit())}>
              Exit
            </button>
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
            choose(p);
          }}
        />
      )}
      {ask === "save" && chosen && (
        <Modal title={words.title} onClose={() => setAsk(null)}>
          <p>Are you sure all detail are correct and final?</p>
          <p className="muted">
            {chosen.name} · Inv No. {refNo.trim()} · {kind === "plus" ? "owes" : "owes less"} {amount(toCents(money) ?? 0)}
            {kind === "plus" ? " more" : ""}
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              No
            </button>
            <button className="btn btn--primary" onClick={() => void save()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {(ask === "exit" || ask === "cancel") && (
        <LeaveDialog
          verb={ask === "exit" ? "Exit" : "Clear"}
          text="The adjustment not saved yet will be lost."
          onStay={() => setAsk(null)}
          onLeave={() => {
            setAsk(null);
            if (ask === "exit") onExit();
            else clear();
          }}
        />
      )}
    </section>
  );
}
