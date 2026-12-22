// Prognose wie im alten Programm (prognose_abschnitt / prognose_berechnen, Fassung 2):
//   Teil 1: Gewinnchance am Repertoire-Ende ↔ tatsächliche Punkte (Kalibrierung, Steigung je Tiefe)
//   Teil 2: „fehlerfreies Repertoire“ – für jede eigene Abweichung: Gewinnchance mit Repertoire und mit deinem Zug,
//           Gegner antworten auf beiden Seiten nach der Lichess-Statistik, bewertet mit Stockfish gleicher Rechenzeit.
import { schlaf } from './takt.svelte';
import { parallel } from './parallel';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { epd } from './trainer';
import { ownResult, type Color, type GameEntry, type RepIndex } from './games';
import { cpAt, pathText } from './report';
import { fx as fxp } from './lc';
import type { EvalResult } from './engine';

export const VERSION = 2;
export const P_MIN = 0.02; // seltenere Linien werden nicht weiter verfolgt
export const MOVETIME = 200; // ms Stockfish je Stellung
export const DB_MIN = 50; // so viele Datenbank-Partien braucht eine Stellung, damit ihre Ausbeute zählt
export const HORIZON_MAX = 20;
const CAP = 1000;
export const DEPTHS: [number, number, string][] = [
  [0, 10, 'd1'],
  [11, 20, 'd2'],
  [21, 1e6, 'd3'],
];
export const TEMPOS = ['Classical', 'Rapid', 'Blitz', 'Bullet'];

// ------------------------------------------------------------------ Grundrechnungen

/** Gewinnchance in % aus Sicht des Spielers (Lichess-Formel), cp aus Sicht von Weiß. */
export function winChance(cpWhite: number, white: boolean): number {
  const cp = Math.max(-CAP, Math.min(CAP, cpWhite)) * (white ? 1 : -1);
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Steigung einer Geraden durch (x, y); erst ab 30 Paaren. */
export function slope(pairs: [number, number][]): number | null {
  if (pairs.length < 30) return null;
  const mx = pairs.reduce((a, [x]) => a + x, 0) / pairs.length;
  const my = pairs.reduce((a, [, y]) => a + y, 0) / pairs.length;
  let vx = 0;
  let c = 0;
  for (const [x, y] of pairs) {
    vx += (x - mx) ** 2;
    c += (x - mx) * (y - my);
  }
  return vx > 0 ? c / vx : null;
}

export function eloFrom(p: number): number {
  p = Math.min(0.99, Math.max(0.01, p));
  return 400 * Math.log10(p / (1 - p));
}

export function depthIdx(ply: number): number {
  const i = DEPTHS.findIndex(([a, b]) => ply >= a && ply <= b);
  return i < 0 ? DEPTHS.length - 1 : i;
}

function points(g: GameEntry): number | null {
  const r = ownResult(g);
  return r === 'S' ? 1 : r === 'R' ? 0.5 : r === 'N' ? 0 : null;
}

function eloExpect(g: GameEntry): number | null {
  if (!g.eigeneElo || !g.gegnerElo) return null;
  return 1 / (1 + 10 ** ((g.gegnerElo - g.eigeneElo) / 400));
}

/** Geglättete Kurve (Gauß-Kern), nur wo genug Partien liegen. */
export function smooth(pairs: [number, number][], band = 0.08, steps = 60): [number, number][] {
  if (pairs.length < 10) return [];
  const xs = pairs.map(([x]) => x);
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const x0 = lo + ((hi - lo) * i) / steps;
    let sw = 0;
    let sy = 0;
    for (const [x, y] of pairs) {
      const w = Math.exp(-0.5 * ((x - x0) / band) ** 2);
      sw += w;
      sy += w * y;
    }
    if (sw >= 3) out.push([x0, sy / sw]);
  }
  return out;
}

/** Partien, die in die Prognose eingehen: im Repertoire gestartet, mit Ergebnis. */
export function relevant(games: GameEntry[]): GameEntry[] {
  return games.filter((g) => g.check && g.check.status !== 'nicht_im_rep' && points(g) !== null);
}

// ------------------------------------------------------------------ Teil 1

export interface Werte {
  g: GameEntry;
  w: number; // Gewinnchance 0..1
  p: number; // Punkte 0/0.5/1
  elo: number | null;
}

export interface Row {
  key: string; // Übersetzungsschlüssel oder Tempo
  n: number;
  w: number;
  elo: number | null;
  p: number;
  d: number;
  /** Ø Ausbeute der Datenbank (%) und für wie viele Partien es einen Wert gibt */
  db: { v: number; n: number } | null;
}

