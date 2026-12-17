import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { papersApi, type Paper, type PaperKind } from "../lib/api";
import type { AppError } from "../lib/errors";
import { peso, qty as showQty } from "../lib/format";
import { ErrorBanner } from "./ErrorBanner";
import { Pager } from "./Pager";
import { PaperDateDialog } from "./PaperDateDialog";

const PAGE = 50;
const WORDS = {
  sale: { one: "invoice", many: "invoices", party: "Customer", list: "Saved invoices", pages: "Invoice pages", none: "No invoices yet. Enter one in Transaction → Customer Sales Entry." },
  purchase: { one: "delivery", many: "deliveries", party: "Supplier", list: "Saved deliveries", pages: "Delivery pages", none: "No deliveries yet. Enter one in Transaction → Purchase Entry." },
} as const;

type Props = {
  kind: PaperKind;
  /** The paper open on the right. */
  openRef: string | null;
  /** Changes when a paper was saved or deleted: the list is read again. */
  version: number;
  /** `quiet`: more may be tried, so "there is no …" isn't shown. Answers whether it opened. */
  onOpen: (invRef: string, quiet?: boolean) => Promise<boolean>;
  /** False (and it says why) while the open paper is half changed. */
  mayChange: () => boolean;
  /** The selected ones have their new date. */
  onDated: (refs: string[], said: string) => void;
};

/**
 * The left side of Edit/Delete Cust. Sales Entry and Edit/Delete Purchase: the saved papers, newest first, found by Ref.
 * Invoice Number, customer / supplier or item, so nobody has to remember a number. Enter opens the paper with exactly that
 * number, else the first one in the list.
 *
 * The boxes on the left select several (Shift+click or Shift+arrow for a whole run; kept when the page or Find changes), to
 * change their date together: the old PC's clock was often wrong.
 */
