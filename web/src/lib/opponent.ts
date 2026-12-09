// Gegner-Vorbereitung (wie gegner_auswerten/gegner_zuege im alten Programm): was ein Lichess-Spieler gegen dein
// Repertoire spielt. Die Partien lädt fetchAccount aus derive.ts (gleiches Format), gespeichert unter „opponents“.
import { Chess, type Position } from 'chessops/chess';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { get, set } from './db';
import { epd } from './trainer';
import type { Account, DGame } from './derive';
import type { RepIndex, Color } from './games';

export interface OppSettings {
  sel: string;
  anzahl: number;
  gewichtet: boolean;
  halbwert: number; // Monate
}
export const OPP_DEFAULTS: OppSettings = { sel: '', anzahl: 200, gewichtet: false, halbwert: 6 };
export const OPP_MAX = 5000;

export async function loadOpponents(): Promise<Record<string, Account>> {
  return (await get<Record<string, Account>>('opponents')) ?? {};
}
export async function saveOpponents(a: Record<string, Account>) {
  await set('opponents', a);
}
export async function loadOppSettings(): Promise<OppSettings> {
  return { ...OPP_DEFAULTS, ...((await get<Partial<OppSettings>>('opponent-settings')) ?? {}) };
}
export async function saveOppSettings(s: OppSettings) {
  await set('opponent-settings', s);
}

/** Gewicht je Partie: mit „neue Partien zählen mehr“ halbiert sich das Gewicht alle `halbwert` Monate. */
export function weightFn(s: Pick<OppSettings, 'gewichtet' | 'halbwert'>): (g: DGame) => number {
  if (!s.gewichtet) return () => 1;
  const hw = Math.max(1, s.halbwert) * 30.44 * 86400;
  const now = Date.now() / 1000;
  return (g) => (g.t ? 0.5 ** (Math.max(0, now - g.t) / hw) : 1);
}

const ours = (heWhite: boolean): Color => (heWhite ? 'black' : 'white');

function sanOf(pos: Position, uci: string): string | null {
  const m = parseUci(uci);
  if (!m || !pos.isLegal(m)) return null;
  return makeSan(pos, m);
}

/** Zugfolge (UCI) bis zum ersten ungültigen Zug abspielen. */
export function replay(weg: string[]): { pos: Position; sans: string[]; weg: string[] } {
  const pos = Chess.default();
  const sans: string[] = [];
  for (const u of weg) {
    const san = sanOf(pos, u);
    if (!san) break;
    sans.push(san);
    pos.play(parseUci(u)!);
  }
  return { pos, sans, weg: weg.slice(0, sans.length) };
}

export interface ExRow {
  uci: string;
  san: string;
  n: number;
  share: number; // gewichtet
  score: number | null; // seine Punkte, gewichtet
  /** sein Zug: dein Repertoire kennt die Stellung danach; dein Zug: steht in deinem Repertoire */
  rep: boolean;
}
export interface ExResult {
  rows: ExRow[];
  total: number;
  prob: number | null; // Wahrscheinlichkeit der Linie (Produkt seiner Anteile)
  hisTurn: boolean;
  mine: string[]; // deine Repertoire-Züge hier (SAN)
  inRep: boolean; // Stellung steht in deinem Repertoire
}

