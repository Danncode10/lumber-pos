import qrcode from "qrcode-generator";

type Factory = (type: 0, level: "L" | "M" | "Q" | "H") => {
  addData: (data: string) => void;
  make: () => void;
  getModuleCount: () => number;
  isDark: (row: number, col: number) => boolean;
};

/**
 * A QR code of `text` drawn as SVG squares (no HTML strings). Staff point a tablet's camera at it instead of typing an
 * address (owner, 2026-12-18: numbers are hard to remember).
 */
export function QrCode({ text, size = 160, label }: { text: string; size?: number; label: string }) {
  const qr = (qrcode as unknown as Factory)(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 2;
  const cells: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) cells.push(`M${c + quiet} ${r + quiet}h1v1h-1z`);
    }
  }
  const box = n + quiet * 2;
  return (
    <svg className="qr" role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${box} ${box}`} shapeRendering="crispEdges">
      <rect width={box} height={box} fill="#fff" />
      <path d={cells.join("")} fill="#000" />
    </svg>
  );
}
