import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Web-ready fonts, graphics and icons live in the repo-level assets/ folder
  // and are served from the site root (e.g. /icons/icon.svg).
  publicDir: '../assets',
})
