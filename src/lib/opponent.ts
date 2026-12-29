// Gegner-Vorbereitung (wie gegner_auswerten/gegner_zuege/gegner_html im alten Programm): was ein Lichess-Spieler gegen
// dein Repertoire spielt. Die Partien lädt fetchAccount aus derive.ts (gleiches Format), gespeichert unter „opponents“.
import { Chess, type Position } from 'chessops/chess';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { aendern, get, set } from './db';
import { epd } from './trainer';
import { rund, type Account, type DGame } from './derive';
import type { RepIndex, Color } from './games';

export interface OppSettings {
  sel: string; // zuletzt gewählter Spieler (EINST tr_gegner)
  anzahl: number;
  gewichtet: boolean; // gg_gewichtet
  halbwert: number; // gg_halbwert, Monate
  tempo: string; // Bedenkzeit der Spielerseite, leer = alle
}
export const OPP_DEFAULTS: OppSettings = { sel: '', anzahl: 200, gewichtet: false, halbwert: 6, tempo: '' };
export const OPP_MIN = 20;
export const OPP_MAX = 1000;
export const HALBWERTE = [1, 3, 6, 12, 24];

type Gespeichert = Record<string, Account & { weg?: boolean }>;
export async function loadOpponents(): Promise<Record<string, Account>> {
  return Object.fromEntries(Object.entries((await get<Gespeichert>('opponents')) ?? {}).filter(([, a]) => !a.weg));
}
export async function saveOpponent(key: string, a: Account) {
  await aendern<Gespeichert>('opponents', (alle) => ({ ...alle, [key]: a }));
}
/** Es bleibt ein Vermerk ohne Partien, damit der Abgleich mit einem anderen Gerät den Spieler nicht zurückholt. */
export async function deleteOpponent(key: string) {
  await aendern<Gespeichert>('opponents', (alle) => alle && { ...alle, [key]: { ...alle[key], zeit: Date.now(), spiele: [], weg: true } });
}
export async function loadOppSettings(): Promise<OppSettings> {
  return { ...OPP_DEFAULTS, ...((await get<Partial<OppSettings>>('opponent-settings')) ?? {}) };
}
export async function saveOppSettings(s: OppSettings) {
  await set('opponent-settings', s);
}

/** gegner_gewicht_fn: mit „Neuere Partien stärker gewichten“ ½^(Alter / Halbwertszeit), sonst 1. */
export function weightFn(s: Pick<OppSettings, 'gewichtet' | 'halbwert'>): (g: DGame) => number {
  if (!s.gewichtet) return () => 1;
  const hw = Math.max(1, s.halbwert || 6) * 30.44 * 86400;
  const now = Date.now() / 1000;
  return (g) => (g.t ? 0.5 ** (Math.max(0, now - g.t) / hw) : 1);
}

export const ours = (heWhite: boolean): Color => (heWhite ? 'black' : 'white');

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

/** Repertoire-Züge in einer Stellung (tr_karten: nur Stellungen, in denen du einen Zug hast). */
const loesung = (idx: RepIndex | null, farbe: Color, pos: Position): Set<string> | undefined => {
  const s = idx?.[farbe].get(epd(pos));
  return s && s.size ? s : undefined;
};

