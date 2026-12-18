import { useCallback, useState, type ReactNode } from "react";
import { filesApi } from "../lib/api";
import type { AppError } from "../lib/errors";
import { Modal } from "./Modal";

/** What a screen saves: the window's title, the work that writes the file and answers its full path. */
export type SaveJob = { title: string; save: () => Promise<string>; note?: ReactNode };

type State = { job: SaveJob; status: "saving" } | { job: SaveJob; status: "done"; path: string } | { job: SaveJob; status: "failed"; error: AppError };

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/**
 * Every "Download CSV" and "Export all data" in the program (the user, 2026-12-18): a window opens at once with
 * "Saving…" and a moving bar (a big list can take a while), then "Saved in Downloads" with the file's name and
 * **Open** (the CSV in Excel), **Show in folder** and **Close**; an error says what went wrong, with **Try again**.
 */
export function useSaveFile() {
  const [state, setState] = useState<State | null>(null);

  const run = useCallback(async (job: SaveJob) => {
    setState({ job, status: "saving" });
    try {
      const path = await job.save();
      setState({ job, status: "done", path });
    } catch (e) {
      setState({ job, status: "failed", error: e as AppError });
    }
  }, []);

  const dialog = state ? <SaveFileDialog state={state} onRetry={() => void run(state.job)} onClose={() => setState(null)} /> : null;
  return { save: (job: SaveJob) => void run(job), saving: state?.status === "saving", dialog };
}

function SaveFileDialog({ state, onRetry, onClose }: { state: State; onRetry: () => void; onClose: () => void }) {
  const [opening, setOpening] = useState<AppError | null>(null);
  const saving = state.status === "saving";
  const act = (what: "open" | "show", path: string) => {
    setOpening(null);
    (what === "open" ? filesApi.open(path) : filesApi.show(path)).catch((e: AppError) => setOpening(e));
  };
  const isCsv = state.status === "done" && state.path.toLowerCase().endsWith(".csv");

  return (
    <Modal title={state.job.title} onClose={onClose} locked={saving}>
      {state.status === "saving" && (
        <div className="progress" role="status" aria-live="polite">
          <span>Saving… a big list can take a moment. Keep the program open.</span>
          <div className="progress__track">
            <div className="progress__fill is-indeterminate" />
          </div>
        </div>
      )}
      {state.status === "done" && (
        <div className="savefile" role="status">
          <p className="savefile__ok">✓ Saved in Downloads</p>
          <p className="savefile__name" title={state.path}>
            {fileName(state.path)}
          </p>
          {state.job.note && <p className="dialog__text">{state.job.note}</p>}
          {opening && (
            <p className="field__error" role="alert">
              {opening.message}
            </p>
          )}
        </div>
      )}
      {state.status === "failed" && (
        <p className="field__error" role="alert">
          {state.error.message}
        </p>
      )}
      <div className="dialog__actions">
        <span />
        <div className="dialog__buttons">
          {state.status === "done" && (
            <>
              <button type="button" className="btn" onClick={() => act("show", state.path)}>
                Show in folder
              </button>
              {isCsv && (
                <button type="button" className="btn btn--primary" onClick={() => act("open", state.path)}>
                  Open
                </button>
              )}
            </>
          )}
          {state.status === "failed" && (
            <button type="button" className="btn btn--primary" onClick={onRetry}>
              Try again
            </button>
          )}
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            {saving ? "Saving…" : "Close"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
