# Graphic design

Plain and readable on a phone in a busy lab: black and white, gray structure, one blue accent.

## Colour
Defined in `app/src/theme.ts`. Light and dark mode follow the device.

| Role | Light mode | Dark mode |
|---|---|---|
| Background | white | black |
| Text | black | white |
| Structural UI (borders, cards, inputs, dividers, neutral badges) | Mantine gray | Mantine dark gray (`dark` scale) |
| Accent (buttons, links, active navigation, selection) | Mantine `blue`, shade 8 | Mantine `blue`, shade 8 |

Shade 8 (`#1971c2`) keeps white text on blue buttons readable (WCAG AA). No other brand colours: the logo is black and white too.

Functional colours stay standard so they're recognised at a glance:

| Meaning | Colour |
|---|---|
| Printer OK / resolved | green |
| Degraded / open issue | orange |
| Down / error | red |
| Maintenance | gray |
| Entry: Note / Tried / Result / Fix | gray / blue / violet / green |
| Entry: AI suggestion | cyan, always labelled "AI suggestion" |

Status is never shown by colour alone: always add a word or icon.

## Type
- **Roboto**, self-hosted from the `@fontsource/roboto` npm package (weights 300, 400, 500, 700), so no request goes to Google.
- Body text: Roboto Light (300), at least 16 px on phones. Light text needs size and contrast: don't use it below 14 px or on light-blue backgrounds; use Regular (400) for small labels.
- Headings, bold text and active navigation: Roboto Medium (500). Bold (700) only for large numbers or emphasis.

## Components and spacing
- Mantine components only; icons from Tabler (`@tabler/icons-react`, stroke 1.6).
- Touch targets at least 44 px. Default radius `md`.
- Content max width 640 px for reading pages; lists and calendars may go wider.

## Assets
- Logo: a filament spool drawn in black dots (owner's choice, 2026-12-06). The original image is `design/logo/source.jpg`; `design/logo/vectorize_dots.py` finds its dots and `design/logo/make_svgs.py` writes them as SVG circles (about 1,450 dots), so the logo stays sharp at any size.
  - `assets/icons/logo.svg`: dots only, black in light mode and white in dark mode. Used in the header and as the browser-tab icon.
  - `assets/icons/icon.svg`: black dots on a white rounded tile. Source of the app icons.
  - The PNG app icons next to them (home screen, Android, iPhone, `favicon.ico`) are made from `icon.svg` with `npm run icons` in `app/`: rerun after changing the logo.
  - Below about 32 px the dots blur into a gray spool shape; fine for a favicon, but don't use the logo smaller than that in the UI.
- Put only web-ready files in `assets/` (SVG, WebP, WOFF2, and the generated PNG app icons, which phones require); keep large design source files elsewhere.
