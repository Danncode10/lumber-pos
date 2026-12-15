import { useState, type FormEvent } from "react";
import { partiesApi, type Party, type PartyRow } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";

/**
 * Add a supplier or customer without leaving the entry being typed (the same save as Setup → Supplier / Customer).
 * The Code is given by itself; Code and Credit Limit are changed in Setup.
 */
export function AddPartyDialog({ party, name: typed, onAdded, onClose }: { party: Party; name: string; onAdded: (p: PartyRow) => void; onClose: () => void }) {
  const [name, setName] = useState(typed.trim());
  const [address, setAddress] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError({ kind: "invalid", message: "Type the Company." });
    setBusy(true);
    setError(null);
    try {
      onAdded(await partiesApi.save(party, { id: null, code: "", name, address, contact, creditLimitCents: 0 }));
    } catch (err) {
      setError(err as AppError);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Add a ${party}`} onClose={onClose} locked={busy}>
      <form className="form" onSubmit={(e) => void add(e)}>
        <Field id="np-name" label="Company" hint="The Code is given by itself.">
          <input id="np-name" className="input" value={name} maxLength={80} autoFocus aria-describedby={noteId("np-name")} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field id="np-address" label="Address">
          <input id="np-address" className="input" value={address} maxLength={120} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field id="np-contact" label="Contact no.">
          <input id="np-contact" className="input" value={contact} maxLength={60} onChange={(e) => setContact(e.target.value)} />
        </Field>
        {error && <ErrorBanner error={error} />}
        <div className="dialog__actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? "Adding…" : `Add ${party}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