export function PaperFinder({ kind, openRef, version, onOpen, mayChange, onDated }: Props) {
  const words = WORDS[kind];
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<{ query: string; items: Paper[]; total: number } | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const asked = useRef(0);
  /** The selected papers and the date each has now. */
  const [chosen, setChosen] = useState<ReadonlyMap<string, number>>(new Map());
  const [dating, setDating] = useState(false);
  /** Where a Shift run starts. */
  const anchor = useRef<string | null>(null);
  const rows = page?.items ?? [];

  const choose = (some: Paper[], on: boolean) =>
    setChosen((old) => {
      const next = new Map(old);
      for (const d of some) {
        if (on) next.set(d.invRef, d.at);
        else next.delete(d.invRef);
      }
      return next;
    });
  /** A box: on or off; with Shift, every one from the last clicked to this one. */
  const tick = (d: Paper, shift: boolean) => {
    const from = rows.findIndex((x) => x.invRef === anchor.current);
    const to = rows.indexOf(d);
    if (shift && from >= 0) choose(rows.slice(Math.min(from, to), Math.max(from, to) + 1), true);
    else {
      choose([d], !chosen.has(d.invRef));
      anchor.current = d.invRef;
    }
  };
  /** ↓ ↑ go to the next line; with Shift they select on the way, and going back lets go again. */
  const arrow = (e: KeyboardEvent<HTMLTableRowElement>, i: number) => {
    const j = i + (e.key === "ArrowDown" ? 1 : -1);
    const here = rows[i];
    const next = rows[j];
    e.preventDefault();
    if (!here || !next) return;
    if (e.shiftKey) {
      if (!chosen.has(here.invRef)) anchor.current = here.invRef;
      const start = rows.findIndex((x) => x.invRef === anchor.current);
      if (start >= 0 && Math.abs(j - start) < Math.abs(i - start)) choose([here], false);
      else choose([here, next], true);
    }
    (e.currentTarget.parentElement?.children[j] as HTMLElement | undefined)?.focus();
  };
  const all = rows.length > 0 && rows.every((d) => chosen.has(d.invRef));

  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const found = await papersApi.page(kind, query, offset, PAGE);
      if (mine !== asked.current) return; // an older, slower answer
      setPage({ query, ...found });
      setError(null);
    } catch (e) {
      if (mine === asked.current) setError(e as AppError);
    }
  }, [kind, query, offset]);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(t);
  }, [load, version]);

  const enter = async () => {
    const typed = query.trim();
    const first = page?.query === query ? page.items[0] : undefined;
    if (!typed) return;
    if (!(await onOpen(typed, Boolean(first))) && first) await onOpen(first.invRef);
  };

  return (
    <>
      <div className="work__find">
        <label htmlFor="paper-find">Find</label>
        <input
          id="paper-find"
          className="input"
          type="search"
          autoFocus
          maxLength={60}
          placeholder={`Ref. Invoice Number, ${words.party.toLowerCase()} or item`}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOffset(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void enter();
            }
          }}
        />
      </div>
      {error && <ErrorBanner error={error} onRetry={load} />}
      <div className="work__list work__list--dense">
        <table className="table table--click" aria-label={words.list}>
          <thead>
            <tr>
              <th className="paper__tick">
                <input
                  type="checkbox"
                  aria-label="Select all on this page"
                  title="Select all on this page"
                  checked={all}
                  disabled={rows.length === 0}
                  ref={(box) => {
                    if (box) box.indeterminate = !all && rows.some((d) => chosen.has(d.invRef));
                  }}
                  onChange={() => choose(rows, !all)}
                />
              </th>
              <th>Date</th>
              <th>Inv No.</th>
              <th>{words.party} and item</th>
              <th>Inv. Type</th>
              <th className="num">Total Amount</th>
            </tr>
          </thead>
          <tbody>
            {page === null && !error && (
              <tr>
                <td colSpan={6} className="muted">
                  Loading…
                </td>
              </tr>
            )}
            {page?.items.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  {page.query.trim() ? `Nothing found for "${page.query.trim()}".` : words.none}
                </td>
              </tr>
            )}
            {page?.items.map((d, i) => (
              <tr
                key={d.invRef}
                tabIndex={0}
                className={[openRef === d.invRef && "is-pick", chosen.has(d.invRef) && "is-chosen"].filter(Boolean).join(" ") || undefined}
                aria-selected={openRef === d.invRef}
                // Shift+click selects lines, not the words on them.
                onMouseDown={(e) => e.shiftKey && e.preventDefault()}
                onClick={(e) => {
                  if (e.shiftKey) return tick(d, true);
                  anchor.current = d.invRef;
                  void onOpen(d.invRef);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") return arrow(e, i);
                  if (e.target !== e.currentTarget) return; // the box has its own Space
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (e.key === " ") tick(d, false);
                    else void onOpen(d.invRef);
                  }
                }}
              >
                <td className="paper__tick" onClick={(e) => (e.stopPropagation(), e.target === e.currentTarget && tick(d, e.shiftKey))}>
                  <input type="checkbox" aria-label={`Select ${d.invRef}`} checked={chosen.has(d.invRef)} onClick={(e) => tick(d, e.shiftKey)} onChange={() => {}} />
                </td>
                <td>{new Date(d.at).toLocaleDateString("en-PH")}</td>
                <td className="strong">{d.invRef}</td>
                <td className="work__name">
                  {d.party}
                  <small className="paper__item">
                    {d.item} · {showQty(d.qty)} {d.unit}
                    {d.lines > 1 && ` + ${d.lines - 1} more`}
                  </small>
                </td>
                <td>{d.invType}</td>
                <td className="num">{peso(d.totalCents).replace("₱", "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {chosen.size > 0 && (
        <div className="paper__chosen" role="status">
          <strong>
            {chosen.size.toLocaleString("en-PH")} {chosen.size === 1 ? words.one : words.many} selected
          </strong>
          <button type="button" className="btn btn--primary btn--small" onClick={() => mayChange() && setDating(true)}>
            Change date
          </button>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setChosen(new Map())}>
            Clear
          </button>
        </div>
      )}
      <Pager offset={offset} limit={PAGE} total={page?.total ?? 0} onPage={setOffset} label={words.pages} />
      {dating && (
        <PaperDateDialog
          kind={kind}
          words={words}
          papers={chosen}
          onClose={() => setDating(false)}
          onSaved={(said) => {
            const refs = [...chosen.keys()];
            setDating(false);
            setChosen(new Map());
            onDated(refs, said);
          }}
        />
      )}
    </>
  );
}

/** Balance and their Remarks (PD / UP: paid or unpaid) of the open paper; null while it is read. */
export function useBalance(kind: PaperKind, id: number | undefined, paper: object | null) {
  const [balance, setBalance] = useState<number | null>(null);
  // `paper` is a new object each time it is read again, so a change on it reads the balance again too.
  useEffect(() => {
    setBalance(null);
    if (id === undefined || !paper) return;
    let live = true;
    papersApi
      .balance(kind, id)
      .then((cents) => live && setBalance(cents))
      .catch(() => {}); // it stays "—": nothing on the screen depends on it
    return () => {
      live = false;
    };
  }, [kind, id, paper]);
  return balance;
}
