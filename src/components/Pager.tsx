/** "51–100 of 230" with Previous / Next. Shows nothing when everything fits on one page. */
export function Pager({ offset, limit, total, onPage, label }: { offset: number; limit: number; total: number; onPage: (offset: number) => void; label: string }) {
  if (total <= limit && offset === 0) return null;
  const last = Math.min(offset + limit, total);
  return (
    <nav className="pager" aria-label={label}>
      <span className="muted" role="status">
        {total === 0 ? "0" : `${(offset + 1).toLocaleString("en-PH")}–${last.toLocaleString("en-PH")}`} of {total.toLocaleString("en-PH")}
      </span>
      <span className="row">
        <button type="button" className="btn" disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - limit))}>
          ‹ Previous
        </button>
        <button type="button" className="btn" disabled={last >= total} onClick={() => onPage(offset + limit)}>
          Next ›
        </button>
      </span>
    </nav>
  );
}