export function part1(games: GameEntry[], ende: Record<string, number> = {}) {
  const mitDb = Object.keys(ende).length > 0;
  const dbSchnitt = (l: GameEntry[]) => {
    const v = l.map((g) => ende[g.id]).filter((x) => x !== undefined && x !== null);
    return v.length ? { v: v.reduce((a, b) => a + b, 0) / v.length, n: v.length } : null;
  };
  const all = relevant(games);
  const werte: Werte[] = [];
  for (const g of all) {
    const cp = cpAt(g, g.check!.halbzuege);
    if (cp === null) continue;
    werte.push({ g, w: winChance(cp, g.farbe === 'white') / 100, p: points(g)!, elo: eloExpect(g) });
  }
  const row = (key: string, l: Werte[]): Row | null => {
    if (!l.length) return null;
    const n = l.length;
    const w = l.reduce((a, x) => a + x.w, 0) / n;
    const p = l.reduce((a, x) => a + x.p, 0) / n;
    const el = l.map((x) => x.elo).filter((x): x is number => x !== null);
    return { key, n, w, p, elo: el.length ? el.reduce((a, b) => a + b, 0) / el.length : null, d: (p - w) * 100, db: dbSchnitt(l.map((x) => x.g)) };
  };
  const rows = [
    row('pg.all', werte),
    row('ed.white', werte.filter((x) => x.g.farbe === 'white')),
    row('ed.black', werte.filter((x) => x.g.farbe === 'black')),
    ...TEMPOS.map((tp) => row(tp, werte.filter((x) => x.g.tempo === tp))),
    row('pg.stDev', werte.filter((x) => x.g.check!.status === 'abweichung')),
    row('pg.stNov', werte.filter((x) => x.g.check!.status === 'neuerung')),
    row('pg.stEnd', werte.filter((x) => x.g.check!.status === 'ende')),
  ].filter((r): r is Row => r !== null);
  const k = slope(werte.map((x) => [x.w, x.p]));
  const dbPaare = (l: GameEntry[]) => l.filter((g) => ende[g.id] !== undefined && ende[g.id] !== null).map((g) => [ende[g.id] / 100, points(g)!] as [number, number]);
  const kDb = slope(dbPaare(all));
  const byDepth = DEPTHS.map((_, i) => {
    const l = werte.filter((x) => depthIdx(x.g.check!.halbzuege) === i);
    return { n: l.length, k: slope(l.map((x) => [x.w, x.p])), kDb: slope(dbPaare(all.filter((g) => depthIdx(g.check!.halbzuege) === i))) };
  });
  // 20 gleich große Gruppen als Punkte, dazu die geglättete Kurve
  const sorted = [...werte].sort((a, b) => a.w - b.w);
  const ng = Math.min(20, sorted.length);
  const groups = Array.from({ length: ng }, (_, i) => sorted.slice(Math.floor((i * sorted.length) / ng), Math.floor(((i + 1) * sorted.length) / ng)))
    .filter((l) => l.length)
    .map((l) => {
      const db = dbSchnitt(l.map((x) => x.g));
      return { from: l[0].w, to: l[l.length - 1].w, n: l.length, w: l.reduce((a, x) => a + x.w, 0) / l.length, p: l.reduce((a, x) => a + x.p, 0) / l.length, db, dbMean: db ? db.v / 100 : null };
    });
  const curve = smooth(werte.map((x) => [x.w, x.p]));
  const curveDb = mitDb ? smooth(werte.filter((x) => ende[x.g.id] !== undefined && ende[x.g.id] !== null).map((x) => [x.w, ende[x.g.id] / 100])) : [];
  return { ende, all, werte, rows, k, kDb, byDepth, groups, curve, curveDb, mitDb };
}

// ------------------------------------------------------------------ Nutzen bisher

/** Stockfish-Bewertung der Grundstellung (etwa +0,2) – Vergleichsmaßstab „Eröffnung ausgeglichen gespielt“. */
export const START_CP = 20;

export interface Nutzen {
  key: string;
  n: number;
  /** so viele davon mit Datenbank-Wert am Repertoire-Ende (Rest: Stockfish) */
  nDb: number;
  /** Ø Ausbeute (Datenbank) bzw. Gewinnchance (Stockfish) am Repertoire-Ende und in der Grundstellung (0..1) */
  w: number;
  w0: number;
  /** Vorsprung in Prozentpunkten Punkte und in Elo, dazu die Spanne (95 %) */
  pkt: number;
  elo: number;
  spanne: [number, number] | null;
  p: number;
}

/** Zufallszahlen mit festem Start: dieselben Partien ergeben immer dieselbe Spanne */
function zufall(a = 1) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const ZIEHUNGEN = 400;
/** Leon 22.12.: Spanne, in der der Wert mit 95 % liegt, wenn man statt deiner Partien zufällig andere der gleichen Art
 *  gezogen hätte (Bootstrap). wert bekommt die gezogenen Nummern und die Nummer der Ziehung. */
