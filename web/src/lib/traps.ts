// Fallen (wie fa_* im alten Programm): Stellungen deines Repertoires, in denen der Gegner am Zug ist und laut
// Lichess-Datenbank oft einen Zug spielt, der laut Stockfish klar schlecht ist. Gefunden unter Repertoire › Stellungen
// › Fallen, geübt im Trainer › Fallen.
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import type { ChildNode, Node, PgnNodeData } from 'chessops/pgn';
import { epd, type Card } from './trainer';
import type { Color, RepIndex } from './games';
import type { LoadedRep } from './repertoires';
import { get, set } from './db';

export const FA_MS = 300;
export const FA_MIN_SHARE = 0.05; // gespeichert ab 5 % Anteil und 10 Pp Verlust; angezeigt nach den Einstellungen
export const FA_MIN_LOSS = 10;
export const FA_MIN_GAMES = 50;

export interface OppPos {
  color: Color; // dein Repertoire
  epd: string;
  fen: string;
  weg: string[];
  file: string;
}

/** Jede Stellung deines Repertoires, in der der Gegner am Zug ist. */
export function oppPositions(reps: LoadedRep[]): OppPos[] {
  const out = new Map<string, OppPos>();
  for (const r of reps) {
    for (const g of r.games) {
      if (g.headers.get('FEN')) continue;
      const stack: [Node<PgnNodeData>, Position, string[]][] = [[g.moves, Chess.default(), []]];
      while (stack.length) {
        const [n, pos, weg] = stack.pop()!;
        if (pos.turn !== r.color) {
          const e = epd(pos);
          const k = r.color + '|' + e;
          if (!out.has(k)) out.set(k, { color: r.color, epd: e, fen: makeFen(pos.toSetup()), weg, file: r.name.replace(/\.pgn$/i, '') });
        }
        const kids = n.children as ChildNode<PgnNodeData>[];
        for (let i = kids.length - 1; i >= 0; i--) {
          const m = parseSan(pos, kids[i].data.san);
          if (!m) continue;
          const np = pos.clone();
          np.play(m);
          stack.push([kids[i], np, [...weg, makeUci(m)]]);
        }
      }
    }
  }
  return [...out.values()];
}

export interface TrapMove {
  n: number;
  anteil: number;
  cp: number; // Weiß-Sicht
  verlust: number; // Prozentpunkte Gewinnchance des Gegners
  punkte: number; // deine Ausbeute danach in der Datenbank
  strafe: string; // Stockfishs Antwort (UCI wie chessops)
}
export interface TrapData {
  filter: string;
  stellungen: Record<string, { n: number; zuege: Record<string, TrapMove>; best?: [string, number] }>;
  zeit?: number;
}
export async function loadTraps(): Promise<TrapData> {
  return (await get<TrapData>('traps')) ?? { filter: '', stellungen: {} };
}
export async function saveTraps(d: TrapData) {
  await set('traps', d);
}

export function todo(ps: OppPos[], d: TrapData): OppPos[] {
  const seen = new Set<string>();
  return ps.filter((p) => !(p.epd in d.stellungen) && !seen.has(p.epd) && (seen.add(p.epd), true));
}

export interface TrapEntry {
  key: string;
  farbe: Color;
  weg: string[]; // bis nach dem Patzer
  file: string;
  uci: string;
  san: string;
  best: string; // SAN des besseren Gegnerzugs
  strafe: string; // SAN
  strafeUci: string;
  antwort: string[]; // deine Repertoire-Züge danach (UCI)
  antwortSan: string[];
  m: TrapMove;
}

const sanOf = (pos: Position, u: string) => {
  const m = parseUci(u);
  return m && pos.isLegal(m) ? makeSan(pos, m) : '';
};

export function entries(ps: OppPos[], d: TrapData, idx: RepIndex | null, minShare: number, minLoss: number): TrapEntry[] {
  const out: TrapEntry[] = [];
  for (const p of ps) {
    const st = d.stellungen[p.epd];
    if (!st) continue;
    for (const [uci, z] of Object.entries(st.zuege)) {
      if (z.anteil * 100 < minShare || z.verlust < minLoss) continue;
      const pos = Chess.fromSetup(parseFen(p.fen).unwrap()).unwrap();
      const m = parseUci(uci);
      if (!m || !pos.isLegal(m)) continue;
      const san = makeSan(pos, m);
      const best = st.best ? sanOf(pos, st.best[0]) : '';
      pos.play(m);
      const antwort = [...(idx?.[p.color].get(epd(pos)) ?? [])];
      out.push({
        key: `f|${p.color === 'white' ? 'w' : 'b'}|${p.epd}|${uci}`,
        farbe: p.color,
        weg: [...p.weg, uci],
        file: p.file,
        uci,
        san,
        best,
        strafe: z.strafe ? sanOf(pos, z.strafe) : '',
        strafeUci: z.strafe,
        antwort,
        antwortSan: antwort.map((u) => sanOf(pos, u)).filter(Boolean),
        m: z,
      });
    }
  }
  // gleiche Falle aus zwei Dateien nur einmal
  const seen = new Set<string>();
  return out.filter((x) => !seen.has(x.key) && (seen.add(x.key), true)).sort((a, b) => b.m.anteil * b.m.verlust - a.m.anteil * a.m.verlust);
}

/** Trainer › Fallen: je Falle eine Karte in der Stellung nach dem Patzer; Lösung = Antwort deines Repertoires,
 *  sonst Stockfishs Bestrafung. */
export function cards(list: TrapEntry[], text: (x: TrapEntry) => string): Map<string, Card> {
  const out = new Map<string, Card>();
  const start = makeFen(Chess.default().toSetup());
  list.forEach((x, i) => {
    const loes = x.antwort.length ? x.antwort : x.strafeUci ? [x.strafeUci] : [];
    if (!loes.length) return;
    const pos = Chess.default();
    for (const u of x.weg) pos.play(parseUci(u)!);
    const key = `falle|${x.farbe}|${epd(pos)}`;
    if (out.has(key)) return;
    out.set(key, { key, farbe: x.farbe, start, weg: x.weg, loesung: loes, kom: '', ordnung: i, datei: x.file, text: text(x) });
  });
  return out;
}
