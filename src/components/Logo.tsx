/**
 * Big A Lumber and Hardware logo, inline (no image request, so the strict CSP stays as is).
 * The same drawing as assets/logo-mark.svg and assets/logo-badge.svg; colors from tokens.css.
 */

function MarkShapes() {
  return (
    <>
      <path d="M100 22 L152 50 V112 H48 V50 Z" fill="var(--brand-red)" stroke="var(--brand-red)" strokeWidth="6" strokeLinejoin="round" />
      <g fill="var(--brand-white)" transform="translate(100 68) scale(0.82) translate(-100 -68)">
        <g transform="rotate(45 100 64)">
          <rect x="96" y="48" width="8" height="40" rx="3" />
          <rect x="80" y="36" width="40" height="13" rx="3" />
        </g>
        <g transform="rotate(-45 100 64)">
          <rect x="96" y="50" width="8" height="38" rx="4" />
          <path d="M100 26 a13 13 0 1 1 -0.01 0 Z M95.5 22 h9 v13 h-9 Z" fillRule="evenodd" />
        </g>
      </g>
      <path d="M18 134 L100 84 L182 134 V154 L100 104 L18 154 Z" fill="var(--brand-blue)" stroke="var(--brand-blue)" strokeWidth="4" strokeLinejoin="round" />
      <path d="M88 150 V128 a12 12 0 0 1 24 0 V150 Z" fill="var(--brand-red)" />
      <path d="M100 118 V150 M88 136 H112" stroke="var(--brand-white)" strokeWidth="3" />
    </>
  );
}

/** Small mark (house + tools) in a white disc: top bar, small places. */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <circle cx="100" cy="100" r="100" fill="var(--brand-white)" />
      <g transform="translate(14 10) scale(0.86)">
        <MarkShapes />
      </g>
    </svg>
  );
}

const BADGE_FONT = "'Arial Black', 'Helvetica Neue', Arial, sans-serif";

/** Full round badge with the store name: About/Settings, large places. */
export function LogoBadge({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Big A Lumber and Hardware, est. 2019">
      <defs>
        <path id="badge-arc" d="M120.2 391.8 A192 192 0 1 1 391.8 391.8" />
      </defs>
      <circle cx="256" cy="256" r="252" fill="var(--brand-blue-bright)" />
      <circle cx="256" cy="256" r="240" fill="var(--brand-white)" />
      <circle cx="256" cy="256" r="232" fill="var(--brand-blue)" />
      <circle cx="256" cy="256" r="148" fill="var(--brand-white)" />
      <text fontFamily={BADGE_FONT} fontWeight="900" fontSize="42" letterSpacing="2" fill="var(--brand-white)">
        <textPath href="#badge-arc" startOffset="50%" textAnchor="middle">
          BIG A LUMBER AND HARDWARE
        </textPath>
      </text>
      <text x="256" y="452" textAnchor="middle" fontFamily={BADGE_FONT} fontWeight="900" fontSize="26" letterSpacing="2" fill="var(--brand-white)">
        EST. 2019
      </text>
      <g transform="translate(116 132) scale(1.4)">
        <MarkShapes />
      </g>
    </svg>
  );
}
