/** The page numbers to show: the first, the last and the ones around this page; null = "…". Never more than 7 places. */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, null, pages];
  if (page >= pages - 3) return [1, null, pages - 4, pages - 3, pages - 2, pages - 1, pages];
  return [1, null, page - 1, page, page + 1, null, pages];
}

/** "51–100 of 230" and ‹ 1 2 3 … 25 › under a long list. Shows nothing when everything fits on one page. */
export function Pager({ offset, limit, total, onPage, label }: { offset: number; limit: number; total: number; onPage: (offset: number) => void; label: string }) {
  if (total <= limit && offset === 0) return null;
  const last = Math.min(offset + limit, total);
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <nav
      className="pager"
      aria-label={label}
      // Another page starts at its first row: the list just above goes back to its top.
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) (e.currentTarget.closest(".billing__items") ?? e.currentTarget.previousElementSibling)?.scrollTo?.({ top: 0 });
      }}
    >
      <span className="muted" role="status">
        {total === 0 ? "0" : `${(offset + 1).toLocaleString("en-PH")}–${last.toLocaleString("en-PH")}`} of {total.toLocaleString("en-PH")}
      </span>
      <span className="pager__pages">
        <button type="button" className="pager__btn pager__btn--arrow" aria-label="Previous page" title="Previous page" disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - limit))}>
          ‹
        </button>
        {pageNumbers(page, pages).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} className="pager__gap" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              className={`pager__btn${n === page ? " is-on" : ""}`}
              aria-label={`Page ${n}`}
              aria-current={n === page ? "page" : undefined}
              onClick={() => n !== page && onPage((n - 1) * limit)}
            >
              {n.toLocaleString("en-PH")}
            </button>
          ),
        )}
        <button type="button" className="pager__btn pager__btn--arrow" aria-label="Next page" title="Next page" disabled={last >= total} onClick={() => onPage(offset + limit)}>
          ›
        </button>
      </span>
    </nav>
  );
}
