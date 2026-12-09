// Pfeile wie im alten Programm (PANELE_JS): Stockfish-Züge blau, bis 3 Stück und höchstens 50 cp schlechter als der beste;
// je kleiner der Verlust, desto kräftiger. Maus über einem Datenbank-Zug: nur dieser Zug als blauer Pfeil (Leon, 09.12.).
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { EngineLine } from './engine';
import { opt } from './options.svelte';

export const ARROW_COUNT = 3;
export const ARROW_CP = 50;
const BLUE = '#2f6fd6';

/** Zusätzliche Pinsel fürs Brett: sf0 (blass) … sf4 (kräftig), hover. */
export const BRUSHES = {
  sf0: { key: 'sf0', color: BLUE, opacity: 0.3, lineWidth: 8 },
  sf1: { key: 'sf1', color: BLUE, opacity: 0.44, lineWidth: 10 },
  sf2: { key: 'sf2', color: BLUE, opacity: 0.58, lineWidth: 12 },
  sf3: { key: 'sf3', color: BLUE, opacity: 0.72, lineWidth: 14 },
  sf4: { key: 'sf4', color: BLUE, opacity: 0.85, lineWidth: 16 },
  hover: { key: 'hov', color: BLUE, opacity: 0.85, lineWidth: 14 },
  rep: { key: 'rep', color: '#15781B', opacity: 0.75, lineWidth: 5 },
  // Repertoire › Prüfen (PFEILFARBEN in repertoire_check.py, dazu grün/orange)
  rc0: { key: 'rc0', color: '#1565c0', opacity: 0.8, lineWidth: 13 },
  rc1: { key: 'rc1', color: '#e65100', opacity: 0.8, lineWidth: 13 },
  rc2: { key: 'rc2', color: '#6a1b9a', opacity: 0.8, lineWidth: 13 },
  rc3: { key: 'rc3', color: '#00838f', opacity: 0.8, lineWidth: 13 },
  rc4: { key: 'rc4', color: '#ad1457', opacity: 0.8, lineWidth: 13 },
  rc5: { key: 'rc5', color: '#558b2f', opacity: 0.8, lineWidth: 13 },
  rcG: { key: 'rcG', color: '#15781B', opacity: 0.8, lineWidth: 13 },
  rcO: { key: 'rcO', color: '#e65100', opacity: 0.87, lineWidth: 13 },
  // Gegner-Explorer: grün = Antwort da / Repertoire-Zug, rot = fehlt (Breite nach Anteil)
  ggG: { key: 'ggG', color: '#2e7d32', opacity: 0.75, lineWidth: 10 },
  ggR: { key: 'ggR', color: '#c62828', opacity: 0.75, lineWidth: 10 },
};
// Merger (MG_FARBEN_NEU, grün = deiner, grau = bekannt): je Farbe „an“ (0,9) und „aus“ (0,35)
export const MG_FARBEN = ['#e65100', '#8e24aa', '#c2185b', '#0277bd', '#6d4c41'];
const MG_BRUSHES: Record<string, { key: string; color: string; opacity: number; lineWidth: number }> = {};
for (const [i, c] of [...MG_FARBEN, '#2e7d32', '#888888'].entries())
  for (const [an, op] of [['1', 0.9], ['0', 0.35]] as const) MG_BRUSHES[`mg${i}${an}`] = { key: `mg${i}${an}`, color: c, opacity: op, lineWidth: 10 };
Object.assign(BRUSHES, MG_BRUSHES);
export const RC_FARBEN = ['#1565c0', '#e65100', '#6a1b9a', '#00838f', '#ad1457', '#558b2f'];

const wert = (l: EngineLine, white: boolean) => {
  const v = l.mate !== undefined && l.mate !== null ? (l.mate > 0 ? 100000 - l.mate : -100000 - l.mate) : (l.cp ?? 0);
  return white ? v : -v;
};

/** UCI-Zug (auch Stockfish-Rochade e1g1 oder chessops e1h1) als Pfeil. */
const shape = (u: string, brush: string): DrawShape => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush });

export function sfArrows(lines: EngineLine[], turn: 'white' | 'black', count = opt.ed_pfeile ?? ARROW_COUNT, maxCp = opt.ed_pfeile_cp ?? ARROW_CP): DrawShape[] {
  const ls = lines.filter((l) => l?.pv?.length);
  if (!count || !ls.length) return [];
  const w = ls.map((l) => wert(l, turn === 'white'));
  const best = Math.max(...w);
  const grenze = Math.max(1, maxCp);
  const out: DrawShape[] = [];
  const seen = new Set<string>();
  ls.forEach((l, i) => {
    const verlust = best - w[i];
    const u = l.pv[0];
    if (out.length < count && verlust <= grenze && !seen.has(u)) {
      seen.add(u);
      const g = Math.max(0, 1 - verlust / grenze);
      out.push(shape(u, 'sf' + Math.min(4, Math.round(g * 4))));
    }
  });
  return out;
}

export const hoverArrow = (u: string): DrawShape[] => [shape(u, 'hover')];

/** Dünne grüne Pfeile für die Züge, die schon im Repertoire stehen (Editor). */
export const repArrows = (ucis: string[]): DrawShape[] => ucis.map((u) => shape(u, 'rep'));