export function spanne(n: number, wert: (nr: Int32Array, ziehung: number) => number): [number, number] | null {
  if (n < 5) return null;
  const r = zufall(n);
  const nr = new Int32Array(n);
  const out: number[] = [];
  for (let b = 0; b < ZIEHUNGEN; b++) {
    for (let i = 0; i < n; i++) nr[i] = Math.floor(r() * n);
    out.push(wert(nr, b));
  }
  out.sort((x, y) => x - y);
  return [out[Math.floor(ZIEHUNGEN * 0.025)], out[Math.ceil(ZIEHUNGEN * 0.975) - 1]];
}
/** Steigung je Ziehung (Unsicherheit der Umrechnung Gewinnchance → Punkte), relativ zur gemessenen Steigung */
function steigungsFaktoren(werte: Werte[], k: number | null): number[] {
  if (k === null || k <= 0) return [];
  const f: number[] = [];
  spanne(werte.length, (nr) => {
    const s = slope(Array.from(nr, (i) => [werte[i].w, werte[i].p] as [number, number]));
    f.push(s === null ? 1 : Math.max(0, s) / k);
    return 0;
  });
  return f;
}
const begrenzt = (p: number) => Math.min(0.99, Math.max(0.01, p));

/** Was das Repertoire bisher bringt (Leon 22.12.): Ausbeute aller Spieler des Ratingbereichs an deinen Repertoire-Enden
 *  gegenüber ihrer Ausbeute in der Grundstellung (startWeiss = Punkte für Weiß dort, 0..1). Partien ohne Datenbank-Wert
 *  am Ende – und ohne startWeiss alle – zählen über Stockfish: Gewinnchance am Ende minus Grundstellung, mit der
 *  Steigung aus Teil 1 in Punkte umgerechnet. */
export function nutzenBisher(p1: ReturnType<typeof part1>, startWeiss: number | null = null): { rows: Nutzen[]; k: number; kGeschaetzt: boolean; mitDb: boolean } {
  const kGeschaetzt = p1.k === null || p1.k <= 0;
  const k = kGeschaetzt ? 1 : Math.min(1.5, p1.k!);
  const mitDb = startWeiss !== null && p1.mitDb;
  const sfVon = new Map(p1.werte.map((x) => [x.g.id, x.w]));
  interface Zeile { g: GameEntry; p: number; ende: number; start: number; diff: number; sf: boolean }
  const v: Zeile[] = [];
  for (const g of p1.all) {
    const weiss = g.farbe === 'white';
    const sf = sfVon.get(g.id);
    const sf0 = winChance(START_CP, weiss) / 100;
    const start = mitDb ? (weiss ? startWeiss! : 1 - startWeiss!) : sf0;
    const db = mitDb ? p1.ende[g.id] : undefined;
    if (db !== undefined && db !== null) v.push({ g, p: points(g)!, ende: db / 100, start, diff: db / 100 - start, sf: false });
    else if (sf !== undefined) v.push({ g, p: points(g)!, ende: mitDb ? start + k * (sf - sf0) : sf, start, diff: k * (sf - sf0), sf: true });
  }
  const faktoren = steigungsFaktoren(p1.werte, kGeschaetzt ? null : k);
  const row = (key: string, l: Zeile[]): Nutzen | null => {
    if (l.length < 5) return null;
    const n = l.length;
    const mittel = (f: (x: Zeile) => number) => l.reduce((a, x) => a + f(x), 0) / n;
    const p = mittel((x) => x.p);
    const pkt = mittel((x) => x.diff);
    const elo = (p: number, pkt: number) => eloFrom(begrenzt(p)) - eloFrom(begrenzt(p - pkt));
    const sp = spanne(n, (nr, b) => {
      let sp = 0;
      let sd = 0;
      const f = faktoren[b] ?? 1;
      for (const i of nr) {
        sp += l[i].p;
        sd += l[i].sf ? l[i].diff * f : l[i].diff;
      }
      return elo(sp / n, sd / n);
    });
    return { key, n, nDb: l.filter((x) => !x.sf).length, w: mittel((x) => x.ende), w0: mittel((x) => x.start), pkt: pkt * 100, elo: elo(p, pkt), spanne: sp, p };
  };
  const rows = [
    row('pg.all', v),
    row('ed.white', v.filter((x) => x.g.farbe === 'white')),
    row('ed.black', v.filter((x) => x.g.farbe === 'black')),
    ...TEMPOS.map((tp) => row(tp, v.filter((x) => x.g.tempo === tp))),
    ...TEMPOS.flatMap((tp) => [
      row(tp + '|white', v.filter((x) => x.g.tempo === tp && x.g.farbe === 'white')),
      row(tp + '|black', v.filter((x) => x.g.tempo === tp && x.g.farbe === 'black')),
    ]),
  ].filter((r): r is Nutzen => r !== null);
  return { rows, k, kGeschaetzt, mitDb };
}

// ------------------------------------------------------------------ Teil 2: Berechnung

export interface Stat {
  summe: number;
  zuege: [string, number, number, number][]; // uci, Weiß-Siege, Remis, Schwarz-Siege
}

