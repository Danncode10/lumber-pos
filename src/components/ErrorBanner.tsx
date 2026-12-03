import type { AppError } from "../lib/errors";

/** Inline error with an optional retry. The message comes from Rust and is user-safe. */
export function ErrorBanner({ error, onRetry }: { error: AppError; onRetry?: (() => void) | undefined }) {
  return (
    <div className="banner banner--error" role="alert">
      <span>{error.message}</span>
      {onRetry && (
        <button type="button" className="btn btn--ghost" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
