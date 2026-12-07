import { useCallback, useEffect, useState } from "react";
import { bookletsApi, type Booklet } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";

const PAGE = 50;

/**
 * Setup → Invoice Control, like the old one: Start → Control No., Start and End → Go lists the booklets of 50
 * (No of Booklet) → Remove any you don't want → Save ("Are you sure you want to Save this Control number").
 * Ours also lists the saved booklets below.
 */
export function InvoiceControlScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [started, setStarted] = useState(false);
  const [controlNo, setControlNo] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [planned, setPlanned] = useState<Booklet[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [asking, setAsking] = useState<"save" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [saved, setSaved] = useState<Booklet[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<AppError | null>(null);

  const load = useCallback(async (at: number) => {
    setLoading(true);
    setLoadError(null);
    try {
      const page = await bookletsApi.list(at, PAGE);
      setSaved(page.items);
      setTotal(page.total);
      setOffset(at);
    } catch (e) {
      setLoadError(e as AppError);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load(0);
  }, [load]);

  useEffect(() => onDirty?.(started), [started, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const reset = () => {
    setStarted(false);
    setControlNo("");
    setStart("");
    setEnd("");
    setPlanned([]);
    setPicked(null);
    setError(null);
  };

  const go = async () => {
    const nums = [controlNo, start, end].map((v) => Number(v.trim()));
    if ([controlNo, start, end].some((v) => !/^\d+$/.test(v.trim()))) {
      setError({ kind: "invalid", message: "Type the Control No., Start and End as numbers." });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setPlanned(await bookletsApi.plan(nums[0]!, nums[1]!, nums[2]!));
      setPicked(null);
    } catch (e) {
      setError(e as AppError);
      setPlanned([]);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setAsking(null);
    setBusy(true);
    setError(null);
    try {
      const n = await bookletsApi.save(planned);
      setDone(`Saved ${n} ${n === 1 ? "booklet" : "booklets"}.`);
      reset();
      await load(0);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (picked === null) return;
    setPlanned((p) => p.filter((b) => b.controlNo !== picked));
    setPicked(null);
  };

  return (
    <section className="page entry" aria-labelledby="invctrl-title">
      <h1 id="invctrl-title" className="entry__title">
        Invoice Control
      </h1>
      <div className="entry__boxes">
        <label htmlFor="ic-control">Control No.</label>
        <input id="ic-control" className="input entry__code" inputMode="numeric" value={controlNo} onChange={(e) => setControlNo(e.target.value)} readOnly={!started} />
        <label htmlFor="ic-start">Start</label>
        <input id="ic-start" className="input entry__money" inputMode="numeric" value={start} onChange={(e) => setStart(e.target.value)} readOnly={!started} />
        <label htmlFor="ic-end">End</label>
        <input id="ic-end" className="input entry__money" inputMode="numeric" value={end} onChange={(e) => setEnd(e.target.value)} readOnly={!started} />
        <label htmlFor="ic-count">No of Booklet</label>
        <input id="ic-count" className="input entry__code" value={planned.length ? String(planned.length) : ""} readOnly tabIndex={-1} />
      </div>
      {error && <ErrorBanner error={error} />}
      {done && (
        <p className="banner banner--ok" role="status">
          {done}
        </p>
      )}
      <div className="entry__grid entry__grid--short">
        <table className="billgrid" aria-label="Booklets to save">
          <thead>
            <tr>
              <th>Control No.</th>
              <th>Start</th>
              <th>End</th>
            </tr>
          </thead>
          <tbody>
            {planned.length === 0 && (
              <tr>
                <td colSpan={3} className="billgrid__plain">
                  {started ? "Type the Control No., Start and End, then press Go." : "Press Start to add booklets."}
                </td>
              </tr>
            )}
            {planned.map((b) => (
              <tr key={b.controlNo} className={picked === b.controlNo ? "is-pick" : undefined} aria-selected={picked === b.controlNo} onClick={() => setPicked(b.controlNo)}>
                <td className="num">{b.controlNo}</td>
                <td className="num">{b.startNo}</td>
                <td className="num">{b.endNo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="entry__buttons">
        <button type="button" className="btn" onClick={() => { setStarted(true); setDone(null); }} disabled={started || busy}>
          Start
        </button>
        <button type="button" className="btn" onClick={() => void go()} disabled={!started || busy}>
          Go
        </button>
        <button type="button" className="btn btn--primary" onClick={() => setAsking("save")} disabled={planned.length === 0 || busy}>
          Save
        </button>
        <button type="button" className="btn" onClick={remove} disabled={picked === null || busy}>
          Remove
        </button>
        <button type="button" className="btn" onClick={reset} disabled={!started || busy}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => (started ? setAsking("exit") : onExit())} disabled={busy}>
          Exit
        </button>
      </div>

      <h2 className="panel-box__title">Saved booklets</h2>
      {loadError && <ErrorBanner error={loadError} onRetry={() => void load(offset)} />}
      <div className="table-wrap">
        <table className="table" aria-label="Saved booklets">
          <thead>
            <tr>
              <th className="num">Control No.</th>
              <th className="num">Start</th>
              <th className="num">End</th>
            </tr>
          </thead>
          <tbody>
            {loading && saved.length === 0 && (
              <tr>
                <td colSpan={3} className="muted">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && !loadError && saved.length === 0 && (
              <tr>
                <td colSpan={3} className="muted">
                  No booklets saved yet.
                </td>
              </tr>
            )}
            {saved.map((b) => (
              <tr key={b.controlNo}>
                <td className="num">{b.controlNo}</td>
                <td className="num">{b.startNo}</td>
                <td className="num">{b.endNo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager offset={offset} limit={PAGE} total={total} onPage={(at) => void load(at)} label="Saved booklet pages" />

      {asking === "save" && (
        <Modal title="Invoice Control" onClose={() => setAsking(null)}>
          <p>Are you sure you want to Save this Control number?</p>
          <p className="muted">
            {planned.length} {planned.length === 1 ? "booklet" : "booklets"}: Control No. {planned[0]?.controlNo} to {planned[planned.length - 1]?.controlNo}
          </p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(null)} autoFocus>
              No
            </button>
            <button className="btn btn--primary" onClick={() => void save()}>
              Yes
            </button>
          </div>
        </Modal>
      )}
      {asking === "exit" && (
        <Modal title="Exit without saving?" onClose={() => setAsking(null)}>
          <p>The booklets not saved yet will be lost.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setAsking(null)} autoFocus>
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
