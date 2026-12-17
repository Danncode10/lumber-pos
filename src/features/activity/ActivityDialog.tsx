import { useCallback, useEffect, useState } from "react";
import { activityApi, type ActivityMore, type ActivityRow, type SheetField } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { dateTime } from "../../lib/format";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";

/** "2026-12-10" as "Dec 10, 2026"; blank boxes say so. */
const shown = (v: string | null) => {
  if (!v) return <span className="muted">(blank)</span>;
  return /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(`${v}T12:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) : v;
};

/** Before and after side by side: what changed first, then what stayed the same. */
function Changes({ fields }: { fields: SheetField[] }) {
  const changed = fields.filter((f) => f.old !== f.new);
  const same = fields.filter((f) => f.old === f.new && f.new);
  return (
    <>
      <table className="table activity__changes" aria-label="What changed">
        <thead>
          <tr>
            <th>Changed</th>
            <th>Before</th>
            <th>After</th>
          </tr>
        </thead>
        <tbody>
          {changed.map((f) => (
            <tr key={f.label}>
              <th scope="row">{f.label}</th>
              <td className="activity__old">{shown(f.old)}</td>
              <td className="activity__new">{shown(f.new)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {same.length > 0 && <Boxes title="Not changed" fields={same} />}
    </>
  );
}

function Boxes({ title, fields }: { title: string; fields: SheetField[] }) {
  return (
    <section>
      <h3 className="activity__sub">{title}</h3>
      <dl className="activity__boxes">
        {fields.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{shown(f.new ?? f.old)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function List({ title, lines }: { title: string; lines: string[] }) {
  return (
    <section>
      <h3 className="activity__sub">{title}</h3>
      <ul className="activity__lines">
        {lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </section>
  );
}

/** A line of the Activity Log, clicked: who, when, and everything before and after (the user, 2026-12-17). */
export function ActivityDialog({ row, onClose }: { row: ActivityRow; onClose: () => void }) {
  const [more, setMore] = useState<ActivityMore | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const load = useCallback(() => {
    setError(null);
    activityApi.one(row.id).then(setMore, (e: AppError) => setError(e));
  }, [row.id]);
  useEffect(load, [load]);

  const sheet = more?.sheet;
  const fields = sheet?.fields ?? [];
  const edited = fields.some((f) => f.old !== null && f.new !== null);
  const gone = fields.some((f) => f.old !== null && f.new === null);
  const parts = row.detail.split(" · ").filter(Boolean);

  return (
    <Modal title={row.action} onClose={onClose} wide>
      <p className="activity__who">
        {dateTime(row.at)} · <strong>{row.username || "Nobody was logged on"}</strong>
        {row.staffName && row.staffName !== row.username && ` (${row.staffName})`}
      </p>
      <div className="activity__more">
        {sheet?.title && <p className="activity__title">{sheet.title}</p>}
        {error && <ErrorBanner error={error} onRetry={load} />}
        {!more && !error && <p className="muted">Loading…</p>}
        {edited && <Changes fields={fields} />}
        {!edited && fields.length > 0 && <Boxes title={gone ? "What was deleted" : "What was saved"} fields={fields.filter((f) => f.new || f.old)} />}
        {sheet && sheet.lines.length > 0 && <List title={fields.length === 0 ? "Each one" : row.work === "payments" ? "Invoices paid" : "Items"} lines={sheet.lines} />}
        {more && !sheet && (
          <>
            {parts.length > 0 && <List title="Details" lines={parts} />}
            {more.around.length > 0 && <List title="Stock and prices changed at that moment" lines={more.around} />}
            {parts.length === 0 && more.around.length === 0 && <p className="muted">Nothing else to show for this one.</p>}
            {/changed|saved/i.test(row.action) && !row.detail.includes("→") && <p className="muted">This line has no before and after: it was written before the program kept them.</p>}
          </>
        )}
      </div>
      <div className="dialog__actions">
        <button type="button" className="btn btn--primary" autoFocus onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
