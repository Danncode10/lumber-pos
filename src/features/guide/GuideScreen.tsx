import { useState } from "react";
import { Modal } from "../../components/Modal";
import { Icon } from "../../components/Icon";
import { Render, type Block } from "./markdown";
import { chapters as allChapters, pictureUrl, type Chapter } from "./guides";

type Props = { chapters?: Chapter[]; image?: (src: string) => string | undefined };

/** The chapter split into cards: the intro, then one card per "## section". The file's Contents list is dropped (the side list replaces it). */
function cards(blocks: Block[]): Block[][] {
  const out: Block[][] = [[]];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!b) continue;
    if (b.kind === "para" && b.text === "**Contents**" && blocks[i + 1]?.kind === "list") {
      i++;
      continue;
    }
    if (b.kind === "heading" && b.level === 2) out.push([]);
    out[out.length - 1]?.push(b);
  }
  return out.filter((c) => c.length > 0);
}

/** Guide (top bar): the staff guide with its pictures, built into the app so it works offline. */
export function GuideScreen({ chapters = allChapters, image = pictureUrl }: Props) {
  const [file, setFile] = useState(chapters[0]?.file ?? "");
  const [zoom, setZoom] = useState<{ url: string; alt: string } | null>(null);
  const chapter = chapters.find((c) => c.file === file) ?? chapters[0];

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

  return (
    <section className="guide" aria-label="Guide">
      <nav className="guide__side" aria-label="Guide contents">
        {chapters.map((c) => (
          <div key={c.file} className="guide__chapter">
            <button type="button" className={`guide__chapterbtn${c.file === chapter.file ? " is-on" : ""}`} aria-current={c.file === chapter.file ? "page" : undefined} onClick={() => setFile(c.file)}>
              {c.title}
            </button>
            {c.file === chapter.file &&
              c.sections.map((s) => (
                <button key={s.id} type="button" className="guide__sectionbtn" onClick={() => jump(s.id)}>
                  {s.text}
                </button>
              ))}
          </div>
        ))}
      </nav>
      <article className="guide__body">
        {cards(chapter.blocks).map((card, k) => (
          <div key={k} className={k === 0 ? "guide__intro" : "guide__card"}>
            <Render blocks={card} opts={opts} />
          </div>
        ))}
      </article>
      {zoom && (
        <Modal title={zoom.alt || "Picture"} onClose={() => setZoom(null)} wide>
          <img className="guide__zoom" src={zoom.url} alt={zoom.alt} />
        </Modal>
      )}
    </section>
  );
}
