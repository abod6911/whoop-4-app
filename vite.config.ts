import react from '@vitejs/plugin-react'
import { cloudflare } from '@cloudflare/vite-plugin'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig(({ command }) => {
  const enableCloudflarePlugin =
    command === 'serve' || process.env.CLOUDFLARE_VITE_FORCE_BUILD_OUTPUT === 'true'

  return {
    plugins: [
      react(),
      ...(enableCloudflarePlugin ? [cloudflare()] : []),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['**/*'],
        manifest: {
          name: 'WHOOP // 4.0',
          short_name: 'WHOOP',
          description: 'Official WHOOP 4.0 Local Web App. 1:1 Experience for Day Strain, Recovery, Sleep Performance, and BLE Lab.',
          theme_color: '#000000',
          background_color: '#0A0C0F',
          display: 'standalone',
          orientation: 'portrait',
          icons: [
            {
              src: 'favicon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,ttf}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/assets\//, /^\/sw\.js$/],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
    ],
    base: '/',
  }
})
