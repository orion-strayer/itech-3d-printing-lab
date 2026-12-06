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

Shade 8 (`#1971c2`) keeps white text on blue buttons readable (WCAG AA). No other brand colours: the navy logo tile is the only exception.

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
- Logo / app icon: `assets/icons/icon.svg` (navy tile, printer frame, light-blue filament). The PNG app icons next to it (home screen, Android, iPhone) are made from it with `npm run icons` in `app/`: rerun after changing the logo.
- Put only web-ready files in `assets/` (SVG, WebP, WOFF2, and the generated PNG app icons, which phones require); keep large design source files elsewhere.
