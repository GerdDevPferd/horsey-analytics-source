// Stellung zu einem Eröffnungsnamen (Leon 25.12.): die früheste, ab der die Eröffnung so heißt. Gesucht wird in den
// eigenen Partien, damit eine Zugumstellung dasselbe Brett zeigt.
import { Chess, type Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { eroeffnungUnter } from './lc';
import { epd } from './trainer';

/** Stellung nach den Zügen; bricht beim ersten unlesbaren ab. `halt` darf nach jedem Halbzug beenden. */
function spiele(sans: string[], halt: (pos: Position, ply: number) => boolean): void {
  const pos = Chess.default();
  for (let i = 0; i < sans.length; i++) {
    const m = parseSan(pos, sans[i]);
    if (!m) return;
    pos.play(m);
    if (halt(pos, i + 1)) return;
  }
}

/** Früheste Stellung mit genau diesem Namen; trägt keine ihn, die früheste einer Untervariante; kennt die Liste auch die
 *  nicht, die letzte gemeinsame aller Partien. */
export function eroeffnungsStellung(name: string, zugfolgen: string[], tab: Record<string, string>): Position | null {
  const partien = zugfolgen.map((m) => m.split(' ').filter(Boolean).slice(0, 40));
  for (const passt of [(n: string) => n === name, (n: string) => eroeffnungUnter(n, name)]) {
    let ply = 41;
    // im selben Halbzug zählt die häufigste
    let zahl = new Map<string, { n: number; pos: Position }>();
    for (const sans of partien)
      spiele(sans.slice(0, ply), (pos, p) => {
        const k = epd(pos);
        const n = tab[k];
        if (n === undefined || !passt(n)) return false;
        if (p < ply) (ply = p), (zahl = new Map());
        const z = zahl.get(k);
        if (z) z.n++;
        else zahl.set(k, { n: 1, pos: pos.clone() });
        return true;
      });
    if (zahl.size) return [...zahl.values()].sort((a, b) => b.n - a.n)[0].pos;
  }
  if (!partien.length) return null;
  const gleich = partien[0].findIndex((san, i) => partien.some((p) => p[i] !== san));
  let ende: Position | null = null;
  spiele(gleich < 0 ? partien[0] : partien[0].slice(0, gleich), (pos) => ((ende = pos), false));
  return ende;
}
