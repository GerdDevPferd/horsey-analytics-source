// Stellungen › Neue Stellungen (wie der Repertoire-Builder des alten Programms):
//   * Zählung: Jede eigene Partie wird verfolgt, solange du deinem Repertoire folgst. Die erste Stellung danach, in der
//     du am Zug bist und dir ein Zug fehlt, ist eine Lücke („× gesehen“).
//   * Vorausschau: Wahrscheinlichkeit fließt von der Grundstellung durch dein Repertoire (deine Züge: sicher, Gegnerzüge:
//     Häufigkeit laut Lichess-Datenbank). Wirst du eine Lücke in den nächsten `horizont` Partien voraussichtlich
//     mindestens `schwelle`-mal sehen („≈× erwartet“), kommt sie auf die Liste.
//   * „Übernehmen“ schreibt den Zug in die Datei, die den längsten Anfang der Linie schon kennt.
import { opt, tempoErlaubt } from './options.svelte';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { ChildNode, type Node, type PgnNodeData } from 'chessops/pgn';
import { epd } from './trainer';
import type { Color, GameEntry, RepIndex } from './games';
import { loadAll } from './repertoires';
import { readFile, writeFile } from './files.svelte';
import * as T from './pgntree';
import { get, set } from './db';

export const MAX_PLIES = 40;
export const MIN_STAT = 30; // so viele Datenbank-Partien braucht eine Stellung für die Vorausschau

export interface PosSettings {
  schwelle: number;
  horizont: number;
}
export const DEFAULT_SETTINGS: PosSettings = { schwelle: 5, horizont: 1000 };

export interface PosStore {
  ignored: Record<string, { title: string; t: number }>;
}
export async function loadStore(): Promise<PosStore> {
  return (await get<PosStore>('positions')) ?? { ignored: {} };
}
export async function saveStore(s: PosStore) {
  await set('positions', s);
}

export const keyOf = (farbe: Color, e: string) => `${farbe}|${e}`;

/** Stellungen, in denen du am Zug bist und dein Repertoire einen Zug hat. */
function own(idx: RepIndex, farbe: Color, e: string): Set<string> | null {
  const s = idx[farbe].get(e);
  return s && s.size ? s : null;
}
const myTurn = (pos: Position, farbe: Color) => pos.turn === farbe;

export interface Counted {
  farbe: Color;
  epd: string;
  anzahl: number;
  zuege: Map<string, number>;
  partien: { zeit: number; link: string; ply: number }[];
  pfad: string[];
}

export function countGames(games: GameEntry[], idx: RepIndex, ignored: Set<string>): Map<string, Counted> {
  const out = new Map<string, Counted>();
  for (const g of games) {
    if (!g.check || g.check.status === 'nicht_im_rep') continue;
    if (!tempoErlaubt(g, opt.rb_tempo)) continue; // Optionen › Eigene Partien: Zeitformate
    const pos = Chess.default();
    const ucis: string[] = [];
    const sans = g.moves.split(' ').filter(Boolean).slice(0, MAX_PLIES);
    for (let i = 0; i < sans.length; i++) {
      const m = parseSan(pos, sans[i]);
      if (!m) break;
      const u = makeUci(m);
      if (myTurn(pos, g.farbe)) {
        const e = epd(pos);
        const rep = own(idx, g.farbe, e);
        if (rep) {
          if (!rep.has(u)) break; // du bist abgewichen
        } else {
          const k = keyOf(g.farbe, e);
          if (ignored.has(k)) break;
          let c = out.get(k);
          if (!c) out.set(k, (c = { farbe: g.farbe, epd: e, anzahl: 0, zuege: new Map(), partien: [], pfad: [...ucis] }));
          c.anzahl++;
          c.zuege.set(u, (c.zuege.get(u) ?? 0) + 1);
          c.partien.push({ zeit: g.zeit_ms, link: g.link, ply: i });
          break;
        }
      }
      ucis.push(u);
      pos.play(m);
    }
  }
  return out;
}

