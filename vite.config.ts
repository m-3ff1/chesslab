import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

// base: './' makes every asset, worker and WASM URL relative to index.html.
// Combined with hash routing this works unchanged at a user-site root
// (user.github.io/) and under a project subpath (user.github.io/chesslab/).
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 900,
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/*.png', 'pieces/**/*.svg'],
      manifest: {
        name: 'ChessLab',
        short_name: 'ChessLab',
        description: 'Local-first chess analysis, training and repertoire study.',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#eef0ec',
        theme_color: '#27322c',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app shell, the lite single-threaded engine (1.8 MB) and the
        // opening index are precached. Puzzle packs and the multi-threaded
        // engine are cached on first use only.
        globPatterns: ['**/*.{js,css,html,woff2,svg,png}', 'data/openings.json', 'engine/stockfish-19-lite-single.*', 'puzzles/manifest.json'],
        globIgnores: ['engine/stockfish-19-lite.*', 'puzzles/pack-*.json', '**/*.map'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/puzzles/pack-') || url.pathname.includes('/engine/'),
            handler: 'CacheFirst',
            options: { cacheName: 'chesslab-large-assets', expiration: { maxEntries: 40 } },
          },
        ],
      },
    }),
  ],
});
