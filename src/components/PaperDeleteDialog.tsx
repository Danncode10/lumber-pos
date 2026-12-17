import { useState } from "react";
import { papersApi, type Paper, type PaperKind } from "../lib/api";
import type { AppError } from "../lib/errors";
import { peso } from "../lib/format";
import { ErrorBanner } from "./ErrorBanner";
import { Modal } from "./Modal";

/** Delete the selected papers, after a red warning. All or none; No has the cursor, so Enter never deletes. */
export function PaperDeleteDialog({ kind, words, papers, onClose, onDeleted }: { kind: PaperKind; words: { one: string; many: string }; papers: Paper[]; onClose: () => void; onDeleted: (said: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const count = `${papers.length.toLocaleString("en-PH")} ${papers.length === 1 ? words.one : words.many}`;
  const stock = kind === "sale" ? "Every item goes back to stock." : "Their items come back out of stock.";
  const total = peso(papers.reduce((sum, d) => sum + d.totalCents, 0));

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await papersApi.deleteMany(
        kind,
        papers.map((d) => d.invRef),
      );
      onDeleted(`${count} deleted. ${stock}`);
    } catch (e) {
      setError(e as AppError);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Delete ${count}?`} onClose={onClose} locked={busy}>
      <div className="dialog__danger" role="alert">
        <strong>Warning: this can&apos;t be undone.</strong>
        <p>
          {count} ({total} in all) will be deleted for good. {stock}
        </p>
      </div>
      <p className="paper__refs">
        INV REF NO{" "}
        {papers
          .slice(0, 12)
          .map((d) => d.invRef)
          .join(", ")}
        {papers.length > 12 && ` and ${(papers.length - 12).toLocaleString("en-PH")} more`}
      </p>
      {error && <ErrorBanner error={error} />}
      <div className="dialog__actions">
        <button type="button" className="btn" autoFocus disabled={busy} onClick={onClose}>
          No
        </button>
        <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void remove()}>
          {busy ? "Deleting…" : `Yes, delete ${count}`}
        </button>
      </div>
    </Modal>
  );
}
