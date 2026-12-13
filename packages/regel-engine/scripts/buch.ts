// Erzeugt src/buch.ts aus der Lichess-Liste benannter Eröffnungen. Aufruf (im Paketordner): npx tsx scripts/buch.ts
import { writeFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeFen } from 'chessops/fen';
import { makeUci } from 'chessops/util';
const key = (p: Chess) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');
// Kanten: key -> uci -> Anzahl Linien, die hier durchgehen
const kanten = new Map<string, Map<string, number>>();
let n = 0;
const TEXTE: string[] = [];
for (const b of 'abcde') TEXTE.push(await (await fetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${b}.tsv`)).text());
for (const datei of TEXTE) for (const z of datei.split('\n').slice(1)) {
  const t = z.split('\t'); if (t.length < 3) continue;
  const pos = Chess.default();
  const sans = t[2].replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean).slice(0, 16);
  for (const san of sans) {
    const m = parseSan(pos, san); if (!m) break;
    const k = key(pos); const u = makeUci(m);
    if (!kanten.has(k)) kanten.set(k, new Map());
    kanten.get(k)!.set(u, (kanten.get(k)!.get(u) ?? 0) + 1);
    pos.play(m);
  }
  n++;
}
// nur Züge mit mindestens 20 % des meistgespielten und mindestens 2 Linien
const buch: Record<string, string> = {};
for (const [k, m] of kanten) {
  const max = Math.max(...m.values());
  const l = [...m].filter(([, c]) => c >= 2 && c >= max * 0.2).sort((a, b) => b[1] - a[1]);
  if (l.length) buch[k] = l.map(([u, c]) => `${u}:${c}`).join(' ');
}
const out = `// Eröffnungsbuch für Level 6 aus der freien Lichess-Liste benannter Eröffnungen (github.com/lichess-org/chess-openings, CC0).
// Je Stellung (FEN ohne Zugzähler) die Züge, durch die viele benannte Linien gehen, mit Zahl der Linien. Erzeugt, nicht von Hand ändern.
export const BUCH: Record<string, string> = ${JSON.stringify(buch, null, 0).replace(/","/g, '",\n"')};
`;
writeFileSync(new URL('../src/buch.ts', import.meta.url), out);
console.log(n, 'Linien', Object.keys(buch).length, 'Stellungen', out.length, 'Bytes');
