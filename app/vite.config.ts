import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Installable app: manifest + a service worker that caches only the app itself
    // (HTML, JS, CSS, fonts, icons). Data always comes fresh from Supabase.
    VitePWA({
      registerType: 'prompt', // ask before reloading, so nobody loses a half-typed report
      injectRegister: false, // registered in components/UpdatePrompt.tsx
      // Vercel previews sit behind a login: send the cookie with the manifest request.
      useCredentials: true,
      manifest: {
        name: 'ITECH 3D Printing Lab',
        short_name: '3D Lab',
        description: 'Printer troubleshooting log, bookings and guides for the ITECH 3D Printing Lab.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          { src: '/icons/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Roboto ships every subset; cache only Latin ones (the rest load on demand).
        globIgnores: ['**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese,math,symbols}-*.woff2'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  // Web-ready fonts, graphics and icons live in the repo-level assets/ folder
  // and are served from the site root (e.g. /icons/icon.svg).
  publicDir: '../assets',
})
