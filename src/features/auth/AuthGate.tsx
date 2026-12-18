import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { authApi, LOGGED_OFF, type AuthStatus, type User } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { LogOnScreen } from "./LogOnScreen";

export type Session = { user: User; setUser: (u: User) => void; logOff: () => void };

/** Exported for tests; screens read it with `useUser`. */
export const UserContext = createContext<User | null>(null);

/** The logged-on staff (null outside the gate, e.g. in a screen's own test). */
export function useUser(): User | null {
  return useContext(UserContext);
}

/**
 * Profit and the sales totals are for the admin only (owner, 2026-12-18). True outside the gate (a screen's own
 * test), like every level check on screen; the backend checks the commands again.
 */
export function useIsAdmin(): boolean {
  const level = useContext(UserContext)?.level;
  return level === undefined || level === "admin";
}

/**
 * Log on first (8.1): nothing of the store shows until someone logs on. A "logged off" answer from Rust (the
 * program restarted underneath, or Log off) brings the Log on window back.
 */
export function AuthGate({ children }: { children: (s: Session) => ReactNode }) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setStatus(await authApi.status());
    } catch (e) {
      setError(e as AppError);
    }
  }, []);

  useEffect(() => void load(), [load]);
  useEffect(() => {
    const out = () => setStatus((s) => (s ? { ...s, user: null } : s));
    window.addEventListener(LOGGED_OFF, out);
    return () => window.removeEventListener(LOGGED_OFF, out);
  }, []);

  if (error) {
    return (
      <main className="logon">
        <ErrorBanner error={error} onRetry={() => void load()} />
      </main>
    );
  }
  if (!status) {
    return (
      <main className="logon">
        <p className="muted">Loading…</p>
      </main>
    );
  }
  if (!status.user) {
    return <LogOnScreen setup={status.needsSetup} onDone={(user) => setStatus({ needsSetup: false, user })} />;
  }
  const user = status.user;
  return (
    <UserContext.Provider value={user}>
      {children({
        user,
        setUser: (u) => setStatus({ needsSetup: false, user: u }),
        logOff: () => {
          void authApi.logOff().finally(() => setStatus({ needsSetup: false, user: null }));
        },
      })}
    </UserContext.Provider>
  );
}