function samePrefix(a: string[], b: string[], n: number): boolean {
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** gegner_wahrsch: Produkt seiner Zuganteile entlang weg (gewichtet), null wenn keine Partie dorthin kommt. */
export function wahrsch(acc: Account, heWhite: boolean, weg: string[], w: (g: DGame) => number): number | null {
  const his = acc.spiele.filter((g) => g.w === heWhite);
  let p = 1;
  for (let i = 0; i < weg.length; i++) {
    if ((i % 2 === 0) !== heWhite) continue;
    let sum = 0;
    let hit = 0;
    let any = false;
    for (const g of his) {
      if (g.z.length <= i || !samePrefix(g.z, weg, i)) continue;
      any = true;
      const x = w(g);
      sum += x;
      if (g.z[i] === weg[i]) hit += x;
    }
    if (!any || sum <= 0) return null;
    p *= hit / sum;
  }
  return p;
}

export interface ExRow {
  u: string;
  s: string;
  n: number;
  a: number; // Anteil in %, ganzzahlig (gewichtet)
  p: number | null; // seine Punkte in %, ganzzahlig (gewichtet)
  rep: boolean; // sein Zug: darauf hast du eine Antwort; dein Zug: dein Repertoire-Zug
  zuletzt: number | null; // zuletzt gespielt (Sekunden), Openingtree (Leon 13.12.)
}
export interface ExResult {
  pos: Position;
  weg: string[];
  sans: string[];
  seinZug: boolean;
  wahrsch: number | null; // in %, eine Nachkommastelle
  gesamt: number;
  zeilen: ExRow[];
  mein: { u: string; s: string }[];
}

/** gegner_zuege: Explorer über seine Partien (er mit Weiß = heWhite) nach der Zugfolge weg. */
export function explorer(acc: Account, heWhite: boolean, wegIn: string[], idx: RepIndex | null, w: (g: DGame) => number): ExResult {
  const r = replay(wegIn);
  const weg = r.weg;
  const n = weg.length;
  const unser = ours(heWhite);
  const ws = wahrsch(acc, heWhite, weg, w);
  const zaehl = new Map<string, [number, number, number, number]>(); // n, Punkte·w, w mit Ergebnis, w
  const zuletzt = new Map<string, number>();
  for (const g of acc.spiele) {
    if (g.w !== heWhite || g.z.length <= n || !samePrefix(g.z, weg, n)) continue;
    const e = zaehl.get(g.z[n]) ?? zaehl.set(g.z[n], [0, 0, 0, 0]).get(g.z[n])!;
    const x = w(g);
    if (g.t) zuletzt.set(g.z[n], Math.max(zuletzt.get(g.z[n]) ?? 0, g.t));
    e[0]++;
    e[3] += x;
    if (g.e !== null) {
      e[1] += g.e * x;
      e[2] += x;
    }
  }
  const seinZug = (r.pos.turn === 'white') === heWhite;
  const mein = [...(loesung(idx, unser, r.pos) ?? [])];
  const gesamt = [...zaehl.values()].reduce((a, v) => a + v[0], 0);
  const gesamtW = [...zaehl.values()].reduce((a, v) => a + v[3], 0);
  const zeilen: ExRow[] = [];
  for (const [u, [k, pkt, mit, kw]] of [...zaehl.entries()].sort((a, b) => b[1][3] - a[1][3] || b[1][0] - a[1][0])) {
    const s = sanOf(r.pos, u);
    if (!s) continue;
    let rep: boolean;
    if (seinZug) {
      const np = r.pos.clone();
      np.play(parseUci(u)!);
      rep = !!loesung(idx, unser, np) || np.isEnd();
    } else rep = mein.includes(u);
    zeilen.push({ u, s, n: k, a: gesamtW ? rund((kw / gesamtW) * 100) : 0, p: mit ? rund((pkt / mit) * 100) : null, rep, zuletzt: zuletzt.get(u) ?? null });
  }
  return {
    pos: r.pos,
    weg,
    sans: r.sans,
    seinZug,
    wahrsch: ws === null ? null : rund(ws * 1000) / 10,
    gesamt,
    zeilen,
    mein: mein.map((u) => ({ u, s: sanOf(r.pos, u) ?? '' })).filter((m) => m.s),
  };
}

export interface Stelle {
  farbe: Color; // dein Repertoire
  weg: string[]; // UCI bis zu seinem Zug
  sans: string[];
  n: number;
  zuege: { san: string; n: number; gedeckt: boolean; uci: string }[];
}
export interface Auswertung {
  partien: Record<Color, number>;
  imRep: Record<Color, number>;
  stellen: Stelle[];
}

/** Wie gegner_auswerten: jede Partie verfolgen, solange sein Gegner dein Repertoire spielte; jede Stellung, in der er
 *  dann am Zug war, mit seinen Zügen zählen (gedeckt = du hast danach einen Repertoire-Zug). */
export function auswerten(acc: Account, idx: RepIndex): Auswertung {
  const partien = { white: 0, black: 0 };
  const imRep = { white: 0, black: 0 };
  const at = new Map<string, { farbe: Color; weg: string[]; sans: string[]; n: number; zuege: Map<string, [number, boolean, string]> }>();
  for (const g of acc.spiele) {
    const unser = ours(g.w);
    partien[unser]++;
    const pos = Chess.default();
    const sans: string[] = [];
    let drin = false;
    for (let i = 0; i < g.z.length; i++) {
      const u = g.z[i];
      const m = parseUci(u);
      if (!m || !pos.isLegal(m)) break;
      const san = makeSan(pos, m);
      if ((pos.turn === 'white') === (unser === 'white')) {
        if (!loesung(idx, unser, pos)?.has(u)) break; // sein Gegner spielte nicht dein Repertoire
      } else {
        drin = true;
        const k = unser + '|' + epd(pos);
        const st = at.get(k) ?? at.set(k, { farbe: unser, weg: g.z.slice(0, i), sans: [...sans], n: 0, zuege: new Map() }).get(k)!;
        st.n++;
        const np = pos.clone();
        np.play(m);
        const gedeckt = !!loesung(idx, unser, np);
        const z = st.zuege.get(san) ?? st.zuege.set(san, [0, gedeckt, u]).get(san)!;
        z[0]++;
        if (!gedeckt) break;
      }
      sans.push(san);
      pos.play(m);
    }
    if (drin) imRep[unser]++;
  }
  const stellen: Stelle[] = [...at.values()].map((st) => ({
    farbe: st.farbe,
    weg: st.weg,
    sans: st.sans,
    n: st.n,
    zuege: [...st.zuege.entries()].map(([san, [n, gedeckt, uci]]) => ({ san, n, gedeckt, uci })).sort((a, b) => b.n - a.n),
  }));
  return { partien, imRep, stellen };
}

/** fmtP im Explorer (x schon in %) */
export const fmtP = (x: number) => String(x >= 10 ? Math.round(x) : x >= 1 ? x.toFixed(1) : x.toFixed(2)).replace('.', ',') + ' %';
