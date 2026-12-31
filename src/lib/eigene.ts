// „Meine Partien“ als Quelle der Zugstatistik (Leon, 2026-12-09, wie ed_eigene im alten Programm):
// je Stellung (nur die ersten 40 Halbzüge) die gespielten Züge mit Ergebnissen, getrennt nach eigener Farbe.
// Quelle: die Partien des Partien-Checks (Lichess + Chess.com).
import { epd } from './stellung';
import { wegDer } from './weg';
import { atmen } from './atmen';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import type { Position } from 'chessops/chess';
import type { ExplorerResult } from './explorer.svelte';
import { run, ensureLoaded } from './gamesRun.svelte';
import type { Color, GameEntry } from './games';
import { imRating, kontoFilter } from './lc';

export const EIGENE_MAX_PLY = 40;
// n, 1-0, remis, 0-1, Summe Gegner-Rating, Partien mit Rating, eigene Punkte (mit Rating), zuletzt (ms)
type Zeile = [number, number, number, number, number, number, number, number];
type Index = Record<Color, Map<string, Map<string, Zeile>>>;
let idx: Promise<Index> | null = null;
let stand = '';

/** in Stücken: Bei vielen Partien stünde die Seite sonst sekundenlang */
function bauen(): Promise<Index> {
  const d = run.data;
  const s = `${run.version}:${d ? Object.keys(d.partien).length : 0}:${kontoFilter.ratingVon}-${kontoFilter.ratingBis}`;
  if (idx && s === stand) return idx;
  stand = s;
  return (idx = rechnen(Object.values(d?.partien ?? {}).filter(imRating)));
}
async function rechnen(partien: GameEntry[]): Promise<Index> {
  const idx: Index = { white: new Map(), black: new Map() };
  const atme = atmen();
  for (const e of partien) {
    const p = atme();
    if (p) await p;
    const sp = e.ergebnis === '1-0' ? 1 : e.ergebnis === '0-1' ? 3 : e.ergebnis.startsWith('1/2') ? 2 : 0;
    if (!sp) continue;
    const punkte = sp === 2 ? 0.5 : (sp === 1) === (e.farbe === 'white') ? 1 : 0;
    const ziel = idx[e.farbe];
    const w = wegDer(e, EIGENE_MAX_PLY);
    for (let ply = 0; ply < Math.min(w.roh.length, EIGENE_MAX_PLY); ply++) {
      const k = w.epds[ply];
      let z = ziel.get(k);
      if (!z) ziel.set(k, (z = new Map()));
      const u = w.roh[ply];
      let r = z.get(u);
      if (!r) z.set(u, (r = [0, 0, 0, 0, 0, 0, 0, 0]));
      r[0]++;
      r[sp]++;
      if (e.gegnerElo) {
        r[4] += e.gegnerElo;
        r[5]++;
        r[6] += punkte;
      }
      r[7] = Math.max(r[7], e.zeit_ms || 0);
    }
  }
  return idx;
}

/** Züge aus den eigenen Partien an dieser Stellung, im Format der Lichess-Datenbank. */
export async function eigeneZuege(pos: Position, farbe: Color): Promise<ExplorerResult | null> {
  await ensureLoaded();
  if (!run.data || !Object.keys(run.data.partien).length) return null;
  const z = (await bauen())[farbe].get(epd(pos));
  const moves = [...(z?.entries() ?? [])]
    .sort((a, b) => b[1][0] - a[1][0])
    .map(([uci, [, w, d, b, elo, ne, pk, zuletzt]]) => ({ uci, san: makeSan(pos, parseUci(uci)!), white: w, draws: d, black: b, perf: ne ? leistung(elo / ne, pk / ne) : undefined, gegnerSchnitt: ne ? Math.round(elo / ne) : undefined, zuletzt: zuletzt || undefined }));
  const sum = (k: 'white' | 'draws' | 'black') => moves.reduce((a, m) => a + m[k], 0);
  return { white: sum('white'), draws: sum('draws'), black: sum('black'), moves } as ExplorerResult;
}

/** Leistungs-Elo wie bei der FIDE: Ø Gegner + dp(Punktquote); 0 % / 100 % mit ±800 gedeckelt. */
export function leistung(schnitt: number, quote: number): number {
  const p = Math.min(0.99, Math.max(0.01, quote));
  const dp = Math.max(-800, Math.min(800, -400 * Math.log10(1 / p - 1)));
  return Math.round(schnitt + dp);
}
