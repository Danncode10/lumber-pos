import { useCallback, useEffect, useState } from "react";
import { lanApi, type LanStatus } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { useUser } from "../auth/AuthGate";

/**
 * Home → Tablets (owner, 2026-12-18): turn tablets on or off right from Home (on by default), see the address to type
 * on a tablet or phone, and open Utility → Connected Devices. Only the admin may switch it; others see whether it is on.
 */
export function TabletSwitch({ onOpenDevices }: { onOpenDevices: (() => void) | null }) {
  const level = useUser()?.level;
  const isAdmin = level === undefined || level === "admin";
  const [status, setStatus] = useState<LanStatus | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setStatus(await lanApi.status());
    } catch (e) {
      setError(e as AppError);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const flip = async () => {
    if (!status || busy) return;
    setBusy(true);
    setError(null);
    try {
      setStatus(await lanApi.set(!status.enabled, status.port));
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const on = status?.enabled ?? false;
  const online = status?.devices.filter((d) => d.online).length ?? 0;

  return (
    <div className="home__tablets" aria-label="Tablets">
      <div className="home__tablets-row">
        <span className="label">Tablets</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Let tablets connect"
          className={`btn${on ? " btn--primary" : ""}`}
          disabled={!status || busy || !isAdmin}
          title={isAdmin ? (on ? "Turn off: tablets can't connect" : "Turn on: tablets on the shop Wi-Fi can connect") : "Only the admin can turn tablets on or off"}
          onClick={() => void flip()}
        >
          {!status ? "…" : busy ? "Wait…" : on ? "On" : "Off"}
        </button>
      </div>
      {error ? (
        <p className="field__error">
          {error.message}{" "}
          <button type="button" className="btn btn--ghost" onClick={() => void load()}>
            Try again
          </button>
        </p>
      ) : on && status?.running && status.address ? (
        <p className="home__tablets-note">
          On a tablet, open <strong className="home__tablets-address">{status.address}</strong>
          {online > 0 && ` · ${online} connected`}
        </p>
      ) : on && status?.problem ? (
        <p className="field__error">{status.problem}</p>
      ) : (
        status && <p className="home__tablets-note muted">{on ? "Starting…" : "Tablets can't connect."}</p>
      )}
      {onOpenDevices && (
        <button type="button" className="btn btn--ghost home__tablets-link" onClick={onOpenDevices}>
          Connected Devices
        </button>
      )}
    </div>
  );
}
