// Repertoire › Auswertung (wie rep_basis/rep_auswertung/rs_abdeckung im alten Programm): Größe der Dateien,
// Stellungen je Zug, Abdeckungsziel, Linien und eigene Züge im Vergleich mit der Lichess-Datenbank.
import { Chess, type Position } from 'chessops/chess';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { makeFen, parseFen } from 'chessops/fen';
import type { ChildNode, Node, PgnNodeData } from 'chessops/pgn';
import { epd } from './trainer';
import type { LoadedRep } from './repertoires';
import type { Color } from './games';
import type { ExplorerResult } from './explorer.svelte';

export const MIN_GAMES = 20; // so viele Datenbank-Partien braucht eine Stellung, damit ihr Anteil zählt

interface GNode {
  fen: string;
  kids: Map<string, string>; // uci → epd (Zugumstellungen zusammengelegt)
}
interface Own {
  fen: string;
  weg: string[];
  moves: string[];
}
interface Line {
  weg: string[];
  fens: string[];
  epds: string[];
}
export interface FileBasis {
  path: string;
  name: string;
  color: Color;
  positions: number;
  own: Map<string, Own>;
  lines: Line[];
  perMove: Map<number, number>;
  depthMax: number;
  depthAvg: number;
  depthMedian: number;
  graph: Map<string, GNode>;
}

const START_EPD = epd(Chess.default());

/** Je Datei: Stellungen, Linien, Tiefe, Stellungen je Zug, eigene Züge, Graph. */
export function basis(reps: LoadedRep[]): FileBasis[] {
  const out: FileBasis[] = [];
  for (const r of reps) {
    const white = r.color === 'white';
    const seen = new Set<string>();
    const perMove = new Map<number, number>();
    const own = new Map<string, Own>();
    const lines: Line[] = [];
    const lens: number[] = [];
    const graph = new Map<string, GNode>();
    for (const g of r.games) {
      if (g.headers.get('FEN')) continue;
      const stack: [Node<PgnNodeData>, Position, string[], string[], string[]][] = [[g.moves, Chess.default(), [], [makeFen(Chess.default().toSetup())], [START_EPD]]];
      while (stack.length) {
        const [n, pos, weg, fens, epds] = stack.pop()!;
        const key = epds[epds.length - 1];
        const kids = n.children as ChildNode<PgnNodeData>[];
        const mine = (pos.turn === 'white') === white;
        if (!seen.has(key) && mine && kids.length) perMove.set(pos.fullmoves, (perMove.get(pos.fullmoves) ?? 0) + 1);
        seen.add(key);
        if (!kids.length) {
          if (weg.length) {
            lens.push(weg.length);
            lines.push({ weg, fens, epds });
          }
          continue;
        }
        const gn = graph.get(key) ?? graph.set(key, { fen: fens[fens.length - 1], kids: new Map() }).get(key)!;
        const ucis: string[] = [];
        const next: [Node<PgnNodeData>, Position, string[], string[], string[]][] = [];
        for (const c of kids) {
          const m = parseSan(pos, c.data.san);
          if (!m) continue;
          const u = makeUci(m);
          ucis.push(u);
          const np = pos.clone();
          np.play(m);
          const ne = epd(np);
          gn.kids.set(u, ne);
          next.push([c, np, [...weg, u], [...fens, makeFen(np.toSetup())], [...epds, ne]]);
        }
        if (mine && !own.has(key)) own.set(key, { fen: fens[fens.length - 1], weg, moves: ucis });
        for (let i = next.length - 1; i >= 0; i--) stack.push(next[i]);
      }
    }
    lens.sort((a, b) => a - b);
    const med = lens.length ? (lens.length % 2 ? lens[(lens.length - 1) / 2] : (lens[lens.length / 2 - 1] + lens[lens.length / 2]) / 2) : 0;
    out.push({
      path: r.file.path,
      name: r.name.replace(/\.pgn$/i, ''),
      color: r.color,
      positions: Math.max(0, seen.size - 1),
      own,
      lines,
      perMove,
      depthMax: lens.length ? lens[lens.length - 1] : 0,
      depthAvg: lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0,
      depthMedian: med,
      graph,
    });
  }
  return out;
}

const isWhiteToMove = (fen: string) => fen.split(' ')[1] === 'w';

/** Alle Stellungen (FEN), deren Datenbank-Zahlen die Auswertung braucht. */
export function needed(bs: FileBasis[], nZug: number, zielZug: number): string[] {
  const fens = new Set<string>();
  for (const f of bs) {
    for (const x of f.own.values()) fens.add(x.fen);
    for (const li of f.lines) {
      fens.add(li.fens[li.fens.length - 1]);
      fens.add(li.fens[Math.min(2 * nZug, li.fens.length - 1)]);
      for (let i = 0; i < Math.min(li.weg.length, 2 * zielZug); i++) if (isWhiteToMove(li.fens[i]) !== (f.color === 'white')) fens.add(li.fens[i]);
    }
  }
  return [...fens];
}

