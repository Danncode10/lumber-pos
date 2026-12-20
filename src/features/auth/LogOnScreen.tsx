import { useRef, useState } from "react";
import { appApi, authApi, type User } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { LogoBadge } from "../../components/Logo";

/**
 * Their Log on window (`pass3`): BIG A, Lumber & Hardware, User Validation, Username, Password, OK, Exit.
 * `setup` (first start, nobody can log on yet): the same window asks for the administrator instead.
 */
export function LogOnScreen({ setup, onDone }: { setup: boolean; onDone: (u: User) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [staffName, setStaffName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const passBox = useRef<HTMLInputElement>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const u = setup ? await authApi.setup({ username, staffName, level: "admin", password, confirm }) : await authApi.logOn(username, password);
      onDone(u);
    } catch (e) {
      setError(e as AppError);
      setPassword("");
      setConfirm("");
      setBusy(false);
      requestAnimationFrame(() => passBox.current?.focus());
    }
  };

  return (
    <main className="logon">
      <div className="logon__hero" aria-hidden="true">
        <strong>Big A Lumber &amp; Hardware</strong>
        <span>Point of Sale · Sales, stock and payments in one place</span>
      </div>
      <form
        className="logon__card"
        aria-labelledby="logon-title"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="logon__brand">
          <LogoBadge size={88} />
          <div>
            <strong className="logon__big">BIG A</strong>
            <span>Lumber &amp; Hardware</span>
          </div>
        </div>
        <h1 id="logon-title" className="logon__title">
          {setup ? "Set up the administrator" : "User Validation"}
        </h1>
        {setup && <p className="muted">First start: make the admin's Username and Password. The admin adds the other staff in Setup → Employee.</p>}
        <label className="field">
          <span className="label">Username</span>
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" disabled={busy} />
        </label>
        {setup && (
          <label className="field">
            <span className="label">Staff Name</span>
            <input className="input" value={staffName} onChange={(e) => setStaffName(e.target.value)} disabled={busy} />
          </label>
        )}
        <label className="field">
          <span className="label">Password</span>
          <input ref={passBox} className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={setup ? "new-password" : "current-password"} disabled={busy} />
        </label>
        {setup && (
          <label className="field">
            <span className="label">Confirm Password</span>
            <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" disabled={busy} />
          </label>
        )}
        {error && <ErrorBanner error={error} />}
        <div className="row">
          <button type="submit" className="btn btn--primary" disabled={busy || !username.trim() || !password}>
            {busy ? "Checking…" : setup ? "Save" : "OK"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => void appApi.exit()}>
            Exit
          </button>
        </div>
      </form>
    </main>
  );
}
