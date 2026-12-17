/**
 * Open in web: the whole guide as one page for the web browser, to read beside the app. The pictures and the app's own
 * look are put inside the page, so it needs no internet.
 */
import { guideApi } from "../../lib/api";
import { cards } from "./cards";
import { pictureUrl, type Chapter } from "./guides";
import { Render, type Block } from "./markdown";

/** The app fills the window and scrolls inside it; a web page scrolls as a whole. */
const PAGE_CSS = `
html, body { height: auto; overflow: visible; user-select: text; }
.guide { padding: var(--s-5); }
.guide__side { top: var(--s-5); max-height: calc(100vh - 2 * var(--s-5)); }
.guide__side a { display: block; text-decoration: none; }
.guide__card, .guide__intro { scroll-margin-top: var(--s-5); }
@media (max-width: 800px) { .guide { grid-template-columns: minmax(0, 1fr); } .guide__side { position: static; max-height: none; } }
@media print { .guide { display: block; } .guide__side { display: none; } .guide__card { break-inside: avoid; margin-bottom: var(--s-4); } }
`;

function pictureSources(blocks: Block[]): string[] {
  return blocks.flatMap((b) => (b.kind === "image" ? [b.src] : b.kind === "list" ? b.items.flatMap(pictureSources) : []));
}

/** The app's styles as text, so the page looks the same. */
function appCss(): string {
  return [...document.styleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join("\n");
}

export function GuidePage({ chapters, image }: { chapters: Chapter[]; image: (src: string) => string | undefined }) {
  return (
    <main className="guide">
      <nav className="guide__side" aria-label="Guide contents">
        {chapters.map((c) => (
          <div key={c.file} className="guide__chapter">
            <a className="guide__chapterbtn" href={`#${c.file}`}>
              {c.title}
            </a>
            {c.sections.map((s) => (
              <a key={s.id} className="guide__sectionbtn" href={`#${c.file}-${s.id}`}>
                {s.text}
              </a>
            ))}
          </div>
        ))}
      </nav>
      <article className="guide__body">
        {chapters.flatMap((c) =>
          cards(c.blocks).map((card, k) => {
            const head = card[0];
            const id = k > 0 && head?.kind === "heading" ? `${c.file}-${head.id}` : c.file;
            return (
              <section key={id} id={id} className={k === 0 ? "guide__intro" : "guide__card"}>
                <Render blocks={card} opts={{ image }} />
              </section>
            );
          }),
        )}
      </article>
    </main>
  );
}

async function dataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("picture"));
    reader.readAsDataURL(blob);
  });
}

export async function webGuideHtml(chapters: Chapter[]): Promise<string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const inside = new Map<string, string>();
  const sources = new Set(chapters.flatMap((c) => pictureSources(c.blocks)));
  await Promise.all(
    [...sources].map(async (src) => {
      const url = pictureUrl(src);
      if (url) inside.set(src, await dataUrl(url));
    }),
  );
  const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  const body = renderToStaticMarkup(<GuidePage chapters={chapters} image={(src) => inside.get(src)} />);
  return `<!doctype html>\n<html lang="en" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Lumber POS Guide</title><style>${appCss()}${PAGE_CSS}</style></head><body>${body}</body></html>`;
}

export async function openGuideInWeb(chapters: Chapter[]): Promise<void> {
  await guideApi.openInWeb(await webGuideHtml(chapters));
}
