# Graphic design

Calm, airy and readable on a phone in a busy lab: blues, grays and white.

## Colour
Defined in `app/src/theme.ts`. Light and dark mode follow the device.

| Name | Hex | Use |
|---|---|---|
| Navy | `#121f5c` | Logo background, headings accents, browser theme colour |
| Blue | `#5b81bd` | Highlights, links in dark mode, illustrations |
| Light blue | `#a8bbd5` | Soft backgrounds, selected states, filament in the logo |
| Off-white | `#f3f4f7` | Page background (light mode) |
| Warm gray | `#c8c3c1` | Neutral badges (e.g. Maintenance), dividers on white |

Mantine colour `lab` is a 10-shade scale from light blue to navy built around these; it is the primary colour. Buttons use shade 7 (`#2c4a8a`) in light mode and shade 6 in dark mode so white text stays readable (WCAG AA). `stone` is the warm-gray scale. Dark mode uses navy-tinted darks (`dark` scale) instead of neutral black.

Functional colours stay standard so they're recognised at a glance:

| Meaning | Colour |
|---|---|
| Printer OK / resolved | green |
| Degraded / open issue | orange |
| Down / error | red |
| Maintenance | stone |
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
- Logo / app icon: `assets/icons/icon.svg` (navy tile, printer frame, light-blue filament).
- Put only web-ready files in `assets/` (SVG, WebP, WOFF2); keep large design source files elsewhere.