export interface Spiel {
  vor: number;
  fikt: number;
  nach: number;
  fikt_sf: number;
  nach_sf: number;
  fikt_db: number | null;
  nach_db: number | null;
  horizont: number;
  ply: number;
  stellung: string;
  rep: string;
  gespielt: string;
}

export interface ProgData {
  version: number;
  zeit?: number;
  filterKey: string;
  spiele?: Record<string, Spiel>;
  evals: Record<string, number>;
  beste: Record<string, string | null>;
  wurzel: Record<string, Record<string, number>>;
  stats: Record<string, Stat | null>;
  /** Ausbeute der Datenbank (%) am Repertoire-Ende je Partie (Teil 1, Spalte „Ausbeute Datenbank“) */
  ende?: Record<string, number>;
  /** Punkte für Weiß (%) in der Grundstellung: alle Partien des Ratingbereichs (Datenbank-Filter) */
  start?: number | null;
  /** lief mit „Gewinnchance aus: Datenbank-Partien“? */
  mit_db?: boolean;
  /** Statistik-Grundlage als Text (für „Stand … · Statistik: …“) */
  filterText?: string;
  /** Repertoires, mit denen gerechnet wurde (Auswahl im Zahnrad der Auswertung) */
  reps?: string[];
}

export function emptyData(filterKey: string): ProgData {
  return { version: VERSION, filterKey, evals: {}, beste: {}, wurzel: {}, stats: {} };
}

export class Aborted extends Error {}
/** so viele Partien rechnen gleichzeitig (Stockfish und Datenbank arbeiten trotzdem je eine Frage nach der anderen ab) */
const GLEICHZEITIG = 8;

export interface Deps {
  /** Datenbank-Werte abfragen (Modus „Datenbank-Partien“); im Modus „Stockfish“ keine Abfragen dafür */
  mitDb: boolean;
  evalOnce(fen: string, movetime: number, moves?: string[]): Promise<EvalResult>;
  /** Statistik einer Stellung (Lichess-Datenbank mit dem Prognose-Filter) */
  fetchStat(fen: string, abbruch: () => boolean): Promise<Stat | null>;
  progress(phase: string, sfCount: number, requests: number): void;
  aborted(): boolean;
  /** Zwischenstand sichern (jede Minute) */
  save(d: ProgData): Promise<void>;
}

const fenOf = (p: Position) => makeFen(p.toSetup());

function after(b: Position, uci: string): Position | null {
  const m = parseUci(uci);
  if (!m || !b.isLegal(m)) return null;
  const nb = b.clone();
  nb.play(m);
  return nb;
}

function sanOf(b: Position, uci: string): string {
  const m = parseUci(uci);
  return m ? makeSanSafe(b, m) : uci;
}
function makeSanSafe(b: Position, m: ReturnType<typeof parseUci> & object) {
  try {
    return makeSan(b, m);
  } catch {
    return makeUci(m);
  }
}

