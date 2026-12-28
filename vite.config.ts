import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
const base = '/midipad/'
export default defineConfig({
  base,
  // Discover worker-only dependencies before a recording can be lost to a dev reload.
  optimizeDeps: { include: ['@spotify/basic-pitch', '@tensorflow/tfjs', 'midi-file'] },
  worker: { format: 'es' },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        id: base,
        scope: base,
        start_url: base,
        name: 'MidiPad',
        short_name: 'MidiPad',
        description: '오프라인에서도 작동하는 피아노 롤 MIDI 편집기',
        display: 'standalone',
        background_color: '#14161b',
        theme_color: '#191b21',
        lang: 'ko',
        categories: ['music', 'productivity'],
        icons: [
          ...[192, 512].map((size) => ({
            src: base + 'icon-' + size + '.png',
            sizes: size + 'x' + size,
            type: 'image/png',
          })),
          { src: base + 'maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,json,bin,txt}'],
        globIgnores: ['**/polyphony.worker-*.js', '**/model-*.json', '**/group1-shard1of1-*.bin'],
        // Only the explicit installer fetches these files from the network.
        runtimeCaching: [
          {
            urlPattern: ({ url, request }) =>
              url.origin === self.location.origin &&
              /^\/midipad\/assets\/(polyphony\.worker-|model-.*\.json$|group1-shard1of1-)/.test(
                url.pathname,
              ) &&
              !request.headers.has('X-MidiPad-Install'),
            handler: 'CacheOnly',
            options: { cacheName: 'midipad-audio-ai' },
          },
        ],
        navigateFallback: base + 'index.html',
        navigateFallbackAllowlist: [new RegExp('^' + base)],
      },
    }),
  ],
})