export type StatOf = (fen: string) => ExplorerResult | null;
const sumOf = (r: { white: number; draws: number; black: number }) => r.white + r.draws + r.black;
function shares(st: ExplorerResult): [Map<string, number>, number] {
  const m = new Map<string, number>();
  for (const x of st.moves) m.set(x.uci, sumOf(x));
  return [m, sumOf(st)];
}

export interface Gap {
  weg: string[];
  mass: number;
  kind: 'fehlt' | 'ende';
}
export interface Coverage {
  value: number | null;
  gaps: Gap[];
  noDb: number;
  entry: string[];
}

/** Abdeckungsziel: Anteil der Datenbank-Partien, die bis Zug zielZug im Repertoire bleiben. */
export function coverage(graph: Map<string, GNode>, white: boolean, statOf: StatOf, zielZug: number, entry = false, minGames = MIN_GAMES): Coverage {
  const ziel = 2 * zielZug;
  let root = START_EPD;
  let ply0 = 0;
  const weg0: string[] = [];
  if (!graph.has(root)) return { value: null, gaps: [], noDb: 0, entry: [] };
  while (entry && (graph.get(root)?.kids.size ?? 0) === 1 && ply0 < ziel - 1) {
    const [u, e] = [...graph.get(root)!.kids][0];
    weg0.push(u);
    root = e;
    ply0++;
  }
  const memo = new Map<string, number>();
  const without = new Set<string>();
  const oppShares = (key: string): [Map<string, number>, boolean] => {
    const k = graph.get(key)!;
    const st = statOf(k.fen);
    if (st) {
      const [m, s] = shares(st);
      if (s >= minGames) {
        const out = new Map<string, number>();
        for (const [u, c] of m) if (c) out.set(u, c / s);
        return [out, true];
      }
    }
    without.add(key);
    const out = new Map<string, number>();
    for (const u of k.kids.keys()) out.set(u, 1 / k.kids.size);
    return [out, false];
  };
  const cov = (key: string, ply: number): number => {
    if (ply >= ziel) return 1;
    const mk = key + '#' + ply;
    const hit = memo.get(mk);
    if (hit !== undefined) return hit;
    memo.set(mk, 0); // gegen Kreise
    const k = graph.get(key);
    let v = 0;
    if (k && k.kids.size) {
      if (isWhiteToMove(k.fen) === white) for (const c of k.kids.values()) v = Math.max(v, cov(c, ply + 1));
      else for (const [u, a] of oppShares(key)[0]) if (k.kids.has(u)) v += a * cov(k.kids.get(u)!, ply + 1);
    }
    memo.set(mk, v);
    return v;
  };
  const value = cov(root, ply0);
  const gaps: Gap[] = [];
  const stack: [string, number, number, string[]][] = [[root, ply0, 1, weg0]];
  let visited = 0;
  while (stack.length && visited < 200000) {
    const [key, ply, p, weg] = stack.pop()!;
    visited++;
    if (ply >= ziel || p < 1e-6) continue;
    const k = graph.get(key);
    if (!k || !k.kids.size) {
      gaps.push({ weg, mass: p, kind: 'ende' });
      continue;
    }
    if (isWhiteToMove(k.fen) === white) {
      let best = '';
      let bv = -1;
      for (const [u, c] of k.kids) {
        const x = cov(c, ply + 1);
        if (x > bv) [best, bv] = [u, x];
      }
      stack.push([k.kids.get(best)!, ply + 1, p, [...weg, best]]);
    } else {
      const [sh, withDb] = oppShares(key);
      for (const [u, a] of sh) {
        if (k.kids.has(u)) stack.push([k.kids.get(u)!, ply + 1, p * a, [...weg, u]]);
        else if (withDb) gaps.push({ weg: [...weg, u], mass: p * a, kind: 'fehlt' });
      }
    }
  }
  // gleiche Lücke über Zugumstellungen zusammenzählen
  const merged = new Map<string, Gap>();
  for (const g of gaps) {
    const k = g.kind + '|' + g.weg.join(',');
    const m = merged.get(k);
    if (m) m.mass += g.mass;
    else merged.set(k, { ...g });
  }
  return { value, gaps: [...merged.values()].sort((a, b) => b.mass - a.mass).slice(0, 25), noDb: without.size, entry: weg0 };
}

export interface FileRow {
  b: FileBasis;
  nDb: number;
  common: number | null; // Anteil Stellungen, in denen du den häufigsten Zug spielst
  typical: number | null; // dasselbe für einen „Datenbank-Spieler“
  rare: number; // eigene Züge unter 5 %
  cov: Coverage;
}
export interface LineRow {
  file: string;
  color: Color;
  weg: string[];
  moves: number;
  end: number | null;
  afterN: number | null;
  short: boolean;
  rarest: number | null;
  rarestAt: number | null;
  product: number | null;
}
export interface MoveRow {
  file: string;
  color: Color;
  weg: string[];
  san: string;
  share: number;
  total: number;
  best: string;
  bestShare: number;
  typical: number;
  rank: number;
}
export interface Result {
  files: FileRow[];
  colorCov: { color: Color; cov: Coverage }[];
  lines: LineRow[];
  moves: MoveRow[];
}

