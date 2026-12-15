import { useCallback, useEffect, useRef, useState } from "react";
import { bookletsApi, type Booklet } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Field, noteId } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { Pager } from "../../components/Pager";
import { LeaveDialog, WorkSay, type Tip } from "../../components/Work";

const PAGE = 50;
type Box = "control" | "start" | "end";
const GO_FIRST = "Type the Control No., Start and End, then press Go.";

/**
 * Setup → Invoice Control, like the old one: Control No., Start and End → Go lists the booklets of 50 (No of Booklet)
 * → Remove any you don't want → Save ("Are you sure you want to Save this Control number"). The boxes are open right
 * away (no Start first), each button shows when it has something to do, and the saved booklets are listed below.
 */
export function InvoiceControlScreen({ onExit, onDirty }: { onExit: () => void; onDirty?: (dirty: boolean) => void }) {
  const [controlNo, setControlNo] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [planned, setPlanned] = useState<Booklet[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [asking, setAsking] = useState<"save" | "exit" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [tip, setTip] = useState<Tip<Box> | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const controlBox = useRef<HTMLInputElement>(null);
  const startBox = useRef<HTMLInputElement>(null);
  const endBox = useRef<HTMLInputElement>(null);
  const dirty = Boolean(controlNo || start || end || planned.length);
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

  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  const quiet = () => {
    setError(null);
    setTip(null);
    setDone(null);
  };
  const say = (message: string, at: Box | null = null) => {
    quiet();
    setTip({ message, at });
    if (at) ({ control: controlBox, start: startBox, end: endBox })[at].current?.focus();
  };
  const reset = () => {
    setControlNo("");
    setStart("");
    setEnd("");
    setPlanned([]);
    setPicked(null);
    quiet();
  };
  const go = async () => {
    const boxes: [Box, string, string][] = [["control", "Control No.", controlNo], ["start", "Start", start], ["end", "End", end]];
    const wrong = boxes.find(([, , v]) => !/^\d+$/.test(v.trim()));
    if (wrong) return say(`Type the ${wrong[1]} as a number.`, wrong[0]);
    const nums = [controlNo, start, end].map((v) => Number(v.trim()));
    quiet();
    setBusy(true);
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
    quiet();
    try {
      const n = await bookletsApi.save(planned);
      reset();
      setDone(`Saved ${n} ${n === 1 ? "booklet" : "booklets"}.`);
      await load(0);
    } catch (e) {
      setError(e as AppError);
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    quiet();
    setPlanned((p) => p.filter((b) => b.controlNo !== picked));
    setPicked(null);
  };

  const askSave = () => {
    if (planned.length === 0) return say(GO_FIRST);
    quiet();
    setAsking("save");
  };
  const box = (at: Box, label: string, value: string, set: (v: string) => void, ref: React.RefObject<HTMLInputElement | null>) => (
    <Field id={`ic-${at}`} label={label} error={tip?.at === at ? tip.message : null}>
      <input
        id={`ic-${at}`}
        aria-describedby={noteId(`ic-${at}`)}
        aria-invalid={tip?.at === at}
        ref={ref}
        className="input num"
        inputMode="numeric"
        autoFocus={at === "control"}
        value={value}
        onChange={(e) => {
          set(e.target.value);
          quiet();
        }}
      />
    </Field>
  );

  return (
    <section className="page" aria-labelledby="invctrl-title">
      <header className="page__head">
        <h1 id="invctrl-title">Invoice Control</h1>
      </header>

      <div className="work">
        <div className="work__body">
          <div
            className="work__pane"
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
                e.preventDefault();
                void go();
              }
            }}
          >
            <div className="work__two">
              {box("control", "Control No.", controlNo, setControlNo, controlBox)}
              <span />
              {box("start", "Start", start, setStart, startBox)}
              {box("end", "End", end, setEnd, endBox)}
            </div>
            <div>
              <button type="button" className={`btn${planned.length ? "" : " btn--primary"}`} onClick={() => void go()} disabled={busy}>
                Go
              </button>
            </div>
          </div>

          <div className="work__pane">
            <div className="work__head work__head--add">
              <h2>
                No of Booklet: <span data-testid="ic-count">{planned.length}</span>
              </h2>
              {picked !== null && (
                <button type="button" className="btn btn--danger-quiet" onClick={remove} disabled={busy}>
                  Remove {picked}
                </button>
              )}
            </div>
            <div className="work__list">
              <table className="table table--click" aria-label="Booklets to save">
                <thead>
                  <tr>
                    <th className="num">Control No.</th>
                    <th className="num">Start</th>
                    <th className="num">End</th>
                  </tr>
                </thead>
                <tbody>
                  {planned.length === 0 && (
                    <tr>
                      <td colSpan={3} className="muted">
                        {GO_FIRST}
                      </td>
                    </tr>
                  )}
                  {planned.map((b) => (
                    <tr
                      key={b.controlNo}
                      className={picked === b.controlNo ? "is-pick" : undefined}
                      aria-selected={picked === b.controlNo}
                      tabIndex={0}
                      onClick={() => setPicked(b.controlNo)}
                      onKeyDown={(e) => e.key === "Enter" && setPicked(b.controlNo)}
                    >
                      <td className="num">{b.controlNo}</td>
                      <td className="num">{b.startNo}</td>
                      <td className="num">{b.endNo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="work__foot">
          <WorkSay error={error} tip={tip} done={done} />
          <div className="work__bar">
            <button type="button" className={`btn${planned.length ? " btn--primary" : ""}`} onClick={askSave} disabled={busy}>
              Save
            </button>
            <button type="button" className="btn" onClick={reset} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn btn--ghost work__close" onClick={() => (dirty ? setAsking("exit") : onExit())} disabled={busy}>
              Exit
            </button>
          </div>
        </div>
      </div>

      <div className="work">
        <div className="work__pane">
          <div className="work__head">
            <h2>Saved booklets</h2>
          </div>
          {loadError && <ErrorBanner error={loadError} onRetry={() => void load(offset)} />}
          <div className="work__list work__list--stack">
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
        </div>
      </div>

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
      {asking === "exit" && <LeaveDialog verb="Exit" text="The booklets not saved yet will be lost." onStay={() => setAsking(null)} onLeave={onExit} />}
    </section>
  );
}
