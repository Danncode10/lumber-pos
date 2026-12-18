/** Small line icons (inline SVG, currentColor). Decorative: always aria-hidden. */
const PATHS = {
  search: "M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm10 2-4.35-4.35",
  box: "M21 8 12 3 3 8v8l9 5 9-5V8ZM3 8l9 5 9-5M12 13v8",
  cart: "M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 8H6.2M10 20.5h.01M17 20.5h.01",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6M9 16h4",
  // Category icons (Sell cards, product list).
  planks: "M3 5h18v6H3zM3 13h18v6H3zM7 8h5M12 16h5",
  layers: "M12 3 2 8l10 5 10-5-10-5ZM2 12.5l10 5 10-5M2 17l10 5 10-5",
  sack: "M8 3h8l-1.5 3c3 1.5 4.5 4.5 4.5 8v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5c0-3.5 1.5-6.5 4.5-8L8 3Zm1.5 3h5",
  beam: "M4 4h16M4 20h16M12 4v16M8 4v2.5M16 4v2.5M8 20v-2.5M16 20v-2.5",
  screw: "M7 3h10M12 3v18M9 7l6 2M9 11l6 2M9 15l6 2",
  droplet: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z",
  brush: "M4 4h13v5H4zM17 6.5h3v5h-8v3M11 14.5h2V21h-2z",
  roof: "M2 12 12 4l10 8M5 10v10h14V10M10 20v-5h4v5",
  wrench: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z",
  tag: "M3 12V4h8l10 10-8 8L3 12Zm4.5-4.5h.01",
  sparkle: "M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8L11 4ZM19 3v4M17 5h4M19 17v4M17 19h4",
  pencil: "M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4",
  // The tablet's tabs and buttons.
  listcheck: "M3 6l2 2 3-3M3 13l2 2 3-3M11 7h10M11 14h10M11 20h10M4 20h2",
  truck: "M2 6h12v10H2zM14 10h4l3 3v3h-7M6 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM17 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
  plus: "M12 5v14M5 12h14",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v6M12 7.5h.01",
  check: "M5 12.5l4.5 4.5L19 7",
  close: "M6 6l12 12M18 6 6 18",
  back: "M15 18l-6-6 6-6",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
