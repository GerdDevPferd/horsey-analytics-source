// Stellungen › Schwach (wie sl_suchen im alten Programm): jede Stellung, in der du am Zug bist, und jedes Linien-Ende
// mit Stockfish bewerten (0,3 s). Gemeldet werden eigene Züge, die deutlich schlechter sind als Stockfishs bester Zug,
// und Linien, an deren Ende deine Gewinnchance niedrig ist.
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import type { Node, PgnNodeData, ChildNode } from 'chessops/pgn';
import { epd } from './trainer';
import type { Color } from './games';
import type { LoadedRep } from './repertoires';
import { winChance } from './prognose';
import { get, set } from './db';

export const SL_MS = 300;

export interface Basis {
  name: string;
  color: Color;
  own: Map<string, { fen: string; weg: string[]; moves: string[] }>;
  ends: { fen: string; epd: string; weg: string[] }[];
}

export function basis(reps: LoadedRep[]): Basis[] {
  return reps.map((r) => {
    const b: Basis = { name: r.name, color: r.color, own: new Map(), ends: [] };
    for (const g of r.games) {
      if (g.headers.get('FEN')) continue;
      const stack: [Node<PgnNodeData>, Position, string[]][] = [[g.moves, Chess.default(), []]];
      while (stack.length) {
        const [n, pos, weg] = stack.pop()!;
        const e = epd(pos);
        const kids: [ChildNode<PgnNodeData>, Position, string[], string][] = [];
        for (const c of n.children as ChildNode<PgnNodeData>[]) {
          const m = parseSan(pos, c.data.san);
          if (!m) continue;
          const nb = pos.clone();
          nb.play(m);
          const u = makeUci(m);
          kids.push([c, nb, [...weg, u], u]);
        }
        if (!kids.length) {
          if (weg.length) b.ends.push({ fen: makeFen(pos.toSetup()), epd: e, weg });
          continue;
        }
        if (pos.turn === r.color && !b.own.has(e)) b.own.set(e, { fen: makeFen(pos.toSetup()), weg, moves: kids.map((k) => k[3]) });
        for (const [c, nb, w] of kids.reverse()) stack.push([c, nb, w]);
      }
    }
    return b;
  });
}

export interface WeakData {
  zuege: Record<string, { best: [string, number]; rep: Record<string, number> }>;
  enden: Record<string, number>;
  zeit?: number;
}
export async function loadWeak(): Promise<WeakData> {
  return (await get<WeakData>('weak')) ?? { zuege: {}, enden: {} };
}
export async function saveWeak(d: WeakData) {
  await set('weak', d);
}

/** Was noch zu rechnen ist. */
export function todo(bs: Basis[], d: WeakData): { kind: 'z' | 'e'; epd: string; fen: string; moves?: string[] }[] {
  const out: { kind: 'z' | 'e'; epd: string; fen: string; moves?: string[] }[] = [];
  const seen = new Set<string>();
  for (const b of bs) {
    for (const [e, x] of b.own) {
      const have = d.zuege[e];
      if ((!have || x.moves.some((u) => !(u in have.rep))) && !seen.has('z' + e)) {
        seen.add('z' + e);
        out.push({ kind: 'z', epd: e, fen: x.fen, moves: x.moves });
      }
    }
    for (const l of b.ends) {
      if (!(l.epd in d.enden) && !seen.has('e' + l.epd)) {
        seen.add('e' + l.epd);
        out.push({ kind: 'e', epd: l.epd, fen: l.fen });
      }
    }
  }
  return out;
}

export interface WeakEntry {
  key: string;
  farbe: Color;
  /** Zugfolge bis zur gezeigten Stellung */
  weg: string[];
  kind: 'move' | 'end';
  mine?: string; // UCI
  best?: string; // UCI
  loss: number; // Prozentpunkte
  chance: number; // Gewinnchance deines Zugs bzw. am Linien-Ende
  bestChance?: number;
  cp: number; // aus deiner Sicht
  bestCp?: number;
  file: string;
}

export function entries(bs: Basis[], d: WeakData, maxLoss = 10, maxEnd = 40): WeakEntry[] {
  const out = new Map<string, WeakEntry>();
  for (const b of bs) {
    const white = b.color === 'white';
    const mine = (cp: number) => (white ? cp : -cp);
    for (const [e, x] of b.own) {
      const z = d.zuege[e];
      if (!z) continue;
      const gBest = winChance(z.best[1], white);
      for (const [u, cp] of Object.entries(z.rep)) {
        const loss = gBest - winChance(cp, white);
        if (u === z.best[0] || loss < maxLoss) continue;
        const key = `b|${b.color}|${e}|${u}`;
        if (!out.has(key)) out.set(key, { key, farbe: b.color, weg: x.weg, kind: 'move', mine: u, best: z.best[0], loss, chance: winChance(cp, white), bestChance: gBest, cp: mine(cp), bestCp: mine(z.best[1]), file: b.name });
      }
    }
    for (const l of b.ends) {
      const cp = d.enden[l.epd];
      if (cp === undefined) continue;
      const g = winChance(cp, white);
      if (g > maxEnd) continue;
      const key = `e|${b.color}|${l.epd}`;
      if (!out.has(key)) out.set(key, { key, farbe: b.color, weg: l.weg, kind: 'end', loss: 50 - g + 100, chance: g, cp: mine(cp), file: b.name });
    }
  }
  return [...out.values()].sort((a, b) => b.loss - a.loss);
}

export function sanAt(weg: string[], u: string): string {
  const pos = Chess.default();
  for (const x of weg) {
    const m = parseUci(x);
    if (!m || !pos.isLegal(m)) return u;
    pos.play(m);
  }
  const m = parseUci(u);
  return m && pos.isLegal(m) ? makeSan(pos, m) : u;
}
