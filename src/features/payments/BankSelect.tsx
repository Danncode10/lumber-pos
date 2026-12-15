import { useEffect, useRef, useState, type FormEvent } from "react";
import { setupListsApi, type Party } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";

/** Not a bank's name: the last choice, which opens the small window. */
const ADD = "\u0000add";

type Props = {
  id: string;
  party: Party;
  value: string;
  /** Cash: the box is off and says it is for checks. */
  disabled: boolean;
  /** Shown in the box while it is off. */
  offText?: string;
  /** A customer's bank: every staff. The store's own: encoders and the admin (Rust checks again). */
  mayAdd: boolean;
  onPick: (name: string) => void;
};

/**
 * The Bank of a check: customers' banks when they pay us, the store's own when we pay a supplier (Setup → Bank Name).
 * "+ Add new bank…" adds one here, so nobody has to leave the payment for Setup.
 */
export function BankSelect({ id, party, value, disabled, offText = "", mayAdd, onPick }: Props) {
  const own = party === "supplier";
  const [banks, setBanks] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const box = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    setupListsApi
      .list(own ? "bank_supplier" : "bank_customer", "", 0, 200)
      .then((p) => setBanks(p.items.map((b) => b.name)))
      .catch(() => setBanks([]));
  }, [own]);

  const open = () => {
    setName("");
    setNumber("");
    setError(null);
    setAdding(true);
  };

  const close = () => {
    setAdding(false);
    box.current?.focus();
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const typed = name.trim().replace(/\s+/g, " ");
    if (!typed) return setError({ kind: "invalid", message: "Type the Bank Name." });
    // Already in the list: that is the one they mean.
    const same = banks.find((b) => b.toLowerCase() === typed.toLowerCase());
    if (same) {
      onPick(same);
      return close();
    }
    setBusy(true);
    setError(null);
    try {
      const saved = own ? await setupListsApi.save("bank_supplier", null, typed, number) : await setupListsApi.addCustomerBank(typed);
      setBanks((all) => [...all, saved.name].sort((a, b) => a.localeCompare(b)));
      onPick(saved.name);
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
        {[...new Set([...(value ? [value] : []), ...banks])].map((b) => (
          <option key={b} value={b}>
            {b}
          </option>
        ))}
        {mayAdd ? (
          <option value={ADD}>+ Add new bank…</option>
        ) : (
          <option value={ADD} disabled>
            Not here? Ask an encoder or the admin to add it
          </option>
        )}
      </select>
      {adding && (
        <Modal title={own ? "Add one of our banks" : "Add a customer's bank"} onClose={close} locked={busy}>
          <form className="form" onSubmit={(e) => void add(e)}>
            <Field id={`${id}-new`} label="Bank Name" hint={own ? "The bank our check is from." : "The bank printed on the customer's check."}>
              <input id={`${id}-new`} className="input" value={name} maxLength={60} autoFocus aria-describedby={noteId(`${id}-new`)} onChange={(e) => setName(e.target.value)} />
            </Field>
            {own && (
              <Field id={`${id}-newno`} label="Next check number" hint="The number on the next check in the checkbook. It goes up by itself after each payment.">
                <input id={`${id}-newno`} className="input" value={number} maxLength={30} aria-describedby={noteId(`${id}-newno`)} onChange={(e) => setNumber(e.target.value)} />
              </Field>
            )}
            {error && <ErrorBanner error={error} />}
            <div className="dialog__actions">
              <button type="button" className="btn" onClick={close} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? "Adding…" : "Add bank"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
