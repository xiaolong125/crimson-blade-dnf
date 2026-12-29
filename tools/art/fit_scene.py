# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow"]
# ///
"""Shrink a generated scene to a 480x270 game plate.

Usage: uv run tools/art/fit_scene.py IN.png public/assets/scene/NAME.png [PREVIEW.png]
The optional preview shows two tiles side by side, which is where a bad seam becomes visible.
"""
import sys
from PIL import Image, ImageChops, ImageOps, ImageStat

SIZE = (480, 270)
FLOOR = 172  # first row below the wall; pillars and banners above it already line up
REACH = 40  # how far from the left edge the floor may be patched
COLORS = 64  # flattens the shades that shrinking invents, so the plate stays crisp and small


def column_gap(img, a, b):
    """Mean colour difference between two pixel columns."""
    h = img.height
    diff = ImageChops.difference(img.crop((a, 0, a + 1, h)), img.crop((b, 0, b + 1, h)))
    return sum(ImageStat.Stat(diff).mean) / 3


def join_floor(img):
    """Continue the right edge of the floor into the left one.

    Floor cracks and debris rarely line up across the tile edge. Mirroring the right edge makes them meet, and
    switching back to the original along the path where both look alike hides the patch without blurring pixels.
    """
    w, h = img.size
    px = img.load()
    strip = [[px[w - 1 - x, y] for x in range(REACH)] for y in range(FLOOR, h)]
    cost = [[sum(abs(a - b) for a, b in zip(row[x], px[x, FLOOR + i])) for x in range(REACH)] for i, row in enumerate(strip)]
    for i in range(1, len(cost)):
        for x in range(REACH):
            cost[i][x] += min(cost[i - 1][max(0, x - 1):x + 2])
    x = min(range(REACH), key=cost[-1].__getitem__)
    for i in range(len(cost) - 1, -1, -1):
        if i < len(cost) - 1:
            x = min(range(max(0, x - 1), min(REACH, x + 2)), key=cost[i].__getitem__)
        for k in range(x + 1):
            px[k, FLOOR + i] = strip[i][k]


src, out, *preview = sys.argv[1:]
img = ImageOps.fit(Image.open(src).convert("RGB"), SIZE, Image.Resampling.BOX)
join_floor(img)
img = img.quantize(COLORS, dither=Image.Dither.NONE)
img.save(out, optimize=True)  # stored with its palette: about a third of the RGB size
img = img.convert("RGB")

w = img.width
usual = sorted(column_gap(img, x, x + 1) for x in range(w - 1))
print(f"{out}: seam {column_gap(img, w - 1, 0):.1f}, neighbouring columns: median {usual[w // 2]:.1f}, p95 {usual[int(w * 0.95)]:.1f}")
if preview:
    sheet = Image.new("RGB", (w * 2, img.height))
    sheet.paste(img, (0, 0))
    sheet.paste(img, (w, 0))
    sheet.resize((w * 4, img.height * 2), Image.Resampling.NEAREST).save(preview[0])
