import { useEffect, useState, type FormEvent } from "react";
import { storeApi, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { LogoBadge } from "../../components/Logo";

type Props = { store: StoreSettings | null; onSaved: (s: StoreSettings) => void };

/** Store details printed on every receipt. */
export function SettingsScreen({ store, onSaved }: Props) {
  const [f, setF] = useState<StoreSettings | null>(store);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  useEffect(() => setF(store), [store]);

  if (!f) return <p className="muted" role="status">Loading…</p>;

  const set = (k: keyof StoreSettings) => (e: { target: { value: string } }) => {
    setF({ ...f, [k]: e.target.value });
    setSaved(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await storeApi.set(f));
      setSaved(true);
    } catch (err) {
      setError(err as AppError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page page--narrow" aria-labelledby="settings-title">
      <header className="page__head">
        <h1 id="settings-title">Store settings</h1>
      </header>
      <div className="page__brand">
        <LogoBadge size={88} />
        <p className="muted">These details print at the top and bottom of every sales slip.</p>
      </div>
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="st-name">Store name</label>
          <input id="st-name" className="input" value={f.storeName} onChange={set("storeName")} maxLength={60} required />
        </div>
        <div className="field">
          <label htmlFor="st-address">Address</label>
          <input id="st-address" className="input" value={f.address} onChange={set("address")} maxLength={160} />
        </div>
        <div className="form__grid">
          <div className="field">
            <label htmlFor="st-tin">TIN</label>
            <input id="st-tin" className="input" value={f.tin} onChange={set("tin")} maxLength={30} placeholder="000-000-000-000" />
          </div>
          <div className="field">
            <label htmlFor="st-phone">Phone</label>
            <input id="st-phone" className="input" value={f.phone} onChange={set("phone")} maxLength={40} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="st-footer">Message at the bottom of the slip</label>
          <input id="st-footer" className="input" value={f.receiptFooter} onChange={set("receiptFooter")} maxLength={200} />
        </div>
        {error && <ErrorBanner error={error} />}
        <div className="row">
          <button className="btn btn--primary" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
          {saved && (
            <span className="muted" role="status">
              Saved.
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
