import { useEffect, useState } from "react";
import { adjustmentsApi, partiesApi, type AdjKind, type Party, type PartyRow } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { toCents, today } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { amount } from "../billing/format";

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
 * `adjpys1/2`): Company / Customer's Name (with its code), Date, Inv No., Description and the amount; Start → Save.
 * Plus adds to what they owe, Less takes off.
 */
export function AdjustmentScreen({ party, kind, onExit, onDirty }: { party: Party; kind: AdjKind; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const words = adjustWords(party, kind);
  const [started, setStarted] = useState(false);
  const [name, setName] = useState("");
  const [matches, setMatches] = useState<PartyRow[]>([]);
  const [chosen, setChosen] = useState<PartyRow | null>(null);
  const [date, setDate] = useState(today());
  const [refNo, setRefNo] = useState("");
  const [description, setDescription] = useState("");
  const [money, setMoney] = useState("");
  const [ask, setAsk] = useState<"save" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const dirty = started && Boolean(chosen || refNo || description || money);
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  useEffect(() => {
    if (!started || !name.trim() || chosen?.name === name) {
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
  }, [name, party, started, chosen]);

  const clear = () => {
    setName("");
    setChosen(null);
    setMatches([]);
    setDate(today());
    setRefNo("");
    setDescription("");
    setMoney("");
    setError(null);
  };

  const start = () => {
    clear();
    setDone(null);
    setStarted(true);
  };

  const cancel = () => {
    clear();
    setStarted(false);
  };

  const trySave = () => {
    const invalid = (message: string) => setError({ kind: "invalid", message });
    if (!chosen) return invalid(`Pick the ${words.who.toLowerCase()} from the list.`);
    if (!refNo.trim()) return invalid("Type the Inv No.");
    const cents = toCents(money);
    if (cents === null || cents <= 0) return invalid(`Type the ${words.amountLabel}.`);
    setError(null);
    setAsk("save");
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
      setStarted(false);
      setDone(`Successfully Save: ${kind === "plus" ? "+" : "less"} ${amount(a.amountCents)} for ${a.partyName} (Inv No. ${a.refNo}).`);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const off = !started || busy;

  return (
    <section className="entry adjust" aria-labelledby="adjust-title">
      <h1 id="adjust-title" className="entry__title">
        {words.title}
      </h1>
      <div className="adjust__boxes">
        <label htmlFor="adj-name">Company / {words.who}'s Name</label>
        <div className="adjust__pick">
          <input
            id="adj-name"
            className="input"
            disabled={off}
            autoComplete="off"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setChosen(null);
            }}
          />
          {matches.length > 0 && (
            <ul className="adjust__matches" role="listbox" aria-label={`${words.who}s found`}>
              {matches.map((m) => (
                <li key={m.id} role="option" aria-selected={false}>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => {
                      setChosen(m);
                      setName(m.name);
                      setMatches([]);
                    }}
                  >
                    {m.name} <span className="muted">{m.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <span className="muted">Code</span>
        <output aria-label="Code">{chosen?.code ?? ""}</output>
        <label htmlFor="adj-date">Date</label>
        <input id="adj-date" className="input" type="date" max={today()} disabled={off} value={date} onChange={(e) => setDate(e.target.value || today())} />
        <label htmlFor="adj-ref">Inv No.</label>
        <input id="adj-ref" className="input" maxLength={20} disabled={off} value={refNo} onChange={(e) => setRefNo(e.target.value)} />
        <label htmlFor="adj-desc">Description</label>
        <input id="adj-desc" className="input" maxLength={120} disabled={off} value={description} onChange={(e) => setDescription(e.target.value)} />
        <label htmlFor="adj-amount">{words.amountLabel}</label>
        <input id="adj-amount" className="input num entry__money" inputMode="decimal" disabled={off} value={money} onChange={(e) => setMoney(e.target.value)} />
      </div>
      {error && <ErrorBanner error={error} />}
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}
      <div className="entry__buttons">
        <button type="button" className="btn" disabled={started || busy} onClick={start} autoFocus>
          Start
        </button>
        <button type="button" className="btn" disabled={!started || busy} onClick={cancel}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" disabled={!started || busy} onClick={trySave}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn" onClick={() => (dirty ? setAsk("exit") : onExit())}>
          Exit
        </button>
      </div>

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
      {ask === "exit" && (
        <Modal title="Exit without saving?" onClose={() => setAsk(null)}>
          <p>The adjustment not saved yet will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsk(null)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={onExit}>
              Exit without saving
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
