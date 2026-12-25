// Baut das fertige Paket nach dist/rule-bot-lichess (Bot, Engine, Startdateien, Anleitung). Zip: siehe README.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

const hier = dirname(fileURLToPath(import.meta.url));
const ziel = process.argv[2] ?? join(hier, 'dist/rule-bot-lichess');
rmSync(ziel, { recursive: true, force: true });
mkdirSync(ziel, { recursive: true });
for (const [quelle, datei] of [['src/main.ts', 'rule-bot.mjs'], ['../regel-engine/src/uci.ts', 'engine.mjs']]) {
  const b = await rolldown({ input: join(hier, quelle), platform: 'node' });
  await b.write({ file: join(ziel, datei), format: 'esm' });
  await b.close();
}
// Windows will in .bat-Dateien CRLF, der Editor dort auch in der Anleitung
for (const f of ['Rule-Bot starten.bat', 'Konto hinzufuegen.bat', 'Anleitung.txt']) {
  writeFileSync(join(ziel, f), readFileSync(join(hier, 'paket', f), 'utf8').replace(/\r?\n/g, '\r\n'));
}
cpSync(join(hier, '../regel-engine/LICENSE'), join(ziel, 'LICENSE.txt'));
