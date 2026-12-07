import { useState } from "react";
import { appApi } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { Modal } from "../../components/Modal";
import { ErrorBanner } from "../../components/ErrorBanner";

/**
 * Utility → Exit (F12): asks first, then closes the program. Every saved change is already in the database;
 * `unsaved` (Customer Sales Entry with items not saved) adds a warning.
 */
export function ExitDialog({ unsaved, onClose }: { unsaved: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const exit = async () => {
    setBusy(true);
    try {
      await appApi.exit();
    } catch (e) {
      setError(e as AppError);
      setBusy(false);
    }
  };
  return (
    <Modal title="Exit" onClose={onClose} locked={busy}>
      <p>{unsaved ? "Customer Sales Entry has items that are not saved: they will be lost. Exit the program anyway?" : "Exit the program?"}</p>
      {error && <ErrorBanner error={error} onRetry={() => void exit()} />}
      <div className="row">
        <button type="button" className={`btn ${unsaved ? "btn--danger" : "btn--primary"}`} autoFocus={!unsaved} disabled={busy} onClick={() => void exit()}>
          {busy ? "Closing…" : "Exit"}
        </button>
        <button type="button" className="btn" autoFocus={unsaved} disabled={busy} onClick={onClose}>
          Stay
        </button>
      </div>
    </Modal>
  );
}
