import { createTheme, type CSSVariablesResolver } from '@mantine/core'

// Colours and type are documented in context/graphic_design.md.
// Light: white background, black text, gray structure, blue accent.
// Dark: black background, white text, dark-gray structure, blue accent.

export const theme = createTheme({
  primaryColor: 'blue',
  // Shade 8 keeps white text on blue buttons readable (WCAG AA) in both modes.
  primaryShade: { light: 8, dark: 8 },
  defaultRadius: 'md',
  fontFamily: 'Roboto, system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
  headings: {
    fontFamily: 'Roboto, system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
    fontWeight: '500',
  },
})

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    '--mantine-color-body': '#ffffff',
    '--mantine-color-text': '#000000',
  },
  dark: {
    '--mantine-color-body': '#000000',
    '--mantine-color-text': '#ffffff',
  },
})
