import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Makes the PNG icons phones need from the SVG logo: `npm run icons`.
// Output goes next to the logo in assets/icons/ and is committed.
const navy = '#121f5c' // the logo's tile colour, so padding and corners blend in

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: navy } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: navy } },
  },
  images: ['../assets/icons/icon.svg'],
})
