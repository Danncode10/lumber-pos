import { useState } from "react";
import { productsApi, type Product } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { useUser } from "../auth/AuthGate";
import { ProductForm } from "./ProductForm";

/** The empty line of a stock list, for someone who may add an item and for a cashier, who may not. */
export function useNoItem(): (query: string) => string {
  const how = useUser()?.level === "cashier" ? "A new item? An encoder or the admin adds it." : "A new item? Press + Add new item beside Search.";
  return (query) => `${query.trim() ? "No item matches." : "No items yet."} ${how}`;
}

type Props = {
  /** What was typed in Search: the new item's description starts with it. */
  name: string;
  /** One line at the top of the form (e.g. a delivery adds its own Qty). */
  note?: string;
  onAdded: (p: Product) => void;
};

/**
 * "+ Add new item" beside a stock list: the same form as Setup → Product Entry, without leaving the sale, delivery or
 * transfer being typed. Encoders and the admin only, like Product Entry's Save (Rust checks again).
 */
export function AddItem({ name, note, onAdded }: Props) {
  const level = useUser()?.level;
  const [units, setUnits] = useState<string[] | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  if (level === "cashier") return null;

  const open = () => {
    setError(null);
    productsApi
      .units()
      .then((u) => setUnits(u.map(([unit]) => unit)))
      .catch((e) => setError(e as AppError));
  };

  return (
    <>
      <button type="button" className="btn" onClick={open}>
        + Add new item
      </button>
      {error && (
        <Modal title="Add new item" onClose={() => setError(null)}>
          <ErrorBanner error={error} onRetry={open} />
        </Modal>
      )}
      {units && (
        <ProductForm
          product={null}
          units={units}
          startName={name.trim()}
          {...(note ? { note } : {})}
          onClose={() => setUnits(null)}
          onSaved={(p) => {
            setUnits(null);
            onAdded(p);
          }}
        />
      )}
    </>
  );
}