export async function compute(games: GameEntry[], idx: RepIndex, data: ProgData, deps: Deps): Promise<ProgData> {
  const { evals, beste, wurzel, stats } = data;
  let sfCount = 0;
  let requests = 0;
  let phase = '';
  let savedAt = Date.now();

  // Leon 22.12.: mehrere Partien gleichzeitig, damit Stockfish rechnet, während die Datenbank antwortet (und umgekehrt).
  // Fragen zwei Partien dieselbe Stellung, wartet die zweite auf die Antwort der ersten.
  let schluss = false;
  const halt = () => schluss || deps.aborted();
  const offen = new Map<string, Promise<unknown>>();
  function einmal<T>(k: string, f: () => Promise<T>): Promise<T> {
    let p = offen.get(k) as Promise<T> | undefined;
    if (!p) {
      p = f().finally(() => offen.delete(k));
      offen.set(k, p);
    }
    return p;
  }

  let lastYield = Date.now();
  const check = async () => {
    // lange Rechnungen aus dem Zwischenspeicher laufen sonst ohne Pause und frieren die Seite ein
    if (Date.now() - lastYield > 40) {
      await schlaf(0);
      lastYield = Date.now();
    }
    if (halt()) throw new Aborted();
    if (Date.now() - savedAt > 60000) {
      savedAt = Date.now();
      await deps.save(data);
    }
  };

  async function analyse(b: Position): Promise<[number, string | null]> {
    const k = epd(b);
    if (b.isEnd()) {
      const o = b.outcome();
      return [o?.winner === 'white' ? 1000 : o?.winner === 'black' ? -1000 : 0, null];
    }
    if (k in evals && k in beste) return [evals[k], beste[k]];
    return einmal('sf|' + k, async () => {
      await check();
      const r = await deps.evalOnce(fenOf(b), MOVETIME);
      sfCount++;
      evals[k] = r.cp;
      beste[k] = r.best;
      deps.progress(phase, sfCount, requests);
      return [r.cp, r.best] as [number, string | null];
    });
  }
  const wSf = async (b: Position, white: boolean) => winChance((await analyse(b))[0], white);

  async function statistik(b: Position): Promise<Stat | null> {
    const k = epd(b);
    if (k in stats) return stats[k];
    return einmal('db|' + k, async () => {
      await check();
      const st = await deps.fetchStat(fenOf(b), halt);
      requests++;
      deps.progress(phase, sfCount, requests);
      return (stats[k] = st);
    });
  }

  async function shares(b: Position): Promise<Map<string, number>> {
    const st = await statistik(b);
    const out = new Map<string, number>();
    if (!st || st.summe < 20) return out;
    for (const [u, w, d, s] of st.zuege) if (after(b, u)) out.set(u, (w + d + s) / st.summe);
    return out;
  }

  function dbValue(st: Stat | null, white: boolean): number | null {
    if (!st) return null;
    let w = 0;
    let d = 0;
    let n = 0;
    for (const [, ww, dd, ss] of st.zuege) {
      w += ww;
      d += dd;
      n += ww + dd + ss;
    }
    if (n < DB_MIN) return null;
    const p = ((w + d / 2) / n) * 100;
    return white ? p : 100 - p;
  }
  const dbW = async (b: Position, white: boolean) => (b.isEnd() ? null : dbValue(await statistik(b), white));

  const bucket = (p: number) => Math.floor(-Math.log2(Math.max(p, 1e-9)));
  const memoRep = new Map<string, [number, number]>();
  const memoFree = new Map<string, number>();

  /** (Gewinnchance %, Ø Halbzüge bis zum Ende), wenn du ab b dein Repertoire spielst. */
  async function wertRep(farbe: Color, b: Position, p: number, depth = 0): Promise<[number, number]> {
    await check();
    const white = farbe === 'white';
    const k = `${farbe}|${epd(b)}|${bucket(p)}`;
    const hit = memoRep.get(k);
    if (hit) return hit;
    const rep = idx[farbe];
    let w: [number, number];
    if ((b.turn === 'white') === white) {
      const moves = [...(rep.get(epd(b)) ?? [])].filter((u) => after(b, u));
      if (!moves.length) w = [await wSf(b, white), 0];
      else {
        const ws: [number, number][] = [];
        for (const u of moves) ws.push(await wertRep(farbe, after(b, u)!, p, depth + 1));
        w = [ws.reduce((a, x) => a + x[0], 0) / ws.length, 1 + ws.reduce((a, x) => a + x[1], 0) / ws.length];
      }
    } else {
      // Gegnerzüge, nach denen dein Repertoire weitergeht
      const kids = new Map<string, Position>();
      for (const u of rep.get(epd(b)) ?? []) {
        const nb = after(b, u);
        if (nb && (rep.get(epd(nb))?.size ?? 0) > 0) kids.set(u, nb);
      }
      const share = kids.size && p >= P_MIN && depth <= 60 ? await shares(b) : new Map<string, number>();
      if (!kids.size || p < P_MIN || depth > 60) w = [await wSf(b, white), 0];
      else {
        let covered = new Map([...kids.keys()].map((u) => [u, share.get(u) ?? 0]));
        let sum = [...covered.values()].reduce((a, b) => a + b, 0);
        let rest: number;
        if (sum <= 0) {
          covered = new Map([...kids.keys()].map((u) => [u, 1 / kids.size]));
          sum = 1;
          rest = 0;
        } else rest = Math.max(0, 1 - sum);
        let sw = 0;
        let stt = 0;
        for (const [u, nb] of kids) {
          const a = covered.get(u)!;
          if (p * a < P_MIN) {
            rest += a;
            sum -= a;
          } else if (a > 0) {
            const x = await wertRep(farbe, nb, p * a, depth + 1);
            sw += a * x[0];
            stt += a * (1 + x[1]);
          }
        }
        if (rest > 0) sw += rest * (await wSf(b, white));
        w = [sw / (sum + rest), stt / (sum + rest)];
      }
    }
    memoRep.set(k, w);
    return w;
  }
  /** Gewinnchance ohne Repertoire: Gegner nach Statistik, du spielst Stockfishs besten Zug. */
  async function wertFrei(farbe: Color, b: Position, p: number, rest: number): Promise<number> {
    await check();
    const white = farbe === 'white';
    const k = `${farbe}|${epd(b)}|${bucket(p)}|${rest}`;
    const hit = memoFree.get(k);
    if (hit !== undefined) return hit;
    let w: number;
    if (rest <= 0 || p < P_MIN || b.isEnd()) w = await wSf(b, white);
    else if ((b.turn === 'white') === white) {
      const [cp, best] = await analyse(b);
      const nb = best ? after(b, best) : null;
      w = nb ? await wertFrei(farbe, nb, p, rest - 1) : winChance(cp, white);
    } else {
      const sh = await shares(b);
      if (!sh.size) w = await wSf(b, white);
      else {
        let sum = [...sh.values()].reduce((a, b) => a + b, 0);
        let r = Math.max(0, 1 - sum);
        let sw = 0;
        for (const [u, a] of sh) {
          if (p * a < P_MIN) {
            r += a;
            sum -= a;
            continue;
          }
          sw += a * (await wertFrei(farbe, after(b, u)!, p * a, rest - 1));
        }
        if (r > 0) sw += r * (await wSf(b, white));
        w = sw / (sum + r);
      }
    }
    memoFree.set(k, w);
    return w;
  }

  async function bestPlay(b: Position, moves: string[]): Promise<Record<string, number>> {
    const k = epd(b) + '|' + [...moves].sort().join(',');
    if (wurzel[k]) return wurzel[k];
    return einmal('wurzel|' + k, async () => {
      await check();
      const r = await deps.evalOnce(fenOf(b), MOVETIME * 2, moves);
      sfCount++;
      const out = { ...r.byMove };
      for (const u of moves) if (!(u in out)) out[u] = (await analyse(after(b, u)!))[0];
      return (wurzel[k] = out);
    });
  }

  // Ausbeute der Datenbank am Repertoire-Ende jeder Partie (für den Vergleich mit Stockfish)
  const ende: Record<string, number> = {};
  // Leon 13.12.: lief mit einer Abfrage je Partie (1700 Partien → Lichess bremst minutenlang).
  // Jetzt: kürzere Partien zuerst (ihre Endstellungen sind oft Vorgänger der längeren), und eine Abfrage
  // nur, wenn kein schon bekannter Vorgänger zeigt, dass zu wenige Datenbank-Partien diesen Weg gingen.
  const mitEnde = deps.mitDb
    ? games.filter((g) => g.check && g.check.status !== 'nicht_im_rep').sort((a, b) => a.check!.halbzuege - b.check!.halbzuege)
    : [];
  let nEnde = 0;
  let nDev = 0;
  const melden = () => {
    // beide Teile laufen nebeneinander; gezeigt wird der längere (Stockfish), am Ende der Rest der Datenbank
    phase = nDev < dev.length ? `${nDev}/${dev.length}` : `${nEnde}/${mitEnde.length} (DB)`;
    deps.progress(phase, sfCount, requests);
  };
  const endeRechnen = async (g: GameEntry) => {
    const b = Chess.default();
    let ok = true;
    let zuWenig = false;
    for (const san of g.moves.split(' ').filter(Boolean).slice(0, g.check!.halbzuege)) {
      const m = parseSan(b, san);
      if (!m) {
        ok = false;
        break;
      }
      if (!zuWenig) {
        const k = epd(b);
        if (k in stats) {
          const st = stats[k];
          const z = st?.zuege.find(([u]) => u === makeUci(m));
          // weniger als DB_MIN Partien über diesen Zug (oder Stellung unbekannt) → am Ende ebenfalls zu wenige
          // (fehlt der Zug in der Liste: bei voller Liste – 30 Züge – höchstens so oft wie der seltenste gelistete, sonst nie gespielt)
          const n = (x: [string, number, number, number]) => x[1] + x[2] + x[3];
          if (!st || st.summe < DB_MIN) zuWenig = true;
          else if (z) zuWenig = n(z) < DB_MIN;
          else zuWenig = st.zuege.length < 30 || Math.min(...st.zuege.map(n)) < DB_MIN;
        }
      }
      b.play(m);
    }
    if (!ok || zuWenig) return;
    const d = await dbW(b, g.farbe === 'white');
    if (d !== null) ende[g.id] = Math.round(d * 100) / 100;
  };

  const dev = games
    .filter((g) => g.check?.status === 'abweichung')
    .sort((a, b) => b.zeit_ms - a.zeit_ms);
  const spiele: Record<string, Spiel> = {};
  const abweichungRechnen = async (g: GameEntry) => {
    const sans = g.moves.split(' ').filter(Boolean);
    const r = g.check!.halbzuege;
    if (r >= sans.length) return;
    const b = Chess.default();
    let ok = true;
    for (const s of sans.slice(0, r)) {
      const m = parseSan(b, s);
      if (!m) {
        ok = false;
        break;
      }
      b.play(m);
    }
    if (!ok) return;
    const white = g.farbe === 'white';
    const repMoves = [...(idx[g.farbe].get(epd(b)) ?? [])].filter((u) => after(b, u));
    const pm = parseSan(b, sans[r]);
    if ((b.turn === 'white') !== white || !repMoves.length || !pm) return;
    const played = makeUci(pm);
    if (repMoves.includes(played)) return;
    const vor = await wSf(b, white);
    const nb = after(b, played)!;
    const [fikt, depth] = await wertRep(g.farbe, b, 1);
    const horizont = Math.max(0, Math.min(HORIZON_MAX, Math.round(depth) - 1));
    const nach = await wertFrei(g.farbe, nb, 1, horizont);
    const cps = await bestPlay(b, [...repMoves, played]);
    const fiktSf = repMoves.reduce((a, u) => a + winChance(cps[u], white), 0) / repMoves.length;
    const nachSf = winChance(cps[played], white);
    const repDb: number[] = [];
    for (const u of deps.mitDb ? repMoves : []) {
      const x = await dbW(after(b, u)!, white);
      if (x !== null) repDb.push(x);
    }
    let fiktDb = repDb.length ? repDb.reduce((a, b) => a + b, 0) / repDb.length : null;
    const nachDb = fiktDb !== null ? await dbW(nb, white) : null;
    if (nachDb === null) fiktDb = null;
    const r2 = (x: number) => Math.round(x * 100) / 100;
    spiele[g.id] = {
      vor: r2(vor),
      fikt: r2(fikt),
      nach: r2(nach),
      fikt_sf: r2(fiktSf),
      nach_sf: r2(nachSf),
      fikt_db: fiktDb === null ? null : r2(fiktDb),
      nach_db: nachDb === null ? null : r2(nachDb),
      horizont,
      ply: r,
      stellung: r ? pathText(sans, r) : '',
      rep: repMoves.map((u) => sanOf(b, u)).join(', '),
      gespielt: sans[r],
    };
  };

  /** ein Fehler beendet beide Teile sofort, nicht erst nach den schon begonnenen Partien */
  const oderSchluss = async (f: () => Promise<unknown>) => {
    try {
      await f();
    } catch (e) {
      schluss = true;
      throw e;
    }
  };
  melden();
  let start: number | null = null;
  const teile = [
    parallel(dev, GLEICHZEITIG, halt, (g) =>
      oderSchluss(async () => {
        await abweichungRechnen(g);
        nDev++;
        melden();
      }),
    ),
    oderSchluss(async () => {
      if (deps.mitDb) start = dbValue(await statistik(Chess.default()), true);
      // nacheinander: so spart jede Antwort Abfragen bei den längeren Partien
      for (const g of mitEnde) {
        await check();
        await endeRechnen(g);
        nEnde++;
        melden();
      }
    }),
  ];
  const erg = await Promise.allSettled(teile);
  const schief = erg.filter((x): x is PromiseRejectedResult => x.status === 'rejected').map((x) => x.reason);
  if (schief.length) throw schief.find((x) => !(x instanceof Aborted)) ?? schief[0];
  if (deps.aborted()) throw new Aborted();
  data.ende = ende;
  data.start = start;
  data.spiele = spiele;
  data.zeit = Date.now();
  return data;
}

