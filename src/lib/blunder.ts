// „Blunder finden“ und „Welcher Zug ist besser?“ (Leon 19./20.12., Idee nach bitochess):
// Übungen aus den eigenen, schon bewerteten Partien (Lichess-Analyse oder eigener Stockfish im Partien-Check).
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { GameEntry } from './games';
import { get, set } from './db';

/** Gewinnchance in % aus cp (Sicht der Seite), Lichess-Formel */
export const wp = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1);

export interface Fall {
  /** `${partie}:${ply}` */
  id: string;
  partie: GameEntry;
  /** Halbzug-Index des eigenen Fehlers (0 = erster Zug der Partie) */
  ply: number;
  /** alle Züge der Partie in UCI (chessops) und SAN bis kurz nach dem Fehler */
  uci: string[];
  san: string[];
  /** Stellungen vor jedem Halbzug (FEN), fens[i] = vor Zug i */
  fens: string[];
  /** Gewinnchance aus eigener Sicht vor und nach dem Fehler */
  vor: number;
  nach: number;
}

/** Bewertung nach `ply` Halbzügen aus Sicht von Weiß (ply 0 = Grundstellung) */
function cpNach(g: GameEntry, ply: number): number | null {
  if (ply === 0) return 20;
  const k = g.evals;
  if (k && ply <= k.length && k[ply - 1] !== null && k[ply - 1] !== undefined) return k[ply - 1]!;
  return g.evals_lokal?.[ply] ?? null;
}

/**
 * Eigene Fehler aus allen bewerteten Partien.
 * minAbfall: Verlust an Gewinnchance in Prozentpunkten (Blunder 20, Fehler 10); vorher nicht schon klar verloren.
 */
export function faelleSuchen(partien: GameEntry[], minAbfall: number): Fall[] {
  const out: Fall[] = [];
  for (const g of partien) {
    if (!g.id || (!g.evals?.length && !g.evals_lokal)) continue;
    const sans = g.moves.split(' ').filter(Boolean);
    const pos = Chess.default();
    const uci: string[] = [];
    const san: string[] = [];
    const fens: string[] = [];
    for (const s of sans) {
      const m = parseSan(pos, s);
      if (!m) break;
      fens.push(makeFen(pos.toSetup()));
      uci.push(makeUci(m));
      san.push(s);
      pos.play(m);
    }
    const vz = g.farbe === 'white' ? 1 : -1;
    const erste = g.farbe === 'white' ? 0 : 1;
    for (let ply = Math.max(erste, 6 + erste); ply < uci.length; ply += 2) {
      const a = cpNach(g, ply);
      const b = cpNach(g, ply + 1);
      if (a === null || b === null) continue;
      const vor = wp(vz * a);
      const nach = wp(vz * b);
      if (vor < 30 || vor - nach < minAbfall) continue;
      out.push({ id: `${g.id}:${ply}`, partie: g, ply, uci, san, fens, vor, nach });
    }
  }
  return out;
}

// ---------- Lernstand: was schon gelöst wurde, kommt seltener ----------

export interface Ergebnis {
  n: number;
  richtig: number;
  zuletzt: number;
  /** letzte Antwort richtig */
  ok: boolean;
  /** Stockfish hält den Partiezug doch für gut: nicht mehr zeigen */
  weg?: boolean;
}
export type Staende = Record<string, Ergebnis>;
const KEY = 'blunder-stand';

export async function staendeLaden(): Promise<Staende> {
  return ((await get<Staende>(KEY)) ?? {}) as Staende;
}
export async function ergebnisMerken(st: Staende, modus: 'finden' | 'besser', id: string, ok: boolean) {
  const k = `${modus}|${id}`;
  const e = st[k] ?? { n: 0, richtig: 0, zuletzt: 0, ok: false };
  st[k] = { n: e.n + 1, richtig: e.richtig + (ok ? 1 : 0), zuletzt: Date.now(), ok };
  await set(KEY, JSON.parse(JSON.stringify(st)));
}

export async function weglegen(st: Staende, modus: 'finden' | 'besser', id: string) {
  st[`${modus}|${id}`] = { n: 0, richtig: 0, zuletzt: Date.now(), ok: true, weg: true };
  await set(KEY, JSON.parse(JSON.stringify(st)));
}

/** Nächste Übung: zuerst nie gesehene (neueste Partien zuerst), dann falsch beantwortete, dann die am längsten nicht gesehenen */
export function naechster(faelle: Fall[], st: Staende, modus: 'finden' | 'besser', ausser?: string): Fall | null {
  const offen = faelle.filter((f) => !st[`${modus}|${f.id}`]?.weg);
  let kandidaten = offen.filter((f) => f.id !== ausser);
  if (!kandidaten.length) kandidaten = offen;
  if (!kandidaten.length) return null;
  const rang = (f: Fall) => {
    const e = st[`${modus}|${f.id}`];
    if (!e) return [0, -f.partie.zeit_ms];
    if (!e.ok) return [1, e.zuletzt];
    return [2, e.zuletzt];
  };
  const sortiert = kandidaten
    .map((f) => [f, rang(f)] as const)
    .sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1]);
  // etwas Abwechslung unter den ersten fünf
  const top = sortiert.slice(0, 5).filter((x) => x[1][0] === sortiert[0][1][0]);
  return top[Math.floor(Math.random() * top.length)][0];
}

export function zaehlen(st: Staende, modus: 'finden' | 'besser'): { n: number; richtig: number } {
  let n = 0;
  let richtig = 0;
  for (const [k, e] of Object.entries(st))
    if (k.startsWith(modus + '|')) {
      n += e.n;
      richtig += e.richtig;
    }
  return { n, richtig };
}
