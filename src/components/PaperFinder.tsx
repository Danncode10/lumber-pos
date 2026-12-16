import { useCallback, useEffect, useRef, useState } from "react";
import { papersApi, type Paper, type PaperKind } from "../lib/api";
import type { AppError } from "../lib/errors";
import { peso, qty as showQty } from "../lib/format";
import { ErrorBanner } from "./ErrorBanner";
import { Pager } from "./Pager";

const PAGE = 50;
const WORDS = {
  sale: { party: "Customer", list: "Saved invoices", pages: "Invoice pages", none: "No invoices yet. Enter one in Transaction → Customer Sales Entry." },
  purchase: { party: "Supplier", list: "Saved deliveries", pages: "Delivery pages", none: "No deliveries yet. Enter one in Transaction → Purchase Entry." },
} as const;

type Props = {
  kind: PaperKind;
  /** The paper open on the right. */
  openRef: string | null;
  /** Changes when a paper was saved or deleted: the list is read again. */
  version: number;
  /** `quiet`: more may be tried, so "there is no …" isn't shown. Answers whether it opened. */
  onOpen: (invRef: string, quiet?: boolean) => Promise<boolean>;
};

/**
 * The left side of Edit/Delete Cust. Sales Entry and Edit/Delete Purchase: the saved papers, newest first, found by Ref.
 * Invoice Number, customer / supplier or item, so nobody has to remember a number. Enter opens the paper with exactly that
 * number, else the first one in the list.
 */
export function PaperFinder({ kind, openRef, version, onOpen }: Props) {
  const words = WORDS[kind];
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<{ query: string; items: Paper[]; total: number } | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const asked = useRef(0);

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
                <td colSpan={5} className="muted">
                  Loading…
                </td>
              </tr>
            )}
            {page?.items.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  {page.query.trim() ? `Nothing found for "${page.query.trim()}".` : words.none}
                </td>
              </tr>
            )}
            {page?.items.map((d) => (
              <tr
                key={d.invRef}
                tabIndex={0}
                className={openRef === d.invRef ? "is-pick" : undefined}
                aria-selected={openRef === d.invRef}
                onClick={() => void onOpen(d.invRef)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void onOpen(d.invRef);
                  }
                }}
              >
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
      <Pager offset={offset} limit={PAGE} total={page?.total ?? 0} onPage={setOffset} label={words.pages} />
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
