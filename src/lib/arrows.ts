// Stockfish-Pfeile wie bei Lichess (Leon, 09.12. 14:54): bester Zug blassblau, weitere blassgrau, Anzahl einstellbar. Maus über einem Datenbank-Zug: nur dieser Zug als blauer Pfeil (Leon, 09.12.).
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { Role } from 'chessops/types';
import type { EngineLine } from './engine';
import { opt } from './options.svelte';
import { gewinnchance } from './gewinn';

export const ARROW_COUNT = 3;
export const ARROW_CP = 50;
/** Gewinnchance (−1 … 1), ab der eine Stellung als klar gewonnen gilt (≈ +3). */
export const KLAR_GEWONNEN = 0.5;

/** Zusätzliche Pinsel fürs Brett. */
export const BRUSHES = {
  // wie Chessground paleBlue/paleGrey (Lichess)
  lpBlue: { key: 'lpB', color: '#003088', opacity: 0.4, lineWidth: 15 },
  lpGrey: { key: 'lpG', color: '#4a4a4a', opacity: 0.35, lineWidth: 15 },
  hover: { key: 'hov', color: '#003088', opacity: 0.4, lineWidth: 15 },
  // Bedrohung (Was droht, wenn der Gegner jetzt zöge?)
  droh: { key: 'drh', color: '#c62828', opacity: 0.55, lineWidth: 12 },
  rep: { key: 'rep', color: '#15781B', opacity: 0.75, lineWidth: 5 },
  // sichtbare Bewertung (lib/sichtbar.ts): Vorposten Weiß/Schwarz, hängende Figuren
  vpW: { key: 'vpW', color: '#1565c0', opacity: 0.75, lineWidth: 6 },
  vpS: { key: 'vpS', color: '#e65100', opacity: 0.75, lineWidth: 6 },
  angr: { key: 'agr', color: '#c62828', opacity: 0.8, lineWidth: 4 },
  vert: { key: 'vrt', color: '#2e7d32', opacity: 0.8, lineWidth: 4 },
  haeng: { key: 'hng', color: '#c62828', opacity: 0.9, lineWidth: 8 },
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
  // Pläne: Figur von → nach (dünn, die Figur steht kräftig auf dem Zielfeld)
  plan: { key: 'pln', color: '#003088', opacity: 0.45, lineWidth: 7 },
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

/** Gewinnchance −1 … 1 aus Sicht des Ziehenden wie Lichess (winningChances.povChances; Matt = 21 − min(10, n) Bauern). */
function chance(l: EngineLine, white: boolean): number {
  let cp: number;
  if (l.mate !== undefined && l.mate !== null) cp = (21 - Math.min(10, Math.abs(l.mate))) * 100 * Math.sign(l.mate || 1);
  else cp = Math.max(-1000, Math.min(1000, l.cp ?? 0));
  if (!white) cp = -cp;
  return gewinnchance(cp) / 50 - 1;
}

/** Stockfish-Pfeile wie im Lichess-Analysebrett (ui/analyse autoShape.ts): bester Zug blassblau, weitere Züge blassgrau,
 *  nur bis 0,2 Gewinnchance schlechter, Breite 12 → 2 nach dem Abstand zum besten Zug (nicht nach der Rechentiefe, darum
 *  springen die Pfeile beim Rechnen kaum). Dazu die eigenen Grenzen: höchstens `count` Pfeile und `maxCp` schlechter. */
export function sfArrows(lines: EngineLine[], turn: 'white' | 'black', count = opt.ed_pfeile ?? ARROW_COUNT, maxCp = opt.ed_pfeile_cp ?? ARROW_CP): DrawShape[] {
  const ls = lines.filter((l) => l?.pv?.length);
  if (!count || !ls.length) return [];
  const white = turn === 'white';
  const w = ls.map((l) => wert(l, white));
  const c = ls.map((l) => chance(l, white));
  const iBest = w.indexOf(Math.max(...w));
  const grenze = Math.max(1, maxCp);
  const out: DrawShape[] = [];
  const seen = new Set<string>();
  const push = (i: number) => {
    const u = ls[i].pv[0];
    if (seen.has(u) || out.length >= count) return;
    seen.add(u);
    if (i === iBest) out.push(shape(u, 'lpBlue'));
    else {
      const shift = c[iBest] - c[i];
      // Leon 13.12.: bei +6,5 gegen +5 ist der erste Zug nicht der einzige. Bleibt die Stellung nach dem Zug klar
      // gewonnen (Gewinnchance ≥ 0,5, etwa +3), zählt er auch über der Centipawn-Grenze; sonst gilt die Grenze.
      if (shift < 0 || shift >= 0.2 || (w[iBest] - w[i] > grenze && c[i] < KLAR_GEWONNEN)) return;
      out.push({ ...shape(u, 'lpGrey'), modifiers: { lineWidth: Math.round(12 - shift * 50) } });
    }
  };
  push(iBest);
  ls.forEach((_, i) => i !== iBest && push(i));
  return out;
}

export const hoverArrow = (u: string): DrawShape[] => [shape(u, 'hover')];

/** Dünne grüne Pfeile für die Züge, die schon im Repertoire stehen (Editor). */
export const repArrows = (ucis: string[]): DrawShape[] => ucis.map((u) => shape(u, 'rep'));

/** Pläne: Pfeile von → nach und die gezogenen Figuren kräftig auf ihren Zielfeldern (Brett mit blass). */
export function planShapes(v: { pfeile: [string, string][]; figuren: { feld: string; rolle: Role; farbe: 'white' | 'black' }[] }): DrawShape[] {
  return [
    ...v.pfeile.map(([a, b]) => ({ orig: a as Key, dest: b as Key, brush: 'plan' })),
    ...v.figuren.map((f) => ({ orig: f.feld as Key, piece: { role: f.rolle, color: f.farbe } })),
  ];
}
