import { useEffect, type ReactNode } from "react";

type Props = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Block Escape/backdrop close (e.g. while saving). */
  locked?: boolean;
  wide?: boolean;
  /** A button at the top right, beside the title (e.g. Price history in the Qty box). */
  headerAction?: ReactNode;
};

/** Accessible dialog: role="dialog", labelled by its title, Escape and backdrop close it. */
export function Modal({ title, onClose, children, locked = false, wide = false, headerAction }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !locked) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked, onClose]);

  const id = `modal-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="backdrop" onClick={locked ? undefined : onClose}>
      <div
        className={`dialog${wide ? " dialog--wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        onClick={(e) => e.stopPropagation()}
      >
        {headerAction ? (
          <div className="dialog__head">
            <h2 id={id} className="dialog__title">
              {title}
            </h2>
            {headerAction}
          </div>
        ) : (
          <h2 id={id} className="dialog__title">
            {title}
          </h2>
        )}
        {children}
      </div>
    </div>
  );
}
