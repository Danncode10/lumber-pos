import { useEffect, useState } from "react";
import type { AppInfo } from "../../lib/api";
import type { UpdateStatus } from "../updater/useUpdater";

type Props = {
  info: AppInfo | null;
  status: UpdateStatus;
  onCheck: () => void;
  onClose: () => void;
};

const STATUS_TEXT: Partial<Record<UpdateStatus["kind"], string>> = {
  checking: "Checking for updates…",
  "up-to-date": "You're on the latest version.",
  available: "An update is available.",
};

/** Version, manual update check, and where the log files are (for support requests). */
export function AboutDialog({ info, status, onCheck, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copyLogPath = async () => {
    if (!info) return;
    await navigator.clipboard.writeText(info.logDir);
    setCopied(true);
  };

  const statusText = status.kind === "error" ? status.message : STATUS_TEXT[status.kind];

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="about-title" className="dialog__title">
          {info?.name ?? "About"}
        </h2>
        <p className="dialog__text">Version {info?.version ?? "…"}</p>
        <p className="dialog__text">
          Software Developer: <strong>Lester Dann Lopez</strong>
        </p>
        <p className="dialog__text" aria-label="Feature requests">
          You can suggest new features from <strong>December 18, 2026</strong> up to <strong>June 18, 2027</strong>. After that,
          you can still keep and use the software, but adding new features is no longer available.
        </p>
        {statusText && (
          <p className="dialog__text" role="status">
            {statusText}
          </p>
        )}

        <div className="dialog__field">
          <span className="label">Log files (send these when reporting a problem)</span>
          <code className="path">{info?.logDir ?? "…"}</code>
        </div>

        <div className="dialog__actions">
          <button className="btn btn--link" onClick={() => void copyLogPath()}>
            {copied ? "Copied" : "Copy log folder"}
          </button>
          <div className="dialog__buttons">
            <button className="btn" onClick={onCheck} disabled={status.kind === "checking"}>
              Check for updates
            </button>
            <button className="btn btn--primary" onClick={onClose} autoFocus>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
