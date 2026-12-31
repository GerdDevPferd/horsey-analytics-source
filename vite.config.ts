import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// pdf.js braucht zur Laufzeit Zusatzdateien (WASM-Decoder für JBIG2/JPEG 2000 in gescannten Büchern,
// Standardschriften, CMaps, ICC). Sie werden unter /pdfjs/ ausgeliefert (dev) bzw. mitgebaut (build).
function pdfjsDateien(): Plugin {
  const quelle = path.resolve('node_modules/pdfjs-dist');
  const ordner = ['wasm', 'standard_fonts', 'cmaps', 'iccs'];
  return {
    name: 'pdfjs-dateien',
    configureServer(server) {
      server.middlewares.use('/pdfjs/', (req, res, next) => {
        const p = path.join(quelle, decodeURIComponent((req.url ?? '').split('?')[0]));
        if (!ordner.some((o) => p.startsWith(path.join(quelle, o) + path.sep)) || !fs.existsSync(p) || !fs.statSync(p).isFile()) return next();
        res.setHeader('Content-Type', p.endsWith('.wasm') ? 'application/wasm' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        fs.createReadStream(p).pipe(res);
      });
    },
    generateBundle() {
      for (const o of ordner)
        for (const f of fs.readdirSync(path.join(quelle, o)))
          if (fs.statSync(path.join(quelle, o, f)).isFile()) this.emitFile({ type: 'asset', fileName: `pdfjs/${o}/${f}`, source: fs.readFileSync(path.join(quelle, o, f)) });
    },
  };
}

// Stockfish mit mehreren Threads braucht "cross-origin isolation".
// Cloudflare Pages setzt die Header über public/_headers, hier für dev/preview.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  base: './',
  // Stand der App (für Feedback und Fehlerberichte)
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  build: {
    // Die ONNX-Runtime (Maia) startet ihre Threads mit ihrer eigenen Datei. Läge der kleine Helfer von Rolldown in
    // index.js, lüde jeder Thread die ganze App mit, bräche an „document“ ab, und Maia antwortete nie.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'rolldown-runtime', test: /rolldown[\\/]runtime/ }] } } },
  },
  server: { headers: isolation },
  preview: { headers: isolation },
  plugins: [
    svelte(),
    pdfjsDateien(),
    VitePWA({
      // nicht 'autoUpdate': das lädt die Seite mitten in laufenden Prozessen neu (lib/neuladen.svelte.ts)
      registerType: 'prompt',
      includeAssets: ['icons/*.svg', 'engine/*.js'],
      manifest: {
        name: 'Horsey Analytics',
        short_name: 'Horsey',
        description: 'Find the gaps in your opening repertoire from your own games and train them',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        // eigene Kopfzeile statt der Windows-Titelleiste (kein doppelter Name/Logo)
        display_override: ['window-controls-overlay', 'standalone'],
        background_color: '#f7f7f5',
        theme_color: '#f7f7f5',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,wasm}'],
        // ONNX-Runtime für Maia 3 (15 MB) nur bei Bedarf laden, nicht vorab für alle
        // Stockfish gibt es zweimal (mit/ohne Threads), gebraucht wird nur eine: erst beim ersten Start laden und dann behalten
        globIgnores: ['**/ort-wasm*.wasm', '**/engine/*.wasm', '**/pdf-*.js', '**/pdf.min*', '**/pdf.worker*', 'pdfjs/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === self.location.origin && /\/engine\/[^/]+\.wasm$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'stockfish', expiration: { maxEntries: 4 } },
          },
          {
            // PDF-Leser (Trainer › Bücher): pdf.js erst beim ersten Öffnen eines Buchs laden
            urlPattern: ({ url }) => url.origin === self.location.origin && /\/assets\/pdf[-.]/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'pdfjs', expiration: { maxEntries: 6 } },
          },
          {
            // Woodpecker-Sammlungen: erst bei Bedarf laden, dann offline verfügbar
            urlPattern: ({ url }) => url.origin === self.location.origin && /\/puzzles\/[^/]+\.json$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'puzzles', expiration: { maxEntries: 120 } },
          },
        ],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        // eigene Seiten (Google-Branding): nicht auf die App umleiten
        navigateFallbackDenylist: [/^\/rulesheets\//, /^\/(privacy|terms|google[0-9a-f]+)\.html$/],
      },
    }),
  ],
});
