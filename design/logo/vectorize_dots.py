"""Find the dots in a black-on-white dot image and write them as SVG circles.

usage: python vectorize_dots.py <image> <out.json>
Writes [[x, y, r], ...] in image pixels.
"""
import json
import sys

import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
img = Image.open(src).convert('L')
W, H = img.size
mask_img = img.point(lambda v: 255 if v < 128 else 0)  # dots white
mask = np.array(mask_img) > 0

# Approximate distance transform by repeated erosion, alternating square and cross
# (octagonal distance, close enough to Euclidean for picking centres).
dt = np.zeros((H, W), np.float32)
cur = mask_img
cross = None
for k in range(1, 60):
    if k % 2:
        cur = cur.filter(ImageFilter.MinFilter(3))
    else:
        a = np.array(cur) > 0
        b = a.copy()
        b[1:, :] &= a[:-1, :]
        b[:-1, :] &= a[1:, :]
        b[:, 1:] &= a[:, :-1]
        b[:, :-1] &= a[:, 1:]
        cur = Image.fromarray((b * 255).astype(np.uint8))
    arr = np.array(cur) > 0
    if not arr.any():
        break
    dt += arr

# Candidate centres: local maxima of the distance map.
dt_img = Image.fromarray(np.clip(dt, 0, 255).astype(np.uint8))
mx = np.array(dt_img.filter(ImageFilter.MaxFilter(5))).astype(np.float32)
ys, xs = np.nonzero((dt == mx) & (dt >= 3))
vals = dt[ys, xs]
order = np.argsort(-vals, kind='stable')
ys, xs, vals = ys[order], xs[order], vals[order]

# Non-maximum suppression: keep a peak only if no stronger kept peak is close.
kept = []
grid = {}
cell = 24
for y, x, v in zip(ys, xs, vals):
    gx, gy = x // cell, y // cell
    clash = False
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for (ky, kx, kv) in grid.get((gx + dx, gy + dy), ()):
                if (ky - y) ** 2 + (kx - x) ** 2 < (0.6 * kv) ** 2:
                    clash = True
                    break
            if clash:
                break
        if clash:
            break
    if not clash:
        kept.append((y, x, v))
        grid.setdefault((gx, gy), []).append((y, x, v))

# Radius: median distance to the dot's edge along 24 directions (robust to touching neighbours).
angles = np.linspace(0, 2 * np.pi, 24, endpoint=False)
steps = np.arange(0, 40, 0.5)
circles = []
for y, x, v in kept:
    py = y + np.outer(np.sin(angles), steps)
    px = x + np.outer(np.cos(angles), steps)
    iy = np.clip(np.round(py).astype(int), 0, H - 1)
    ix = np.clip(np.round(px).astype(int), 0, W - 1)
    inside = mask[iy, ix]
    # first step outside along each ray
    edge = np.argmax(~inside, axis=1).astype(np.float32) * 0.5
    edge[inside.all(axis=1)] = steps[-1]
    r = min(float(np.percentile(edge, 25)), float(v) * 1.1 + 1)
    # refine the centre with the centroid of the disc
    yy, xx = np.mgrid[max(0, y - int(r) - 1):min(H, y + int(r) + 2), max(0, x - int(r) - 1):min(W, x + int(r) + 2)]
    disc = ((yy - y) ** 2 + (xx - x) ** 2 <= r * r) & mask[yy, xx]
    cy, cx = (yy[disc].mean(), xx[disc].mean()) if disc.any() else (y, x)
    circles.append([round(float(cx), 1), round(float(cy), 1), round(r - 0.25, 1)])

json.dump(circles, open(out, 'w'))
rs = np.array([c[2] for c in circles])
print(f'{len(circles)} dots, radius min {rs.min()} median {np.median(rs)} max {rs.max()}')
