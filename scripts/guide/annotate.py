"""Draw numbered red arrows, boxes and labels on a guide screenshot, so staff see what to click.

    python3 -I scripts/guide/annotate.py docs/guide/shots/<name>.json

The JSON (kept in git so pictures can be redone after a screen changes):
{
  "in":  "docs/guide/img/raw/stock-movement.png",     # from shot.sh
  "out": "docs/guide/img/stock-movement.png",
  "crop": [x1, y1, x2, y2],                            # optional, in pixels of "in"
  "hide": [[x1, y1, x2, y2]],                          # optional: blurred (address, TIN, anything private)
  "marks": [
    {"n": 1, "box": [x1, y1, x2, y2], "text": "Type part of the item name here", "label": [x, y]},
    {"n": 2, "at": [x, y], "text": "Click the item", "label": [x, y]}
  ]
}
Coordinates are pixels of the raw screenshot (before crop). "box" draws a red frame, "at" an arrow tip;
"label" is where the numbered note sits (an arrow joins it to the box or point). Needs Pillow.
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

RED = (220, 38, 38)
WHITE = (255, 255, 255)
INK = (20, 20, 20)
MAX_WIDTH = 1600


def font(size):
    for path in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc",
                 "C:/Windows/Fonts/arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def arrow(d, start, end, width):
    """Red arrow with a white edge, so it shows on the black grids too."""
    ang = math.atan2(end[1] - start[1], end[0] - start[0])
    size = width * 4
    left = (end[0] - size * math.cos(ang - 0.45), end[1] - size * math.sin(ang - 0.45))
    right = (end[0] - size * math.cos(ang + 0.45), end[1] - size * math.sin(ang + 0.45))
    d.line([start, end], fill=WHITE, width=width + 4)
    d.polygon([end, left, right], fill=RED, outline=WHITE, width=2)
    d.line([start, end], fill=RED, width=width)
    d.polygon([end, left, right], fill=RED)


def nearest_edge(box, p):
    x1, y1, x2, y2 = box
    return (min(max(p[0], x1), x2), min(max(p[1], y1), y2))


def note(d, pos, n, text, scale):
    f = font(int(22 * scale))
    r = int(18 * scale)
    pad = int(8 * scale)
    tw, th = d.textbbox((0, 0), text, font=f)[2:]
    x, y = pos
    w = 2 * r + pad * 3 + tw
    h = max(2 * r, th) + pad * 2
    d.rounded_rectangle([x, y, x + w, y + h], radius=int(10 * scale), fill=WHITE, outline=RED, width=max(2, int(3 * scale)))
    cx, cy = x + pad + r, y + h // 2
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=RED)
    nf = font(int(22 * scale))
    d.text((cx, cy), str(n), font=nf, fill=WHITE, anchor="mm")
    d.text((cx + r + pad, cy), text, font=f, fill=INK, anchor="lm")
    return (x, y, x + w, y + h)


def main(spec_path):
    spec = json.loads(Path(spec_path).read_text())
    img = Image.open(spec["in"]).convert("RGB")
    for x1, y1, x2, y2 in spec.get("hide", []):
        region = img.crop((x1, y1, x2, y2)).filter(ImageFilter.GaussianBlur(14))
        img.paste(region, (x1, y1))
    ox, oy = 0, 0
    if "crop" in spec:
        ox, oy = spec["crop"][0], spec["crop"][1]
        img = img.crop(tuple(spec["crop"]))
    d = ImageDraw.Draw(img)
    scale = max(1.0, img.width / 1400)
    width = max(3, int(4 * scale))
    for m in spec.get("marks", []):
        shift = lambda p: (p[0] - ox, p[1] - oy)
        target = None
        if "box" in m:
            b = m["box"]
            box = (b[0] - ox, b[1] - oy, b[2] - ox, b[3] - oy)
            d.rounded_rectangle(box, radius=int(8 * scale), outline=RED, width=width)
        if "label" in m:
            lb = note(d, shift(m["label"]), m["n"], m["text"], scale)
            mid = ((lb[0] + lb[2]) / 2, (lb[1] + lb[3]) / 2)
            if "at" in m:
                target = shift(m["at"])
            elif "box" in m:
                target = nearest_edge(box, mid)
            if target:
                start = nearest_edge(lb, target)
                arrow(d, start, target, width)
    if img.width > MAX_WIDTH:
        img = img.resize((MAX_WIDTH, round(img.height * MAX_WIDTH / img.width)), Image.LANCZOS)
    Path(spec["out"]).parent.mkdir(parents=True, exist_ok=True)
    img.save(spec["out"], optimize=True)
    print(spec["out"])


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
