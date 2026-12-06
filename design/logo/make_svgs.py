"""Write the logo SVGs from the detected dots.

usage: python make_svgs.py <dots.json> <icon.svg> <logo.svg>
icon.svg: black dots on a white rounded tile (app icon source).
logo.svg: dots only, black in light mode and white in dark mode (header, browser tab).
"""
import json
import sys

dots, icon_out, logo_out = sys.argv[1:4]
circles = json.load(open(dots))

xs0 = min(x - r for x, y, r in circles)
xs1 = max(x + r for x, y, r in circles)
ys0 = min(y - r for x, y, r in circles)
ys1 = max(y + r for x, y, r in circles)
w, h = xs1 - xs0, ys1 - ys0


def fmt(v):
    s = f'{v:.1f}'
    return s[:-2] if s.endswith('.0') else s


def body(dx, dy):
    return ''.join(f'<circle cx="{fmt(x + dx)}" cy="{fmt(y + dy)}" r="{fmt(r)}"/>' for x, y, r in circles)


# Tile: square, drawing centred with ~11% padding each side.
side = round(max(w, h) / 0.78)
dx, dy = side / 2 - (xs0 + w / 2), side / 2 - (ys0 + h / 2)
rx = round(side * 0.22)
icon = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {side} {side}">'
    f'<rect width="{side}" height="{side}" rx="{rx}" fill="#fff"/>'
    f'<g fill="#000">{body(dx, dy)}</g></svg>\n'
)

# Logo: tight square box around the drawing, no background, follows light/dark mode.
lside = round(max(w, h) * 1.02)
ldx, ldy = lside / 2 - (xs0 + w / 2), lside / 2 - (ys0 + h / 2)
logo = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {lside} {lside}">'
    '<style>g{fill:#000}@media (prefers-color-scheme:dark){g{fill:#fff}}</style>'
    f'<g>{body(ldx, ldy)}</g></svg>\n'
)

open(icon_out, 'w', newline='\n').write(icon)
open(logo_out, 'w', newline='\n').write(logo)
print(f'{len(circles)} dots; icon.svg {len(icon) // 1024} KB, logo.svg {len(logo) // 1024} KB')
