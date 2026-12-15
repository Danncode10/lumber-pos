/**
 * The staff guide, built into the app from docs/guide/: every chapter file and its pictures, so the
 * guide opens offline and always matches the app version. README.md (the index on GitHub) and
 * TODO.md (changes not written up yet) are for developers and are not shown.
 */
import { parse, type Block } from "./markdown";

/** `lesson`: a lesson-NN file, learned step by step: each section can be marked done. */
export type Chapter = { file: string; title: string; lesson: boolean; blocks: Block[]; sections: { id: string; text: string }[] };

const files = import.meta.glob("/docs/guide/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const pictures = import.meta.glob("/docs/guide/img/*.png", { query: "?url", import: "default", eager: true }) as Record<string, string>;

const HIDDEN = new Set(["README.md", "TODO.md"]);

export function chaptersFrom(sources: Record<string, string>): Chapter[] {
  return Object.entries(sources)
    .map(([path, text]) => ({ file: path.split("/").pop() ?? path, text }))
    .filter((f) => !HIDDEN.has(f.file))
    .sort((a, b) => a.file.localeCompare(b.file, undefined, { numeric: true }))
    .map(({ file, text }) => {
      const blocks = parse(text);
      const h1 = blocks.find((b) => b.kind === "heading" && b.level === 1);
      const sections = blocks.flatMap((b) => (b.kind === "heading" && b.level === 2 ? [{ id: b.id, text: b.text }] : []));
      return { file, title: h1?.kind === "heading" ? h1.text : file, lesson: file.startsWith("lesson-"), blocks, sections };
    });
}

export const chapters = chaptersFrom(files);

/** "img/p1-x.png" as written in a chapter → the bundled picture. */
export function pictureUrl(src: string): string | undefined {
  return pictures[`/docs/guide/${src.replace(/^\.\//, "")}`];
}
