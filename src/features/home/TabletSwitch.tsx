import { useCallback, useEffect, useState } from "react";
import { lanApi, type LanStatus } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { QrCode } from "../../components/QrCode";
import { useUser } from "../auth/AuthGate";

/**
 * Home → Tablets (owner, 2026-12-18): a toggle to let tablets connect (on at every start), a QR code to scan with the
 * tablet's camera (nobody has to type or remember numbers), the address under it, and a link to Connected Devices.
 * Only the admin may switch it; others see whether it is on.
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
  const address = on && status?.running ? status.address : null;

  return (
    <div className="home__tablets" aria-label="Tablets">
      <label className="toggle" title={isAdmin ? undefined : "Only the admin can turn tablets on or off"}>
        <span className="toggle__text">Tablets</span>
        <input
          type="checkbox"
          role="switch"
          className="toggle__input"
          aria-label="Let tablets connect"
          checked={on}
          disabled={!status || busy || !isAdmin}
          onChange={() => void flip()}
        />
        <span className="toggle__track" aria-hidden="true">
          <span className="toggle__thumb" />
        </span>
      </label>
      {error ? (
        <p className="field__error">
          {error.message}{" "}
          <button type="button" className="btn btn--ghost" onClick={() => void load()}>
            Try again
          </button>
        </p>
      ) : address ? (
        <>
          <QrCode text={address} size={112} label={`Scan to open ${address} on a tablet`} />
          <p className="home__tablets-note">
            Scan with the tablet's camera
            <br />
            <span className="home__tablets-address">{address}</span>
            {online > 0 && ` · ${online} connected`}
          </p>
        </>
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
