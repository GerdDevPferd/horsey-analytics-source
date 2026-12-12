// „Meine Partien“ als Quelle der Zugstatistik (Leon, 2026-12-09, wie ed_eigene im alten Programm):
// je Stellung (nur die ersten 40 Halbzüge) die gespielten Züge mit Ergebnissen, getrennt nach eigener Farbe.
// Quelle: die Partien des Partien-Checks (Lichess + Chess.com).
import { Chess } from 'chessops/chess';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { makeFen } from 'chessops/fen';
import type { Position } from 'chessops/chess';
import type { ExplorerResult } from './explorer.svelte';
import { run, ensureLoaded } from './gamesRun.svelte';
import type { Color } from './games';

export const EIGENE_MAX_PLY = 40;
type Zeile = [number, number, number, number, string]; // n, 1-0, remis, 0-1, san
let idx: Record<Color, Map<string, Map<string, Zeile>>> | null = null;
let stand = '';

const epd = (p: Position) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');

function bauen() {
  const d = run.data;
  const s = `${run.version}:${d ? Object.keys(d.partien).length : 0}`;
  if (idx && s === stand) return idx;
  stand = s;
  idx = { white: new Map(), black: new Map() };
  for (const e of Object.values(d?.partien ?? {})) {
    const sp = e.ergebnis === '1-0' ? 1 : e.ergebnis === '0-1' ? 3 : e.ergebnis.startsWith('1/2') ? 2 : 0;
    if (!sp) continue;
    const ziel = idx[e.farbe];
    const pos = Chess.default();
    let ply = 0;
    for (const tok of e.moves.split(' ')) {
      if (!tok || ply >= EIGENE_MAX_PLY) break;
      const m = parseSan(pos, tok);
      if (!m) break;
      const k = epd(pos);
      let z = ziel.get(k);
      if (!z) ziel.set(k, (z = new Map()));
      const u = makeUci(m);
      let r = z.get(u);
      if (!r) z.set(u, (r = [0, 0, 0, 0, makeSan(pos, m)]));
      r[0]++;
      r[sp]++;
      pos.play(m);
      ply++;
    }
  }
  return idx;
}

/** Züge aus den eigenen Partien an dieser Stellung, im Format der Lichess-Datenbank. */
export async function eigeneZuege(pos: Position, farbe: Color): Promise<ExplorerResult | null> {
  await ensureLoaded();
  if (!run.data || !Object.keys(run.data.partien).length) return null;
  const z = bauen()[farbe].get(epd(pos));
  const moves = [...(z?.entries() ?? [])]
    .sort((a, b) => b[1][0] - a[1][0])
    .map(([uci, [, w, d, b, san]]) => ({ uci, san, white: w, draws: d, black: b }));
  const sum = (k: 'white' | 'draws' | 'black') => moves.reduce((a, m) => a + m[k], 0);
  return { white: sum('white'), draws: sum('draws'), black: sum('black'), moves } as ExplorerResult;
}
