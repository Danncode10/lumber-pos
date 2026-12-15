import type { ReactNode } from "react";

/**
 * One box of a modern screen: its label on top, then the box, then what is wrong with it (red) or a short hint.
 * The box itself needs `id={id}` and `aria-describedby={noteId(id)}`.
 */
export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string | null | undefined; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <p id={noteId(id)} className="field__error" role="alert">
          {error}
        </p>
      ) : (
        hint && (
          <p id={noteId(id)} className="field__hint">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export const noteId = (id: string) => `${id}-note`;
