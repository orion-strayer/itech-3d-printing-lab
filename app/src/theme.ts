import { createTheme, type CSSVariablesResolver, type MantineColorsTuple } from '@mantine/core'

// Colours and type are documented in context/graphic_design.md.
// Palette: navy #121f5c, blue #5b81bd, light blue #a8bbd5, off-white #f3f4f7, warm gray #c8c3c1.

const lab: MantineColorsTuple = [
  '#eef2f9',
  '#dbe3f1',
  '#c2d0e6',
  '#a8bbd5', // light blue
  '#7f9bc9',
  '#5b81bd', // blue
  '#3f62a3',
  '#2c4a8a',
  '#1d3473',
  '#121f5c', // navy
]

const stone: MantineColorsTuple = [
  '#f7f6f6',
  '#ecebea',
  '#e0dddc',
  '#d4d0ce',
  '#c8c3c1', // warm gray
  '#aea8a6',
  '#938d8b',
  '#787270',
  '#5e5957',
  '#44403e',
]

// Dark mode: navy-tinted darks instead of Mantine's neutral grays.
const dark: MantineColorsTuple = [
  '#c9d1e3',
  '#a7b2c9',
  '#7c88a3',
  '#5a6683',
  '#3a4563',
  '#2a3452',
  '#1e2742',
  '#161e35',
  '#11182b',
  '#0c1222',
]

export const theme = createTheme({
  primaryColor: 'lab',
  primaryShade: { light: 7, dark: 6 },
  colors: { lab, stone, dark },
  defaultRadius: 'md',
  fontFamily: 'Roboto, system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
  headings: {
    fontFamily: 'Roboto, system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
    fontWeight: '500',
  },
})

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: { '--mantine-color-body': '#f3f4f7' },
  dark: {},
})