export interface Ahead {
  p: number;
  erwartet: number;
  pfad: string[];
}

export interface StatMove {
  uci: string;
  n: number;
}
export interface Stat {
  total: number;
  moves: StatMove[];
}

/** Vorausschau. onResult meldet jede neue Lücke sofort (die wahrscheinlichsten zuerst). */
export async function lookahead(
  idx: RepIndex,
  ignored: Set<string>,
  s: PosSettings,
  stat: (fen: string) => Promise<Stat | null>,
  onResult: (k: string, a: Ahead) => void,
  aborted: () => boolean,
): Promise<void> {
  const H = s.horizont / 2;
  type N = { pos: Position; farbe: Color; sum: number; done: number; pfad: string[] };
  const nodes = new Map<string, N>();
  // einfacher binärer Heap nach Wahrscheinlichkeit
  const heap: [number, string][] = [];
  const push = (x: [number, string]) => {
    heap.push(x);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] >= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] > heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] > heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const inflow = (farbe: Color, pos: Position, p: number, pfad: string[]) => {
    if (pfad.length > MAX_PLIES) return;
    const k = keyOf(farbe, epd(pos));
    let n = nodes.get(k);
    if (!n) nodes.set(k, (n = { pos, farbe, sum: 0, done: 0, pfad }));
    n.sum += p;
    if (n.sum * H >= s.schwelle) push([n.sum, k]);
  };
  for (const f of ['white', 'black'] as Color[]) inflow(f, Chess.default(), 1, []);
  while (heap.length) {
    if (aborted()) return;
    const [, k] = pop();
    const n = nodes.get(k)!;
    const inc = n.sum - n.done;
    if (inc <= 1e-12) continue;
    n.done = n.sum;
    const e = epd(n.pos);
    if (myTurn(n.pos, n.farbe)) {
      const rep = own(idx, n.farbe, e);
      if (!rep) {
        if (!ignored.has(k)) onResult(k, { p: n.sum, erwartet: n.sum * H, pfad: n.pfad });
        continue;
      }
      const moves = [...rep].map((u) => parseUci(u)).filter((m) => m && n.pos.isLegal(m));
      for (const m of moves) {
        const nb = n.pos.clone();
        nb.play(m!);
        inflow(n.farbe, nb, inc / moves.length, [...n.pfad, makeUci(m!)]);
      }
    } else {
      const st = await stat(makeFen(n.pos.toSetup()));
      if (aborted()) return;
      if (!st || st.total < MIN_STAT) continue;
      for (const sm of st.moves) {
        const m = parseUci(sm.uci);
        if (!m || !n.pos.isLegal(m)) continue;
        const nb = n.pos.clone();
        nb.play(m);
        inflow(n.farbe, nb, (inc * sm.n) / st.total, [...n.pfad, sm.uci]);
      }
    }
  }
}

export interface Candidate {
  key: string;
  farbe: Color;
  epd: string;
  anzahl: number;
  erwartet: number;
  pfad: string[];
  zuege: Map<string, number>;
  partien: Counted['partien'];
  wert: number;
}

export function candidates(counted: Map<string, Counted>, ahead: Map<string, Ahead>, idx: RepIndex, ignored: Set<string>, s: PosSettings): Candidate[] {
  const out: Candidate[] = [];
  for (const k of new Set([...counted.keys(), ...ahead.keys()])) {
    const g = counted.get(k);
    const v = ahead.get(k);
    const farbe = (g?.farbe ?? k.split('|')[0]) as Color;
    const e = g?.epd ?? k.slice(farbe.length + 1);
    if (ignored.has(k) || own(idx, farbe, e)) continue;
    const anzahl = g?.anzahl ?? 0;
    const erwartet = v?.erwartet ?? 0;
    if (anzahl < s.schwelle && erwartet < s.schwelle) continue;
    out.push({ key: k, farbe, epd: e, anzahl, erwartet, pfad: g?.pfad ?? v!.pfad, zuege: g?.zuege ?? new Map(), partien: (g?.partien ?? []).sort((a, b) => b.zeit - a.zeit), wert: Math.max(anzahl, erwartet) });
  }
  return out.sort((a, b) => b.wert - a.wert || a.pfad.length - b.pfad.length);
}

