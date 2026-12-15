import type { AppError } from "../lib/errors";
import { ErrorBanner } from "./ErrorBanner";
import { Modal } from "./Modal";

/**
 * Shared pieces of a modern screen (`/modernize-ui`; its card is the `work…` classes in app.css).
 *
 * A tip says what to do first; `at` is the box it belongs to (shown under that box by `Field`), null = above the buttons.
 */
export type Tip<Box extends string = string> = { message: string; at: Box | null };

/** The line above the button bar: what went wrong, what to do first, or what was just saved. Nothing to say = nothing. */
export function WorkSay({ error, tip, done, onRetry }: { error: AppError | null; tip?: Tip | null; done: string | null; onRetry?: (() => void) | undefined }) {
  const message = tip && !tip.at ? tip.message : null;
  if (!error && !message && !done) return null;
  return (
    <div className="work__say">
      {error && <ErrorBanner error={error} onRetry={onRetry} />}
      {message && (
        <p className="banner banner--warn" role="alert">
          {message}
        </p>
      )}
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}
    </div>
  );
}

/** Asked before anything that would lose what was typed. `verb`: "Leave" (another row, New) or the screen's own "Exit". */
export function LeaveDialog({ verb = "Leave", text = "What you typed in the boxes will be lost.", onStay, onLeave }: { verb?: string; text?: string; onStay: () => void; onLeave: () => void }) {
  return (
    <Modal title={`${verb} without saving?`} onClose={onStay}>
      <p>{text}</p>
      <div className="dialog__actions">
        <button className="btn" onClick={onStay} autoFocus>
          Keep working
        </button>
        <button className="btn btn--danger" onClick={onLeave}>
          {verb} without saving
        </button>
      </div>
    </Modal>
  );
}
