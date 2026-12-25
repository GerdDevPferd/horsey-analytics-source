// Erzeugt die Regelblätter des Rule-Bots als PDF: node scripts/regelblatt_pdf.mjs (braucht die Schrift Carlito)
// Nach jeder Änderung an Regeln, Texten oder Stufen neu ausführen.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');

const ziel = process.argv[2] ?? 'public/rulesheets';
fs.mkdirSync(ziel, { recursive: true });
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true } });
const { regelblattHtml, DATEI } = await vite.ssrLoadModule('/scripts/regelblatt.ts');
const browser = await chromium.launch();
const seite = await browser.newPage();
const stand = createHash('sha256');
try {
  for (const l of ['de', 'en']) for (const f of ['einfach', 'voll']) {
    const html = regelblattHtml(f, l);
    stand.update(html);
    await seite.setContent(html);
    if (!(await seite.evaluate(() => document.fonts.check('12px Carlito')))) throw new Error('Schrift Carlito fehlt');
    await seite.evaluate(() => document.fonts.ready);
    // Kommen Regeln dazu, wird die Schrift etwas kleiner, höchstens bis 8 pt; danach muss die Gestaltung geändert werden
    const schrift = await seite.evaluate(() => {
      const seiten = [...document.querySelectorAll('.seite')];
      let pt = parseFloat(getComputedStyle(seiten[0]).fontSize) * 0.75;
      while (pt >= 8 && seiten.some((s) => s.scrollHeight > s.clientHeight + 1)) { pt -= 0.1; for (const s of seiten) s.style.fontSize = pt + 'pt'; }
      return pt;
    });
    if (schrift < 8) throw new Error(`${f}/${l}: Text passt nicht auf die Seite`);
    const name = DATEI[l][f];
    await seite.pdf({ path: path.join(ziel, name), preferCSSPageSize: true, printBackground: true, tagged: true });
    console.log(name, schrift.toFixed(1) + ' pt');
  }
  // tests/regelblattPdf.test.ts vergleicht damit, ob die PDFs noch zu den Regeln passen
  fs.writeFileSync(path.join(ziel, 'stand.txt'), stand.digest('hex') + '\n');
} finally {
  await browser.close();
  await vite.close();
}
