import { useEffect, useState } from "react";

/** Only what the dialog needs from the updater's `Update`, so it is easy to test. */
export type UpdateInfo = { version: string; currentVersion: string; body?: string | undefined };

type Props = {
  appName: string;
  update: UpdateInfo;
  /** null = not installing; a number or "unknown" = downloading. */
  progress: number | "unknown" | null;
  onInstall: () => void;
  onLater: () => void;
};

/** "<App> 1.4.0 is available." with Later / Update and restart. */
export function UpdateDialog({ appName, update, progress, onInstall, onLater }: Props) {
  const [showNotes, setShowNotes] = useState(false);
  const installing = progress !== null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !installing) onLater();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [installing, onLater]);

  return (
    <div className="backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="update-title" aria-describedby="update-desc">
        <h2 id="update-title" className="dialog__title">
          {appName} {update.version} is available.
        </h2>
        <p id="update-desc" className="dialog__text">
          A new version is available. Would you like to relaunch with the updated version? You have{" "}
          {update.currentVersion}. Your data is kept.
        </p>

        {showNotes && update.body && <pre className="dialog__notes">{update.body}</pre>}

        {installing ? (
          <div className="progress" role="status" aria-live="polite">
            <div className="progress__track">
              <div
                className={`progress__fill${progress === "unknown" ? " is-indeterminate" : ""}`}
                style={progress === "unknown" ? undefined : { width: `${progress}%` }}
              />
            </div>
            <span>
              {progress === "unknown" || progress < 100 ? "Downloading update…" : "Installing and restarting…"}
            </span>
          </div>
        ) : (
          <div className="dialog__actions">
            {update.body ? (
              <button className="btn btn--link" onClick={() => setShowNotes((s) => !s)} aria-expanded={showNotes}>
                {showNotes ? "Hide notes" : "What's new"}
              </button>
            ) : (
              <span />
            )}
            <div className="dialog__buttons">
              <button className="btn" onClick={onLater}>
                Later
              </button>
              <button className="btn btn--primary" onClick={onInstall} autoFocus>
                Update and restart
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
