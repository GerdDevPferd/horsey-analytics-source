// Rauchtest der gebauten App (vorher: npm run build): öffnet jeden Reiter am PC und am Handy und meldet
// Seitenfehler, leere Ansichten und Seiten, die breiter als der Bildschirm sind. Braucht Playwright mit Chromium.
import { createRequire } from 'node:module';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const ZIELE = [
  'start', 'trainer/wiederholen', 'trainer/kritisch', 'trainer/fallen', 'trainer/taktik', 'trainer/blunder', 'trainer/besser', 'trainer/woodpecker',
  'trainer/buch', 'trainer/endspiele', 'trainer/spielen', 'trainer/plan', 'editor', 'positions', 'generator', 'suche', 'merger', 'derive', 'opponent',
  ...['partien', 'neu', 'verlauf', 'bew', 'fehler', 'stell', 'vol', 'prog', 'stats', 'check'].map((t) => `games/tab-${t}`), 'analysis', 'export', 'settings', 'hilfe', 'feedback', 'log',
];
const PGN = '[Event "Weiß"]\n[Orientation "white"]\n\n1. e4 e5 (1... c5 2. Nf3 d6 3. d4) (1... a6 2. d4) 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *\n';
const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'error' });
const url = 'http://localhost:4179/';
const browser = await chromium.launch({ channel: process.env.RAUCHTEST_BROWSER || undefined });
const fehler = [];

async function geraet(name, optionen) {
  const ctx = await browser.newContext({ ...optionen, locale: 'de-DE', serviceWorkers: 'block' });
  await ctx.addInitScript(() => localStorage.setItem('handy-hinweis', '1'));
  // fremde Dienste sperren: der Test darf nichts abfragen
  await ctx.route((u) => u.origin !== new URL(url).origin && u.protocol.startsWith('http'), (r) => r.abort());
  const page = await ctx.newPage();
  let ziel = '';
  page.on('pageerror', (e) => fehler.push(`${name} #${ziel}: ${e.message}`));
  await page.goto(url);
  // Repertoire im Browser-Speicher anlegen und alle Profile einschalten, damit jeder Reiter Inhalt hat
  await page.evaluate(async (pgn) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Repertoires', { create: true });
    const w = await (await dir.getFileHandle('Weiß.pgn', { create: true })).createWritable();
    await w.write(pgn);
    await w.close();
    await new Promise((ok, nein) => {
      const r = indexedDB.open('horsey-analytics');
      r.onerror = nein;
      r.onsuccess = () => {
        const tx = r.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put('Repertoires', 'repertoire-intern');
        tx.oncomplete = () => (r.result.close(), ok());
        tx.onerror = nein;
      };
    });
  }, PGN);
  await page.evaluate(() => (localStorage.setItem('ansicht-profile', '["alles"]'), localStorage.setItem('willkommen', '1')));
  await page.reload();
  for (ziel of ZIELE) {
    await page.evaluate((h) => (location.hash = h), ziel);
    await page.waitForTimeout(350);
    const { text, breit, kein } = await page.evaluate(() => ({ kein: /Load PGN files|PGN-Dateien laden/.test(document.querySelector('main')?.innerText ?? ''), text: document.querySelector('main')?.innerText.trim().length ?? 0, breit: document.documentElement.scrollWidth - innerWidth }));
    if (kein) fehler.push(`${name} #${ziel}: Test-Repertoire fehlt`);
    if (text < 20) fehler.push(`${name} #${ziel}: Ansicht leer`);
    if (breit > 2) fehler.push(`${name} #${ziel}: ${breit} px breiter als der Bildschirm`);
  }
  await ctx.close();
}
const { defaultBrowserType: _, ...iphone } = devices['iPhone 13'];
await Promise.all([geraet('PC', { viewport: { width: 1280, height: 690 } }), geraet('Handy', iphone)]);
await browser.close();
await server.close();
if (fehler.length) {
  console.error(fehler.join('\n'));
  process.exit(1);
}
console.log(`Rauchtest: ${ZIELE.length} Ansichten auf PC und Handy ohne Fehler`);
process.exit(0);
