// Erzeugt src/buchBauern.ts aus der Lichess-Liste benannter Eröffnungen. Aufruf (im Paketordner): npx tsx scripts/buchBauern.ts
// Neu laufen lassen, wenn sich die Wertung „König sichern“ in prinzipien() ändert.
import { writeFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { prinzipien, stellungsSchluessel } from '../src/engine';

const zuege = new Map<string, Set<string>>();
for (const b of 'abcde') {
  const r = await fetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${b}.tsv`);
  if (!r.ok) throw new Error(`${b}.tsv: HTTP ${r.status}`);
  for (const zeile of (await r.text()).split('\n').slice(1)) {
    const t = zeile.split('\t');
    if (t.length < 3) continue;
    const pos = Chess.default();
    for (const san of t[2].replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean)) {
      const m = parseSan(pos, san);
      if (!m || !('from' in m)) break;
      const k = stellungsSchluessel(pos);
      const ich = pos.turn;
      const bauer = pos.board.pawn.has(m.from);
      const vorher = prinzipien(pos, ich).koenig;
      pos.play(m);
      if (!bauer || prinzipien(pos, ich).koenig >= vorher) continue;
      if (!zuege.has(k)) zuege.set(k, new Set());
      zuege.get(k)!.add(makeUci(m));
    }
  }
}
const eintraege = Object.fromEntries([...zuege].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, m]) => [k, [...m].sort().join(' ')]));
writeFileSync(new URL('../src/buchBauern.ts', import.meta.url), `// Bauernzüge aus benannten Eröffnungen, die den Bauernschutz des Königs verringern (freie Lichess-Liste,
// github.com/lichess-org/chess-openings, CC0). Der Regel-Check tadelt sie nicht. Erzeugt, nicht von Hand ändern.
export const BUCH_BAUERN: Record<string, string> = ${JSON.stringify(eintraege).replace(/","/g, '",\n"')};
`);
console.log(zuege.size, 'Stellungen');
