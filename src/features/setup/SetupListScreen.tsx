import { useCallback, useEffect, useMemo, useState } from "react";
import { categoriesApi, productsApi, setupListsApi, type ListKind } from "../../lib/api";
import { Modal } from "../../components/Modal";
import { SetupListPanel, type PanelSource } from "./SetupListPanel";

export type SetupListWhich = "bank_supplier" | "bank_customer" | "location" | "expense";

/** One of our setup lists as a panel source. */
function listSource(kind: ListKind): PanelSource {
  return {
    list: (q, at, limit) => setupListsApi.list(kind, q, at, limit),
    save: (id, name, number) => setupListsApi.save(kind, id === null ? null : Number(id), name, number),
    hide: (id) => setupListsApi.hide(kind, Number(id)),
  };
}

/** A fixed list filtered and paged on the screen (categories, units: short lists). */
function pageOf(names: string[], q: string, at: number, limit: number) {
  const found = names.filter((n) => n.toLowerCase().includes(q.trim().toLowerCase()));
  return { items: found.slice(at, at + limit).map((n) => ({ id: n, name: n })), total: found.length };
}

const categories: PanelSource = {
  list: async (q, at, limit) => pageOf(await categoriesApi.list(), q, at, limit),
  save: async (_id, name) => {
    const stored = await categoriesApi.add(name);
    return { id: stored, name: stored };
  },
  addOnly: true,
};

const units: PanelSource = {
  list: async (q, at, limit) => pageOf((await productsApi.units()).map(([u]) => u), q, at, limit),
};

const TITLES: Record<SetupListWhich, string> = {
  bank_supplier: "BANK NAME ENTRY",
  bank_customer: "CUSTOMER BANK NAME ENTRY",
  location: "Setup Location",
  expense: "Expense Header",
};

/**
 * Setup → Bank Name - Supplier, Bank Name - Customer, Setup Location (Stante Location, Category, Unit
 * Measurement) and Expense Description (the Expense Header), like the old screens. Exit goes Home and asks
 * first while a box is being typed in.
 */
export function SetupListScreen({ which, onExit, onDirty }: { which: SetupListWhich; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [asking, setAsking] = useState(false);
  const anyDirty = Object.values(dirty).some(Boolean);
  useEffect(() => onDirty?.(anyDirty), [anyDirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  const track = useCallback((key: string) => (d: boolean) => setDirty((old) => (old[key] === d ? old : { ...old, [key]: d })), []);
  const trackers = useMemo(() => ({ a: track("a"), b: track("b"), c: track("c") }), [track]);
  const sources = useMemo(() => ({ list: listSource(which) }), [which]);

  return (
    <section className="page setup-lists" aria-labelledby="setup-title">
      <h1 id="setup-title" className="entry__title">
        {TITLES[which]}
      </h1>
      {which === "bank_supplier" && (
        <SetupListPanel title="Bank Name" nameLabel="Bank Name" numberLabel="Starting Bank Account No." source={sources.list} onDirty={trackers.a} />
      )}
      {which === "bank_customer" && (
        <SetupListPanel title="Customer Bank Name" nameLabel="Bank Name" numberLabel="Starting Check Account No." source={sources.list} onDirty={trackers.a} />
      )}
      {which === "expense" && (
        <SetupListPanel title="Expense" nameLabel="Description" removeLabel="Remove" source={sources.list} onDirty={trackers.a} />
      )}
      {which === "location" && (
        <div className="setup-lists__three">
          <SetupListPanel title="Stante Location" nameLabel="Stante Location" source={sources.list} onDirty={trackers.a} />
          <SetupListPanel title="Category" nameLabel="Category" source={categories} onDirty={trackers.b} />
          <SetupListPanel title="Unit Measurement" nameLabel="Unit Measurement" source={units} onDirty={trackers.c} />
        </div>
      )}
      <div className="entry__screen-buttons">
        <button type="button" className="btn" onClick={() => (anyDirty ? setAsking(true) : onExit())}>
          Exit
        </button>
      </div>
      {asking && (
        <Modal title="Exit without saving?" onClose={() => setAsking(false)}>
          <p>What you typed in the boxes will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(false)} autoFocus>
              Keep working
            </button>
            <button className="btn btn--danger" onClick={onExit}>
              Exit without saving
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
