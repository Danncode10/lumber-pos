import { useEffect, useRef, useState, type FormEvent } from "react";
import { devApi, exportApi, storeApi, type ExportSummary, type StoreSettings } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { LogoBadge } from "../../components/Logo";
import { LegacyImport } from "./LegacyImport";
import { StockCheck } from "./StockCheck";
import { THEME_CHOICES, applyTheme, savedTheme, type ThemeChoice } from "../../lib/theme";

/** `focusImport`: scroll to "Import from old system" (Utility → Import from Old System). */
/** `admin` (8.1): store details, import, Stock on Hand check, export and developer tools are the admin's; other staff see Appearance. */
type Props = { store: StoreSettings | null; onSaved: (s: StoreSettings) => void; focusImport?: boolean; admin?: boolean };

/** Store details printed on every receipt. */
export function SettingsScreen({ store, onSaved, focusImport = false, admin = true }: Props) {
  const [f, setF] = useState<StoreSettings | null>(store);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  useEffect(() => setF(store), [store]);

  const importRef = useRef<HTMLDivElement>(null);
  const ready = f !== null;
  useEffect(() => {
    if (focusImport && ready) importRef.current?.scrollIntoView?.({ block: "start" });
  }, [focusImport, ready]);

  if (!admin) {
    return (
      <section className="page page--narrow" aria-labelledby="settings-title">
        <header className="page__head">
          <h1 id="settings-title">Settings</h1>
        </header>
        <p className="muted">Store details, Import from old system, the Stock on Hand check and Export all data are for the admin.</p>
        <Appearance />
      </section>
    );
  }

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
      <form className="form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="st-name">Store name</label>
          <input id="st-name" className="input" value={f.storeName} onChange={set("storeName")} maxLength={60} />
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
        <div className="field">
          <label htmlFor="st-dev-email">Developer's email (for Send data to developer)</label>
          <input
            id="st-dev-email"
            className="input"
            type="email"
            value={f.developerEmail}
            onChange={set("developerEmail")}
            maxLength={120}
            placeholder="name@example.com"
          />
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
      <Appearance />
      <div ref={importRef}>
        <LegacyImport />
      </div>
      <StockCheck />
      <ExportAllData />
      {import.meta.env.DEV && <DevTools />}
    </section>
  );
}

/** For support: everything in one .zip in Downloads, to send to the developer when something looks wrong. */
function ExportAllData() {
  const [busy, setBusy] = useState<"export" | "send" | null>(null);
  const [done, setDone] = useState<(ExportSummary & { email?: string }) | null>(null);
  const [error, setError] = useState<{ error: AppError; retry: () => void } | null>(null);
  const run = async (what: "export" | "send") => {
    setBusy(what);
    setError(null);
    setDone(null);
    try {
      setDone(what === "send" ? await exportApi.sendToDeveloper() : await exportApi.allData());
    } catch (e) {
      setError({ error: e as AppError, retry: () => void run(what) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="panel-box">
      <h2 className="panel-box__title">Export all data</h2>
      <p className="form__hint">
        Saves everything (products, sales, stock, prices, customers…) in one .zip file in your Downloads folder. Send that file to the
        software developer when something looks wrong. Nothing is sent by itself; the file has the store's data, so give it only to the developer.
        <strong> Send data to developer</strong> saves it, opens the folder with the file and an email to the developer: drag the file
        into the email and press Send.
      </p>
      <div className="row row--wrap">
        <button type="button" className="btn btn--primary" onClick={() => void run("send")} disabled={busy !== null}>
          {busy === "send" ? "Saving…" : "Send data to developer"}
        </button>
        <button type="button" className="btn" onClick={() => void run("export")} disabled={busy !== null}>
          {busy === "export" ? "Saving…" : "Export all data"}
        </button>
      </div>
      {error && <ErrorBanner error={error.error} onRetry={error.retry} />}
      {done && (
        <p className="banner banner--ok" role="status">
          Saved {done.tables} tables ({done.rows.toLocaleString("en-PH")} rows) to {done.path}
          {done.email ? `. The email to ${done.email} is open: attach that file and press Send.` : ""}
        </p>
      )}
    </div>
  );
}

/** Light / dark / same as the computer. Changes at once and is kept on this computer. */
function Appearance() {
  const [theme, setTheme] = useState<ThemeChoice>(savedTheme);
  return (
    <div className="panel-box">
      <h2 className="panel-box__title" id="appearance-title">
        Appearance
      </h2>
      <div className="segmented" role="radiogroup" aria-labelledby="appearance-title">
        {THEME_CHOICES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={theme === t.id}
            className={`segmented__item${theme === t.id ? " is-on" : ""}`}
            onClick={() => {
              setTheme(t.id);
              applyTheme(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="form__hint">Saved on this computer only. “Same as computer” follows the light or dark setting of Windows or macOS.</p>
    </div>
  );
}

/** Only in the development app (`pnpm dev`): never shown to clients. */
function DevTools() {
  const [busy, setBusy] = useState<"load" | "clear" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  const run = async (what: "load" | "clear") => {
    setBusy(what);
    setDone(null);
    setError(null);
    try {
      if (what === "load") {
        const [products, sales] = await devApi.loadSampleData();
        setDone(`Added ${products} products and ${sales.toLocaleString("en-PH")} sales. Open Reports or Products to see them.`);
      } else {
        await devApi.clearData();
        setConfirming(false);
        setDone("Cleared. This is an empty store again (store details kept).");
      }
    } catch (err) {
      setError(err as AppError);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="panel-box">
      <h2 className="panel-box__title">Developer tools (dev app only)</h2>
      <p className="form__hint">
        <strong>Load sample data</strong> fills this development store with sample products and about 13 months of sales (only while it has no sales).{" "}
        <strong>Clear all data</strong> takes it back to an empty store: products, sales and stock history are deleted, categories go back to the default list, and the store details above are kept.
      </p>
      {error && <ErrorBanner error={error} />}
      {confirming ? (
        <div className="banner banner--error" role="alert">
          <span>Delete every product, sale and stock record in this dev store?</span>
          <span className="row">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy !== null} autoFocus>
              Cancel
            </button>
            <button type="button" className="btn btn--danger" onClick={() => void run("clear")} disabled={busy !== null}>
              {busy === "clear" ? "Clearing…" : "Yes, clear everything"}
            </button>
          </span>
        </div>
      ) : (
        <div className="row row--wrap">
          <button type="button" className="btn" onClick={() => void run("load")} disabled={busy !== null}>
            {busy === "load" ? "Loading sample data… (up to a minute)" : "Load sample data"}
          </button>
          <button type="button" className="btn" onClick={() => setConfirming(true)} disabled={busy !== null}>
            Clear all data
          </button>
        </div>
      )}
      {done && (
        <p className="muted" role="status">
          {done}
        </p>
      )}
    </div>
  );
}
