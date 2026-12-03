/**
 * Each category gets an icon and a color tone, so the Sell screen can be scanned by kind.
 * The name is always written next to it: the color only helps, it never carries the meaning.
 * Color follows the category (fixed for the default list, from the name for added ones), so it
 * never changes when categories are added or filtered.
 */
import { Icon, type IconName } from "./Icon";

const TONES = 10;
const KNOWN: Record<string, [IconName, number]> = {
  lumber: ["planks", 1],
  "plywood & boards": ["layers", 2],
  "cement & aggregates": ["sack", 3],
  "steel & rebar": ["beam", 4],
  "nails & fasteners": ["screw", 5],
  plumbing: ["droplet", 6],
  electrical: ["bolt", 7],
  paint: ["brush", 8],
  roofing: ["roof", 9],
  tools: ["wrench", 10],
  others: ["box", 3],
};

export function categoryLook(category: string): { icon: IconName; tone: number } {
  const key = category.trim().toLowerCase();
  const known = KNOWN[key];
  if (known) return { icon: known[0], tone: known[1] };
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return { icon: "tag", tone: (hash % TONES) + 1 };
}

export function CategoryIcon({ category, size = 16 }: { category: string; size?: number }) {
  const { icon, tone } = categoryLook(category);
  return (
    <span className={`cat-icon tone-${tone}`} aria-hidden="true">
      <Icon name={icon} size={size} />
    </span>
  );
}
