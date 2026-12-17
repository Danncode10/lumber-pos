import { useState } from "react";
import { Modal } from "../../components/Modal";
import { Icon } from "../../components/Icon";
import { Render } from "./markdown";
import { cards } from "./cards";
import { openGuideInWeb } from "./webGuide";
import { ErrorBanner } from "../../components/ErrorBanner";
import type { AppError } from "../../lib/errors";
import { useUser } from "../auth/AuthGate";
import { chapters as allChapters, pictureUrl, type Chapter } from "./guides";

type Props = { chapters?: Chapter[]; image?: (src: string) => string | undefined };

/** The steps of a lesson: its sections. */
const stepsOf = (c: Chapter) => (c.lesson ? c.sections : []);

/** Which steps each staff finished, kept on this computer ("lesson-01-….md#1-log-on"). */
function useDone(username: string) {
  const key = `lumber-pos.guide.${username}`;
  const [done, setDone] = useState<Set<string>>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      return new Set(Array.isArray(saved) ? saved.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  });
  const toggle = (id: string) => {
    const next = new Set(done);
    if (!next.delete(id)) next.add(id);
    setDone(next);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      // No storage: the marks last until the Guide closes.
    }
  };
  return { done, toggle };
}

/**
 * Guide (top bar): the staff guide with its pictures, built into the app so it works offline. A lesson is learned step
 * by step: do the steps, compare with "You should see", mark it done.
 */
export function GuideScreen({ chapters = allChapters, image = pictureUrl }: Props) {
  const [file, setFile] = useState(chapters[0]?.file ?? "");
  const { done, toggle } = useDone(useUser()?.username ?? "");
  const [zoom, setZoom] = useState<{ url: string; alt: string } | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const chapter = chapters.find((c) => c.file === file) ?? chapters[0];

  const openInWeb = async () => {
    setOpening(true);
    setError(null);
    try {
      await openGuideInWeb(chapters);
    } catch (e) {
      const known = typeof e === "object" && e !== null && "kind" in e;
      setError(known ? (e as AppError) : { kind: "internal", message: "Couldn't open the guide in the web browser." });
    } finally {
      setOpening(false);
    }
  };

  const jump = (id: string) => document.getElementById(id)?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  const opts = { image, onImage: (url: string, alt: string) => setZoom({ url, alt }), onAnchor: jump };

  if (!chapter) {
    return (
      <section className="page" aria-label="Guide">
        <div className="empty">
          <span className="empty__icon">
            <Icon name="box" />
          </span>
          <p>No guide yet.</p>
          <p className="muted">Help pages appear here as each part of the app is written up.</p>
        </div>
      </section>
    );
  }

  const idOf = (s: { id: string }, c = chapter) => `${c.file}#${s.id}`;
  const steps = stepsOf(chapter);
  const finished = steps.filter((s) => done.has(idOf(s))).length;

  return (
    <section className="guide" aria-label="Guide">
      <nav className="guide__side" aria-label="Guide contents">
        <button type="button" className="btn guide__web" disabled={opening} title="Read it in your web browser, beside the app" onClick={() => void openInWeb()}>
          {opening ? "Opening…" : "Open in web"}
        </button>
        {chapters.map((c) => (
          <div key={c.file} className="guide__chapter">
            <button type="button" className={`guide__chapterbtn${c.file === chapter.file ? " is-on" : ""}`} aria-current={c.file === chapter.file ? "page" : undefined} onClick={() => setFile(c.file)}>
              {c.title}
            </button>
            {c.file === chapter.file &&
              c.sections.map((s) => (
                <button key={s.id} type="button" className="guide__sectionbtn" onClick={() => jump(s.id)}>
                  {s.text}
                  {done.has(idOf(s)) && (
                    <span className="guide__tick" role="img" aria-label="done">
                      ✓
                    </span>
                  )}
                </button>
              ))}
          </div>
        ))}
      </nav>
      <article className="guide__body">
        {error && <ErrorBanner error={error} onRetry={() => void openInWeb()} />}
        {cards(chapter.blocks).map((card, k) => {
          const head = card[0];
          const step = head?.kind === "heading" ? steps.find((s) => s.id === head.id) : undefined;
          const isDone = step !== undefined && done.has(idOf(step));
          return (
            <div key={k} className={k === 0 ? "guide__intro" : `guide__card${isDone ? " is-done" : ""}`}>
              <Render blocks={card} opts={opts} />
              {k === 0 && steps.length > 0 && (
                <div className="guide__progress">
                  <progress max={steps.length} value={finished} aria-label="Steps done" />
                  <span>{finished === steps.length ? "Lesson finished" : `${finished} of ${steps.length} done`}</span>
                </div>
              )}
              {step && (
                <button type="button" className={`btn guide__mark${isDone ? "" : " btn--primary"}`} aria-pressed={isDone} aria-label={`${step.text}: ${isDone ? "done" : "mark as done"}`} onClick={() => toggle(idOf(step))}>
                  {isDone ? "✓ Done" : "Mark as done"}
                </button>
              )}
            </div>
          );
        })}
      </article>
      {zoom && (
        <Modal title={zoom.alt || "Picture"} onClose={() => setZoom(null)} wide>
          <img className="guide__zoom" src={zoom.url} alt={zoom.alt} />
        </Modal>
      )}
    </section>
  );
}