/** Position und SAN-Folge zu einer UCI-Folge ab der Grundstellung. */
export function replayUci(ucis: string[]): { pos: Position; sans: string[] } {
  const pos = Chess.default();
  const sans: string[] = [];
  for (const u of ucis) {
    const m = parseUci(u);
    if (!m || !pos.isLegal(m)) break;
    sans.push(makeSan(pos, m));
    pos.play(m);
  }
  return { pos, sans };
}

/**
 * Eine Zugfolge (ab der Grundstellung) ins Repertoire der Farbe: in die Datei, die den längsten Anfang der Linie schon
 * kennt (auch über Zugumstellung), dort als Fortsetzung bzw. Nebenvariante. Antwort: Dateiname und Zahl neuer Züge.
 */
export async function insertLine(farbe: Color, ucis: string[]): Promise<{ name: string; added: number }> {
  const reps = (await loadAll()).filter((r) => r.color === farbe);
  if (!reps.length) throw new Error('no-file');
  const epds = [epd(Chess.default())];
  {
    const pos = Chess.default();
    for (const u of ucis) {
      const m = parseUci(u);
      if (!m || !pos.isLegal(m)) throw new Error('illegal');
      pos.play(m);
      epds.push(epd(pos));
    }
  }
  let best: { depth: number; rep: (typeof reps)[number]; games: T.PgnGame[]; gi: number; path: T.Path; lastModified: number } | null = null;
  for (const rep of reps) {
    const { text, lastModified } = await readFile(rep.file);
    const games = T.parseFile(text);
    const map = new Map<string, [number, T.Path]>();
    games.forEach((g, gi) => {
      if (g.headers.get('FEN')) return;
      const stack: [Node<PgnNodeData>, Position, T.Path][] = [[g.moves, Chess.default(), []]];
      while (stack.length) {
        const [n, pos, path] = stack.pop()!;
        const k = epd(pos);
        if (!map.has(k)) map.set(k, [gi, path]);
        (n.children as ChildNode<PgnNodeData>[]).forEach((c, ci) => {
          const m = parseSan(pos, c.data.san);
          if (!m) return;
          const nb = pos.clone();
          nb.play(m);
          stack.push([c, nb, [...path, ci]]);
        });
      }
    });
    let depth = -1;
    epds.forEach((e, i) => {
      if (map.has(e)) depth = i;
    });
    if (!best || depth > best.depth) {
      const [gi, path] = depth >= 0 ? map.get(epds[depth])! : [-1, []];
      best = { depth, rep, games, gi, path, lastModified };
    }
  }
  const b = best!;
  let gi = b.gi;
  let path = b.path;
  let depth = b.depth;
  if (depth < 0) {
    // keine Datei kennt den Anfang: neues Kapitel
    const g = T.parseFile('[Event "Neu"]\n\n*')[0];
    b.games.push(g);
    gi = b.games.length - 1;
    path = [];
    depth = 0;
  }
  const g = b.games[gi];
  let added = 0;
  let pos = T.positionAt(g, path)!;
  for (const u of ucis.slice(depth)) {
    const m = parseUci(u)!;
    const r = T.addMove(g, path, pos, m);
    if (r.added) added++;
    path = r.path;
    pos = pos.clone();
    pos.play(m);
  }
  if (added) await writeFile(b.rep.file, T.writeFile(b.games), b.lastModified);
  return { name: b.rep.name, added };
}
