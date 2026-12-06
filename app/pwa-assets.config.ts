import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Makes the PNG icons phones need from the SVG logo: `npm run icons`.
// Output goes next to the logo in assets/icons/ and is committed.
const tile = '#ffffff' // the logo's tile colour, so padding and corners blend in

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    // The logo SVG already has its own margin, so only a little extra padding here.
    maskable: { ...minimal2023Preset.maskable, padding: 0.1, resizeOptions: { background: tile } },
    apple: { ...minimal2023Preset.apple, padding: 0.05, resizeOptions: { background: tile } },
  },
  images: ['../assets/icons/icon.svg'],
})
