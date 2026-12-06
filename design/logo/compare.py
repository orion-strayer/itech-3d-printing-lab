"""Draw the circles and compare with the original: overlap score and a diff picture.

usage: python compare.py <image> <dots.json> <diff.png>
Diff colours: black = both, red = only in the original, blue = only in the circles.
"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw

src, dots, diff_out = sys.argv[1:4]
orig = np.array(Image.open(src).convert('L')) < 128
H, W = orig.shape
circles = json.load(open(dots))
canvas = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(canvas)
for x, y, r in circles:
    d.ellipse([x - r, y - r, x + r, y + r], fill=255)
mine = np.array(canvas) > 0
inter, union = (orig & mine).sum(), (orig | mine).sum()
print(f'IoU {inter / union:.3f}  missed {(orig & ~mine).sum() / orig.sum():.3%}  extra {(mine & ~orig).sum() / orig.sum():.3%}')
big = [c for c in circles if c[2] > 17]
print(f'{len(big)} circles with r > 17:', big[:10])
rgb = np.full((H, W, 3), 255, np.uint8)
rgb[orig & mine] = (0, 0, 0)
rgb[orig & ~mine] = (230, 30, 30)
rgb[mine & ~orig] = (30, 90, 230)
Image.fromarray(rgb).resize((1000, 1000), Image.LANCZOS).save(diff_out)
