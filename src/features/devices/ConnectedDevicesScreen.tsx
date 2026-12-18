import { useCallback, useEffect, useState } from "react";
import { lanApi, type DeviceUse, type LanStatus } from "../../lib/api";
import { QrCode } from "../../components/QrCode";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";

/** The list refreshes this often while the screen is open. */
const REFRESH_MS = 5_000;

const when = (ms: number) => new Date(ms).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });
const day = (ms: number) => new Date(ms).toLocaleString("en-PH", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const ago = (ms: number) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : `${Math.floor(s / 3600)} h ago`;
};

/**
 * Utility → Connected Devices (8.2, admin; ours, the owner's request): turn tablets on the shop Wi-Fi on or off, the
 * steps and address to open on a tablet or phone, the devices connected now (Disconnect sends one back to its Log on
 * page) and every device that has logged on before.
 */
export function ConnectedDevicesScreen({ onExit }: { onExit: () => void }) {
  const [status, setStatus] = useState<LanStatus | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [port, setPort] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"off" | null>(null);
  const [history, setHistory] = useState<DeviceUse[] | null>(null);
  const [historyError, setHistoryError] = useState<AppError | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await lanApi.status();
      setStatus(s);
      setPort((p) => p || String(s.port));
      setError(null);
    } catch (e) {
      setError(e as AppError);
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await lanApi.history());
      setHistoryError(null);
    } catch (e) {
      setHistoryError(e as AppError);
    }
  }, []);

  // Again whenever a device connects or leaves.
  const connected = status?.devices.map((d) => d.id).sort((a, b) => a - b).join(",");
  useEffect(() => {
    if (connected !== undefined) void loadHistory();
  }, [connected, loadHistory]);

  const portNo = Number(port);
  const badPort = !Number.isInteger(portNo) || portNo < 1024 || portNo > 65535;

  const turn = async (enabled: boolean) => {
    setBusy(true);
    setAsking(null);
    try {
      setStatus(await lanApi.set(enabled, badPort ? (status?.port ?? 8787) : portNo));
      setError(null);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const online = status?.devices.filter((d) => d.online).length ?? 0;

  return (
    <section className="page" aria-labelledby="dev-title">
      <header className="page__head">
        <h1 id="dev-title">Connected Devices</h1>
      </header>
      {error && <ErrorBanner error={error} onRetry={() => void load()} />}
      {status === null && !error && <p className="muted">Loading…</p>}
      {status && (
        <>
          <div className="panel-box">
            <h2 className="panel-box__title">Tablets on the shop Wi-Fi</h2>
            <p className="muted">
              Tablets and phones can ring up sales. Nothing to install, and no internet needed: only the shop Wi-Fi. Sales and stock are saved on this PC at once.
            </p>
            <ol className="devices__steps" aria-label="How to connect">
              <li>Connect the tablet or phone to the same Wi-Fi (or router) as this PC.</li>
              <li>
                Here, press <strong>Let tablets connect</strong>. An address shows below.
              </li>
              <li>On the tablet or phone, open the Camera and point it at the square code below, then tap the link (or type the address in Chrome or Safari).</li>
              <li>Once it opens, use the browser's <strong>Add to Home screen</strong>: next time, just tap the Big A POS icon.</li>
              <li>Log on with a staff's Username and Password (Setup → Employee).</li>
              <li>Keep this PC on and this program open while tablets are used.</li>
            </ol>
            <div className="row">
              <label className="field--inline">
                <span className="label">Port</span>
                <input className="input devices__port" inputMode="numeric" aria-label="Port" value={port} onChange={(e) => setPort(e.target.value)} disabled={busy || status.enabled} aria-invalid={badPort} />
              </label>
              {status.enabled ? (
                <button type="button" className="btn btn--danger" disabled={busy} onClick={() => (online > 0 ? setAsking("off") : void turn(false))}>
                  Turn tablets off
                </button>
              ) : (
                <button type="button" className="btn btn--primary" disabled={busy || badPort} onClick={() => void turn(true)}>
                  {busy ? "Turning on…" : "Let tablets connect"}
                </button>
              )}
            </div>
            {badPort && !status.enabled && (
              <p className="field-error" role="alert">
                Pick a port from 1024 to 65535 (8787 is fine).
              </p>
            )}
            {status.problem && (
              <p className="banner banner--warn" role="alert">
                {status.problem}
              </p>
            )}
            {status.running && (
              <div className="devices__how">
                {status.address ? (
                  <>
                    <p>Scan this with the tablet's camera, or type the address, all of it:</p>
                    <QrCode text={status.address} size={200} label={`Scan to open ${status.address} on a tablet`} />
                    <p className="devices__address" aria-label="Tablet address">
                      {status.address}
                    </p>
                  </>
                ) : (
                  <p className="banner banner--warn">This PC isn't on a network: connect it to the shop Wi-Fi or router first.</p>
                )}
                <p className="muted">
                  The first time, Windows may ask whether to allow the program on the network: choose <strong>Private networks</strong> and Allow. The shop Wi-Fi
                  should have a password: what tablets send crosses the Wi-Fi.
                </p>
              </div>
            )}
          </div>

          <h2 className="home__title">
            Connected now ({online} online{status.devices.length > online ? `, ${status.devices.length - online} away` : ""})
          </h2>
          <div className="table-wrap">
            <table className="table" aria-label="Devices">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Address</th>
                  <th>Staff</th>
                  <th>Connected</th>
                  <th>Last seen</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {status.devices.length === 0 && (
                  <tr>
                    <td colSpan={7} className="muted">
                      {status.running ? "No device yet: open the address above on a tablet and log on." : "Tablets are off."}
                    </td>
                  </tr>
                )}
                {status.devices.map((d) => (
                  <tr key={d.id}>
                    <td>{d.name}</td>
                    <td>{d.address}</td>
                    <td>
                      {d.staffName} ({d.username})
                    </td>
                    <td>{when(d.sinceMs)}</td>
                    <td>{ago(d.lastSeenMs)}</td>
                    <td>
                      <span className={d.online ? "devices__on" : "muted"}>{d.online ? "Online" : "Away"}</span>
                    </td>
                    <td>
                      <button type="button" className="btn btn--ghost" onClick={() => void lanApi.disconnect(d.id).then(setStatus).catch((e: AppError) => setError(e))}>
                        Disconnect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="home__title">Devices that have logged on</h2>
          {historyError && <ErrorBanner error={historyError} onRetry={() => void loadHistory()} />}
          {history === null && !historyError && <p className="muted">Loading…</p>}
          {history && (
            <div className="table-wrap">
              <table className="table" aria-label="Devices that have logged on">
                <thead>
                  <tr>
                    <th>Device</th>
                    <th>Address</th>
                    <th>Staff</th>
                    <th>Log ons</th>
                    <th>First</th>
                    <th>Last</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 && (
                    <tr>
                      <td colSpan={6} className="muted">
                        No tablet or phone has logged on yet.
                      </td>
                    </tr>
                  )}
                  {history.map((d) => (
                    <tr key={`${d.name}|${d.address}|${d.username}`}>
                      <td>{d.name}</td>
                      <td>{d.address}</td>
                      <td>{d.staffName ? `${d.staffName} (${d.username})` : d.username}</td>
                      <td>{d.times}</td>
                      <td>{day(d.firstMs)}</td>
                      <td>{day(d.lastMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={onExit}>
              Exit
            </button>
          </div>
        </>
      )}
      {asking === "off" && (
        <Modal title="Turn tablets off?" onClose={() => setAsking(null)}>
          <p>
            {online} {online === 1 ? "tablet is" : "tablets are"} online. They go back to their Log on page and can't sell until tablets are turned on again.
          </p>
          <div className="dialog__actions">
            <button className="btn" autoFocus onClick={() => setAsking(null)}>
              Keep them on
            </button>
            <button className="btn btn--danger" onClick={() => void turn(false)}>
              Turn off
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
