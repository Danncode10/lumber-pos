import { useCallback, useEffect, useMemo, useState } from "react";
import { categoriesApi, productsApi, setupListsApi, type ListKind } from "../../lib/api";
import { LeaveDialog } from "../../components/Work";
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
  save: async (id, name) => {
    if (id !== null) {
      const out = await categoriesApi.rename(String(id), name);
      return { id: out.name, name: out.name, items: out.items };
    }
    const stored = await categoriesApi.add(name);
    return { id: stored, name: stored };
  },
  hide: (id) => categoriesApi.remove(String(id)),
};

const units: PanelSource = {
  list: async (q, at, limit) => pageOf((await productsApi.units()).map(([u]) => u), q, at, limit),
};

const TITLES: Record<SetupListWhich, string> = {
  bank_supplier: "Bank Name Entry",
  bank_customer: "Customer Bank Name Entry",
  location: "Setup Location",
  expense: "Expense Header",
};

/**
 * Setup → Bank Name - Supplier, Bank Name - Customer, Setup Location (Stante Location, Category, Unit
 * Measurement) and Expense Description (the Expense Header): the old screens' lists, each changed (the
 * pencil) or added to (Add New) in a small window. Exit goes Home and asks first while a box is being typed in.
 */
export function SetupListScreen({ which, onExit, onDirty }: { which: SetupListWhich; onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const anyDirty = Object.values(dirty).some(Boolean);
  useEffect(() => onDirty?.(anyDirty), [anyDirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  const track = useCallback((key: string) => (d: boolean) => setDirty((old) => (old[key] === d ? old : { ...old, [key]: d })), []);
  const trackers = useMemo(() => ({ a: track("a"), b: track("b") }), [track]);
  const exit = () => (anyDirty ? setAsking(true) : onExit());
  const sources = useMemo(() => ({ list: listSource(which) }), [which]);

  return (
    <section className={`page${which === "location" ? "" : " page--narrow"}`} aria-labelledby="setup-title">
      <header className="page__head">
        <h1 id="setup-title">{TITLES[which]}</h1>
        {done && (
          <p className="page__done" role="status">
            {done}
          </p>
        )}
        <button type="button" className="btn btn--ghost" onClick={exit}>
          Exit
        </button>
      </header>
      {which === "bank_supplier" && (
        <SetupListPanel title="Bank Name" nameLabel="Bank Name" numberLabel="Starting Bank Account No." numberHint="The number on the next check you will write from this bank." source={sources.list} onDirty={trackers.a} onDone={setDone} />
      )}
      {which === "bank_customer" && (
        <SetupListPanel title="Customer Bank Name" nameLabel="Bank Name" numberLabel="Starting Check Account No." source={sources.list} onDirty={trackers.a} onDone={setDone} />
      )}
      {which === "expense" && (
        <SetupListPanel title="Expense" nameLabel="Description" removeLabel="Remove" source={sources.list} onDirty={trackers.a} onDone={setDone} />
      )}
      {which === "location" && (
        <div className="setup-lists__three">
          <SetupListPanel title="Stante Location" nameLabel="Stante Location" removeNote="It disappears from this list; the items on it keep it. Adding the same name again brings it back." source={sources.list} onDirty={trackers.a} onDone={setDone} />
          <SetupListPanel title="Category" nameLabel="Category" removeNote="Only a Category with no items can be deleted." source={categories} onDirty={trackers.b} onDone={setDone} />
          <SetupListPanel title="Unit Measurement" nameLabel="Unit Measurement" note="View only" source={units} />
        </div>
      )}
      {asking && <LeaveDialog verb="Exit" onStay={() => setAsking(false)} onLeave={onExit} />}
    </section>
  );
}
