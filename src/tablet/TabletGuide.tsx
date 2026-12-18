import { useEffect } from "react";
import { parse, Render } from "../features/guide/markdown";
import lesson from "../../docs/guide/lesson-11-tablet.md?raw";

const blocks = parse(lesson);
const LEVEL_WORDS: Record<string, string> = { cashier: "a cashier", encoder: "an encoder", admin: "the admin" };

/**
 * The tablet's **?**: Lesson 11 (The tablet) of the staff guide, the same file the PC's Guide shows, so both always say
 * the same. Opens over the tab you are on; Close (or Escape) goes back to it.
 */
export function TabletGuide({ level, onClose }: { level: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="tbackdrop" role="dialog" aria-modal="true" aria-label="Guide" onClick={onClose}>
      <div className="tpanel tguide" onClick={(e) => e.stopPropagation()}>
        <div className="tpanel__head">
          <div>
            <h2>Guide</h2>
            <span className="titem__code">You are logged on as {LEVEL_WORDS[level] ?? level}.</span>
          </div>
          <button type="button" className="tbtn tbtn--ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="tguide__body guide">
          <Render
            blocks={blocks}
            opts={{
              image: () => undefined,
              onAnchor: (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }),
            }}
          />
        </div>
      </div>
    </div>
  );
}
