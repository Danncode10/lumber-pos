import type { Block } from "./markdown";

/** The chapter split into cards: the intro, then one card per "## section". The file's Contents list is dropped (the side list replaces it). */
export function cards(blocks: Block[]): Block[][] {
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