function sanAt(fen: string, uci: string): string {
  const pos = Chess.fromSetup(parseFenSafe(fen)).unwrap();
  const m = parseUci(uci);
  return m && pos.isLegal(m) ? makeSan(pos, m) : uci;
}
const parseFenSafe = (fen: string) => parseFen(fen).unwrap();

/** Gewichtung der Gegnerzüge im Abdeckungsziel: Datenbank (Standard) oder eigene Partien (Leon 13.12.). */
export interface CovQuelle {
  of: (fen: string, color: Color) => ExplorerResult | null;
  min: number;
}
/** Ab so vielen eigenen Partien zählt der Anteil der Gegnerzüge in einer Stellung. */
export const MIN_EIGENE = 3;

export function evaluate(bs: FileBasis[], statOf: StatOf, nZug: number, zielZug: number, covQ: CovQuelle | null = null): Result {
  const covOf = (c: Color): StatOf => (covQ ? (fen) => covQ.of(fen, c) : statOf);
  const covMin = covQ ? covQ.min : MIN_GAMES;
  const files: FileRow[] = [];
  const lines: LineRow[] = [];
  const moves: MoveRow[] = [];
  for (const f of bs) {
    let nDb = 0;
    let common = 0;
    let typH = 0;
    let rare = 0;
    const ownShare = new Map<string, number>();
    for (const [key, x] of f.own) {
      const st = statOf(x.fen);
      if (!st) continue;
      const [m, s] = shares(st);
      if (s < MIN_GAMES || !m.size) continue;
      const share = x.moves.reduce((a, u) => a + (m.get(u) ?? 0), 0) / s;
      let typ = 0;
      let best = '';
      let bc = -1;
      for (const [u, c] of m) {
        typ += (c / s) ** 2;
        if (c > bc) [best, bc] = [u, c];
      }
      nDb++;
      if (x.moves.includes(best)) common++;
      typH += bc / s;
      if (share < 0.05) rare++;
      ownShare.set(key, share);
      const u = x.moves.reduce((a, b) => ((m.get(b) ?? 0) > (m.get(a) ?? 0) ? b : a), x.moves[0]);
      const mine = m.get(u) ?? 0;
      moves.push({
        file: f.name,
        color: f.color,
        weg: x.weg,
        san: sanAt(x.fen, u),
        share,
        total: s,
        best: sanAt(x.fen, best),
        bestShare: bc / s,
        typical: typ,
        rank: 1 + [...m.values()].filter((v) => v > mine).length,
      });
    }
    files.push({
      b: f,
      nDb,
      common: nDb ? common / nDb : null,
      typical: nDb ? typH / nDb : null,
      rare,
      cov: coverage(f.graph, f.color === 'white', covOf(f.color), zielZug, true, covMin),
    });
    const toMove = f.color === 'white' ? 'w' : 'b';
    for (const li of f.lines) {
      const ownHere: [number, number][] = [];
      for (let i = 0; i < li.weg.length; i++) {
        const fen = li.fens[i];
        if (fen.split(' ')[1] !== toMove) continue;
        const sh = ownShare.get(li.epds[i]);
        if (sh !== undefined) ownHere.push([sh, i]);
      }
      const k = Math.min(2 * nZug, li.fens.length - 1);
      const e = statOf(li.fens[li.fens.length - 1]);
      const n = statOf(li.fens[k]);
      const rarest = ownHere.length ? ownHere.reduce((a, b) => (b[0] < a[0] ? b : a)) : null;
      lines.push({
        file: f.name,
        color: f.color,
        weg: li.weg,
        moves: (li.weg.length + 1) >> 1,
        end: e ? sumOf(e) : null,
        afterN: n ? sumOf(n) : null,
        short: k < 2 * nZug,
        rarest: rarest ? rarest[0] : null,
        rarestAt: rarest ? rarest[1] : null,
        product: ownHere.length ? ownHere.reduce((a, [s]) => a * s, 1) : null,
      });
    }
  }
  // Abdeckung je Farbe über alle Dateien zusammen (vom Anfang an)
  const colorCov: Result['colorCov'] = [];
  for (const color of ['white', 'black'] as Color[]) {
    const part = bs.filter((f) => f.color === color);
    if (part.length < 2) continue;
    const g = new Map<string, GNode>();
    for (const f of part)
      for (const [key, k] of f.graph) {
        const t = g.get(key) ?? g.set(key, { fen: k.fen, kids: new Map() }).get(key)!;
        for (const [u, e] of k.kids) t.kids.set(u, e);
      }
    colorCov.push({ color, cov: coverage(g, color === 'white', covOf(color), zielZug, false, covMin) });
  }
  return { files, colorCov, lines, moves };
}


/** UCI-Zugfolge → SAN. */
export function sansOf(weg: string[]): string[] {
  const pos = Chess.default();
  const out: string[] = [];
  for (const u of weg) {
    const m = parseUci(u);
    if (!m || !pos.isLegal(m)) break;
    out.push(makeSan(pos, m));
    pos.play(m);
  }
  return out;
}