/** Explorer über seine Partien (er mit Weiß = heWhite) nach der Zugfolge weg. */
export function explorer(acc: Account, heWhite: boolean, weg: string[], idx: RepIndex | null, w: (g: DGame) => number): ExResult {
  const r = replay(weg);
  weg = r.weg;
  const n = weg.length;
  const his = acc.spiele.filter((g) => g.w === heWhite);
  let prob: number | null = 1;
  for (let i = 0; i < n && prob !== null; i++) {
    if ((i % 2 === 0) !== heWhite) continue;
    let sum = 0;
    let hit = 0;
    for (const g of his) {
      if (g.z.length <= i || !samePrefix(g.z, weg, i)) continue;
      const x = w(g);
      sum += x;
      if (g.z[i] === weg[i]) hit += x;
    }
    prob = sum > 0 ? (prob * hit) / sum : null;
  }
  const count = new Map<string, [number, number, number, number]>(); // n, Punkte·w, w mit Ergebnis, w
  for (const g of his) {
    if (g.z.length <= n || !samePrefix(g.z, weg, n)) continue;
    const e = count.get(g.z[n]) ?? count.set(g.z[n], [0, 0, 0, 0]).get(g.z[n])!;
    const x = w(g);
    e[0]++;
    e[3] += x;
    if (g.e !== null) {
      e[1] += g.e * x;
      e[2] += x;
    }
  }
  const map = idx?.[ours(heWhite)];
  const hisTurn = (r.pos.turn === 'white') === heWhite;
  const here = map?.get(epd(r.pos));
  const totalW = [...count.values()].reduce((a, v) => a + v[3], 0);
  const rows: ExRow[] = [];
  for (const [u, [k, p, mit, kw]] of [...count.entries()].sort((a, b) => b[1][3] - a[1][3] || b[1][0] - a[1][0])) {
    const san = sanOf(r.pos, u);
    if (!san) continue;
    let rep = false;
    if (map) {
      if (hisTurn) {
        const np = r.pos.clone();
        np.play(parseUci(u)!);
        rep = map.has(epd(np));
      } else rep = !!here?.has(u);
    }
    rows.push({ uci: u, san, n: k, share: totalW ? kw / totalW : 0, score: mit ? p / mit : null, rep });
  }
  const mine = !hisTurn && here ? [...here].map((u) => sanOf(r.pos, u)).filter((s): s is string => !!s) : [];
  return { rows, total: rows.reduce((a, x) => a + x.n, 0), prob, hisTurn, mine, inRep: !!here };
}

function samePrefix(a: string[], b: string[], n: number): boolean {
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}

export interface Leak {
  farbe: Color; // dein Repertoire
  weg: string[]; // UCI bis vor seinen Zug
  sans: string[];
  uci: string; // sein Zug
  san: string;
  n: number; // so oft gespielt
  of: number; // so oft war er in dieser Stellung
  w: number; // gewichtet
}
export interface Summary {
  games: Record<Color, number>; // Partien gegen dein Repertoire mit dieser Farbe
  inRep: Record<Color, number>; // davon Partien, in denen er in deinem Repertoire gezogen hat
  leaks: Leak[]; // seine Züge, auf die dein Repertoire keine Antwort hat
}

/** Wie gegner_auswerten: jede Partie verfolgen, solange sein Gegner dein Repertoire spielte; wo er dann einen Zug
 *  macht, den dein Repertoire nicht kennt, ist eine Lücke. */
export function summarize(acc: Account, idx: RepIndex, w: (g: DGame) => number): Summary {
  const games = { white: 0, black: 0 };
  const inRep = { white: 0, black: 0 };
  const at = new Map<string, { farbe: Color; weg: string[]; n: number; moves: Map<string, [number, number]> }>();
  for (const g of acc.spiele) {
    const farbe = ours(g.w);
    games[farbe]++;
    const map = idx[farbe];
    const pos = Chess.default();
    let drin = false;
    for (let i = 0; i < g.z.length; i++) {
      const key = epd(pos);
      const set_ = map.get(key);
      if (!set_) break;
      const u = g.z[i];
      const m = parseUci(u);
      if (!m || !pos.isLegal(m)) break;
      if ((pos.turn === 'white') === (farbe === 'white')) {
        if (!set_.has(u)) break; // sein Gegner spielte nicht dein Repertoire
      } else {
        drin = true;
        const k = farbe + '|' + key;
        const st = at.get(k) ?? at.set(k, { farbe, weg: g.z.slice(0, i), n: 0, moves: new Map() }).get(k)!;
        st.n++;
        const np = pos.clone();
        np.play(m);
        if (!map.has(epd(np))) {
          const e = st.moves.get(u) ?? st.moves.set(u, [0, 0]).get(u)!;
          e[0]++;
          e[1] += w(g);
          break;
        }
      }
      pos.play(m);
    }
    if (drin) inRep[farbe]++;
  }
  const leaks: Leak[] = [];
  for (const st of at.values()) {
    if (!st.moves.size) continue;
    const r = replay(st.weg);
    for (const [u, [n, ww]] of st.moves) {
      const san = sanOf(r.pos, u);
      if (san) leaks.push({ farbe: st.farbe, weg: st.weg, sans: r.sans, uci: u, san, n, of: st.n, w: ww });
    }
  }
  leaks.sort((a, b) => b.w - a.w || b.n - a.n);
  return { games, inRep, leaks };
}
