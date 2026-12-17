/**
 * A small Markdown reader for the staff guide (docs/guide/*.md), just what those files use:
 * # headings, paragraphs, numbered and bullet lists (with an indented picture under a step),
 * pictures, **bold**, *italic*, `code`, [links](#anchor) and --- lines. It builds React elements,
 * never raw HTML, so nothing in a guide file can run as code.
 */
import { Fragment, type ReactNode } from "react";

export type Block =
  | { kind: "heading"; level: 1 | 2 | 3; text: string; id: string }
  | { kind: "para"; text: string }
  | { kind: "image"; alt: string; src: string }
  | { kind: "list"; ordered: boolean; /** The first number: steps go on counting after a picture. */ start: number; items: Block[][] }
  | { kind: "rule" };

/** Same anchors as GitHub, so the guide's own "#1-see-where..." links work in both places. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .trim()
    .replace(/ /g, "-");
}

const IMAGE = /^!\[([^\]]*)\]\(([^)]+)\)$/;
const LIST = /^(\d+\.|-)\s+(.*)$/;

export function parse(md: string): Block[] {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const t = line.trim();
    if (!t) {
      i++;
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(t);
    if (h) {
      const text = h[2] ?? "";
      blocks.push({ kind: "heading", level: (h[1]?.length ?? 1) as 1 | 2 | 3, text, id: slug(text) });
      i++;
      continue;
    }
    if (/^-{3,}$/.test(t)) {
      blocks.push({ kind: "rule" });
      i++;
      continue;
    }
    const img = IMAGE.exec(t);
    if (img) {
      blocks.push({ kind: "image", alt: img[1] ?? "", src: img[2] ?? "" });
      i++;
      continue;
    }
    const first = LIST.exec(line);
    if (first) {
      const ordered = first[1] !== "-";
      const items: Block[][] = [];
      while (i < lines.length) {
        // A blank line between two items (e.g. after a picture under a step) keeps the list going.
        let j = i;
        while (j < lines.length && !(lines[j] ?? "").trim()) j++;
        if (j > i && LIST.test(lines[j] ?? "")) i = j;
        const m = LIST.exec(lines[i] ?? "");
        if (!m || (m[1] !== "-") !== ordered) break;
        // The item's own text, then any indented lines under it (a picture, a second paragraph).
        const body: string[] = [m[2] ?? ""];
        i++;
        while (i < lines.length) {
          const next = lines[i] ?? "";
          if (next.trim() && !/^\s{2,}/.test(next)) break;
          if (!next.trim() && !/^\s{2,}\S/.test(lines[i + 1] ?? "")) break;
          body.push(next.trim());
          i++;
        }
        items.push(parse(body.join("\n")));
      }
      blocks.push({ kind: "list", ordered, start: ordered ? parseInt(first[1] ?? "1", 10) : 1, items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length) {
      const l = (lines[i] ?? "").trim();
      if (!l || /^#{1,3}\s/.test(l) || IMAGE.test(l) || /^-{3,}$/.test(l) || (para.length > 0 && LIST.test(l))) break;
      para.push(l);
      i++;
    }
    blocks.push({ kind: "para", text: para.join(" ") });
  }
  return blocks;
}

type Opts = {
  /** Picture path in the file ("img/p1-x.png") → address the app can show; missing = not shown. */
  image: (src: string) => string | undefined;
  /** Click to see it bigger; left out = a plain picture (the guide in the web browser). */
  onImage?: (src: string, alt: string) => void;
  onAnchor?: (id: string) => void;
};

const INLINE = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;

export function inline(text: string, opts: Pick<Opts, "onAnchor">): ReactNode[] {
  return text.split(INLINE).map((part, k) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={k}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={k}>{part.slice(1, -1)}</code>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={k}>{part.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const href = link[2] ?? "";
      const label = inline(link[1] ?? "", opts);
      // Only links inside the guide page work; a link to another file shows as plain text.
      if (!href.startsWith("#")) return <Fragment key={k}>{label}</Fragment>;
      return (
        <a
          key={k}
          href={href}
          onClick={(e) => {
            e.preventDefault();
            opts.onAnchor?.(href.slice(1));
          }}
        >
          {label}
        </a>
      );
    }
    return <Fragment key={k}>{part}</Fragment>;
  });
}

export function Render({ blocks, opts }: { blocks: Block[]; opts: Opts }) {
  return (
    <>
      {blocks.map((b, k) => {
        switch (b.kind) {
          case "heading": {
            const Tag = `h${b.level}` as "h1" | "h2" | "h3";
            return (
              <Tag key={k} id={b.id}>
                {inline(b.text, opts)}
              </Tag>
            );
          }
          case "para":
            // "**You should see:** …" is the check at the end of a step-by-step card.
            return (
              <p key={k} className={b.text.startsWith("**You should see:**") ? "guide__see" : undefined}>
                {inline(b.text, opts)}
              </p>
            );
          case "rule":
            return null;
          case "image": {
            const url = opts.image(b.src);
            if (!url) return null;
            if (!opts.onImage) {
              return (
                <div key={k} className="guide__shot guide__shot--still">
                  <img src={url} alt={b.alt} />
                </div>
              );
            }
            return (
              <button key={k} type="button" className="guide__shot" onClick={() => opts.onImage?.(url, b.alt)} title="Click to see it bigger">
                <img src={url} alt={b.alt} loading="lazy" />
              </button>
            );
          }
          case "list": {
            const Tag = b.ordered ? "ol" : "ul";
            return (
              <Tag key={k} {...(b.ordered && b.start !== 1 ? { start: b.start, style: { counterReset: `step ${b.start - 1}` } } : {})}>
                {b.items.map((item, j) => {
                  const [lead, ...rest] = item;
                  return (
                    <li key={j}>
                      {lead?.kind === "para" ? inline(lead.text, opts) : lead && <Render blocks={[lead]} opts={opts} />}
                      {rest.length > 0 && <Render blocks={rest} opts={opts} />}
                    </li>
                  );
                })}
              </Tag>
            );
          }
        }
      })}
    </>
  );
}