// ------------------------------------------------------------------ Teil 2: Auswertung

export interface Block {
  key: string;
  n: number;
  dev: number;
  dAbw: number | null;
  p: number;
  pNew: number;
  elo: number;
  /** 95-%-Spanne der Elo-Zahl */
  spanne: [number, number] | null;
}

export function part2(p1: ReturnType<typeof part1>, data: ProgData, quelle: 'db' | 'sf') {
  const spiele = data.spiele ?? {};
  const alle = p1.all;
  if (!alle.length) return null;
  const kSf = p1.k !== null && p1.k > 0 ? p1.k : 1;
  const kDb = p1.kDb !== null && p1.kDb > 0 ? p1.kDb : kSf;
  const kOf = (liste: (number | null)[], ply: number | null, rueckfall: number) => {
    if (ply === null) return rueckfall;
    const s = liste[depthIdx(ply)];
    return s !== null && s > 0 ? s : rueckfall;
  };
  const stSf = p1.byDepth.map((x) => x.k);
  const stDb = p1.byDepth.map((x) => x.kDb);
  // Datenbank misst direkt nach dem Zug, Stockfish am Ende der Fortsetzung (Steigung des passenden Tiefenbereichs)
  const werteVon = (x: Spiel): [number, number, number, boolean] => {
    const r = x.ply ?? null;
    if (quelle === 'db' && x.fikt_db !== null && x.nach_db !== null) return [x.fikt_db, x.nach_db, kOf(stDb, r === null ? null : r + 1, kDb), true];
    return [x.fikt, x.nach, kOf(stSf, r === null ? null : r + 1 + (x.horizont ?? 0), kSf), false];
  };
  const pts = (g: GameEntry) => points(g)!;
  const faktoren = steigungsFaktoren(p1.werte, p1.k);
  const pNow = alle.reduce((a, g) => a + pts(g), 0) / alle.length;

  const block = (key: string, list: GameEntry[]): Block | null => {
    if (!list.length) return null;
    const abw = list.filter((g) => spiele[g.id]).map((g) => werteVon(spiele[g.id]));
    const dAbw = abw.length ? abw.reduce((a, [f, n]) => a + f - n, 0) / abw.length : null;
    const dPkt = abw.reduce((a, [f, n, k]) => a + k * (f - n), 0) / list.length / 100;
    const p = list.reduce((a, g) => a + pts(g), 0) / list.length;
    const pNew = Math.min(0.99, Math.max(0.01, p + dPkt));
    const je = list.map((g) => {
      const x = spiele[g.id];
      if (!x) return 0;
      const [f, n, k] = werteVon(x);
      return (k * (f - n)) / 100;
    });
    const sp = abw.length
      ? spanne(list.length, (nr, b) => {
          let s = 0;
          let d = 0;
          for (const i of nr) {
            s += pts(list[i]);
            d += je[i];
          }
          return eloFrom(begrenzt((s + d * (faktoren[b] ?? 1)) / nr.length)) - eloFrom(begrenzt(s / nr.length));
        })
      : null;
    return { key, n: list.length, dev: abw.length, dAbw, p, pNew, elo: eloFrom(pNew) - eloFrom(p), spanne: sp };
  };
  const blocks = [
    block('pg.all', alle),
    block('ed.white', alle.filter((g) => g.farbe === 'white')),
    block('ed.black', alle.filter((g) => g.farbe === 'black')),
    ...TEMPOS.map((tp) => block(tp, alle.filter((g) => g.tempo === tp))),
  ].filter((b): b is Block => b !== null);

  const roh = alle.filter((g) => spiele[g.id]).map((g) => spiele[g.id]);
  let summary = null;
  if (roh.length) {
    const n = roh.length;
    const w = roh.map(werteVon);
    const dPkt = w.reduce((a, [f, n_, k]) => a + k * (f - n_), 0) / alle.length / 100;
    const pNew = Math.min(0.99, Math.max(0.01, pNow + dPkt));
    summary = {
      n,
      total: alle.length,
      fikt: w.reduce((a, x) => a + x[0], 0) / n,
      nach: w.reduce((a, x) => a + x[1], 0) / n,
      fiktSf: roh.reduce((a, x) => a + x.fikt_sf, 0) / n,
      nachSf: roh.reduce((a, x) => a + x.nach_sf, 0) / n,
      dAll: w.reduce((a, [f, n_]) => a + f - n_, 0) / alle.length,
      dPkt: dPkt * 100,
      pNow: pNow * 100,
      pNew: pNew * 100,
      elo: eloFrom(pNew) - eloFrom(pNow),
      nDb: w.filter((x) => x[3]).length,
    };
  }

  // Wo die Abweichungen am meisten kosten (nach Stellung)
  const by = new Map<string, { farbe: Color; stellung: string; list: [GameEntry, Spiel][] }>();
  for (const g of alle) {
    const x = spiele[g.id];
    if (!x) continue;
    const k = g.farbe + '|' + x.stellung;
    if (!by.has(k)) by.set(k, { farbe: g.farbe, stellung: x.stellung, list: [] });
    by.get(k)!.list.push([g, x]);
  }
  const delta = (x: Spiel) => {
    const [f, n] = werteVon(x);
    return f - n;
  };
  const pktOf = (l: [GameEntry, Spiel][]) => l.reduce((a, [, x]) => a + werteVon(x)[2] * delta(x), 0) / alle.length / 100;
  const pktAll = [...by.values()].reduce((a, v) => a + Math.max(0, pktOf(v.list)), 0);
  const costly = [...by.values()]
    .sort((a, b) => pktOf(b.list) - pktOf(a.list))
    .slice(0, 15)
    .map((v) => {
      const played = new Map<string, number>();
      for (const [, x] of v.list) played.set(x.gespielt, (played.get(x.gespielt) ?? 0) + 1);
      return {
        farbe: v.farbe,
        stellung: v.stellung,
        rep: v.list[0][1].rep,
        played: [...played.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
        games: v.list.slice(0, 6).map(([g, x]) => ({ link: g.link, san: x.gespielt })),
        n: v.list.length,
        d: v.list.reduce((a, [, x]) => a + delta(x), 0) / v.list.length,
        dSf: v.list.reduce((a, [, x]) => a + x.fikt_sf - x.nach_sf, 0) / v.list.length,
        share: pktAll > 0 ? (pktOf(v.list) / pktAll) * 100 : 0,
        elo: eloFrom(Math.min(0.99, Math.max(0.01, pNow + pktOf(v.list)))) - eloFrom(pNow),
      };
    });
  return { blocks, summary, costly };
}

/** _prog_zahl im alten Programm: ab 10 ganzzahlig, ab 1 eine Stelle, darunter zwei gültige Stellen; Deutsch mit Komma */
export function fmt(x: number, sign = false, en = false): string {
  const a = Math.abs(x);
  let digits = 0;
  if (a > 0 && a < 1) digits = Math.max(2, 1 - Math.floor(Math.log10(a)));
  else if (a >= 1 && a < 10) digits = 1;
  const s = (sign && x >= 0 ? '+' : '') + fxp(x, digits);
  return en ? s : s.replace('.', ',');
}
