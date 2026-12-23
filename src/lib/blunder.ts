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

// ---------- Lernstand: Wiederholung in wachsenden Abständen (Leon 20.12.: Reihenfolge wählbar) ----------

export interface Ergebnis {
  n: number;
  richtig: number;
  zuletzt: number;
  /** letzte Antwort richtig */
  ok: boolean;
  /** richtige Antworten in Folge (für die Abstände) */
  serie?: number;
  /** Stockfish hält den Partiezug doch für gut: nicht mehr zeigen */
  weg?: boolean;
}
export type Staende = Record<string, Ergebnis>;
export type Art = 'finden' | 'besser';
export type Reihe = 'sr' | 'neueste' | 'zufall';
const KEY = 'blunder-stand';
const TAG = 86400000;

export async function staendeLaden(): Promise<Staende> {
  return ((await get<Staende>(KEY)) ?? {}) as Staende;
}
export async function ergebnisMerken(st: Staende, modus: Art, id: string, ok: boolean) {
  const k = `${modus}|${id}`;
  const e = st[k] ?? { n: 0, richtig: 0, zuletzt: 0, ok: false };
  st[k] = { n: e.n + 1, richtig: e.richtig + (ok ? 1 : 0), zuletzt: Date.now(), ok, serie: ok ? (e.serie ?? 0) + 1 : 0 };
  await set(KEY, JSON.parse(JSON.stringify(st)));
}

export async function weglegen(st: Staende, modus: Art, id: string) {
  st[`${modus}|${id}`] = { n: 0, richtig: 0, zuletzt: Date.now(), ok: true, weg: true };
  await set(KEY, JSON.parse(JSON.stringify(st)));
}

/** fällig ab: falsch → sofort, richtig → 1, 3, 7, 15, 30 … Tage nach dem letzten Mal */
export function faelligAb(e: Ergebnis | undefined): number {
  if (!e) return 0;
  if (!e.ok) return e.zuletzt;
  const serie = e.serie ?? 1;
  return e.zuletzt + Math.min(120, 2 ** serie - 1) * TAG;
}

export const offeneFaelle = (faelle: Fall[], st: Staende, modus: Art) => faelle.filter((f) => !st[`${modus}|${f.id}`]?.weg);

/**
 * Nächste Übung.
 * sr: nie gesehene (neueste zuerst), dann fällige (falsch beantwortete zuerst), sonst die als nächste fällige.
 * neueste: die neueste Partie zuerst, gesehene erst, wenn alle gesehen sind.
 * zufall: irgendeine.
 */
export function naechster(faelle: Fall[], st: Staende, modus: Art, ausser?: string, reihe: Reihe = 'sr'): Fall | null {
  const offen = offeneFaelle(faelle, st, modus);
  let kand = offen.filter((f) => f.id !== ausser);
  if (!kand.length) kand = offen;
  if (!kand.length) return null;
  const e = (f: Fall) => st[`${modus}|${f.id}`];
  if (reihe === 'zufall') return kand[Math.floor(Math.random() * kand.length)];
  if (reihe === 'neueste') {
    const neu = kand.filter((f) => !e(f));
    const liste = (neu.length ? neu : kand).sort((a, b) => b.partie.zeit_ms - a.partie.zeit_ms || a.ply - b.ply);
    return liste[0];
  }
  const jetzt = Date.now();
  const rang = (f: Fall): [number, number] => {
    const x = e(f);
    if (!x) return [0, -f.partie.zeit_ms];
    const ab = faelligAb(x);
    if (ab <= jetzt) return [x.ok ? 2 : 1, ab];
    return [3, ab];
  };
  return kand.map((f) => [f, rang(f)] as const).sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1])[0][0];
}

export function zaehlen(st: Staende, modus: Art): { n: number; richtig: number } {
  let n = 0;
  let richtig = 0;
  for (const [k, e] of Object.entries(st))
    if (k.startsWith(modus + '|')) {
      n += e.n;
      richtig += e.richtig;
    }
  return { n, richtig };
}

/** fällige Übungen (für die Zahl im Kopf bei „Wiederholung“) */
export const anzahlFaellig = (faelle: Fall[], st: Staende, modus: Art) => offeneFaelle(faelle, st, modus).filter((f) => faelligAb(st[`${modus}|${f.id}`]) <= Date.now()).length;

// ---------- Vorberechnung (Leon 20.12.: Pfeile bei „Welcher Zug ist besser?“ nicht jedes Mal neu rechnen) ----------

export interface Vorbereitet {
  /** bester Zug laut Stockfish */
  best: string | null;
  /** Bewertung (cp aus Sicht von Weiß) für Partiezug und besten Zug */
  werte: Record<string, number>;
}
export type Ev = (fen: string, movetime: number, moves?: string[], multipv?: number) => Promise<{ best: string | null; byMove: Record<string, number>; cp: number }>;
/** Eigenen Zug mit dem besten vergleichen: gut ist, was höchstens 5 Prozentpunkte Gewinnchance kostet. */
export async function zugPruefen(ev: Ev, fen: string, u: string, best: string | null, ms = 1200): Promise<{ ok: boolean; best: string; cp: number; cpBest: number }> {
  const b = best ?? (await ev(fen, ms, undefined, 1)).best ?? u;
  const r = await ev(fen, ms, [...new Set([u, b])]);
  const vz = fen.split(' ')[1] === 'w' ? 1 : -1;
  const cp = r.byMove[u] ?? r.cp;
  const cpBest = r.byMove[b] ?? r.cp;
  return { ok: u === b || wp(vz * cp) >= wp(vz * cpBest) - 5, best: b, cp, cpBest };
}
const VOR = 'blunder-vor';
let vorCache: Record<string, Vorbereitet> | null = null;

export async function vorLaden(): Promise<Record<string, Vorbereitet>> {
  vorCache ??= (await get<Record<string, Vorbereitet>>(VOR)) ?? {};
  return vorCache;
}
export async function vorbereitet(id: string): Promise<Vorbereitet | null> {
  return (await vorLaden())[id] ?? null;
}

/** Stockfish rechnet beide Züge einmal; danach liegt das Ergebnis im Browser. */
export async function vorbereiten(f: Fall, ev: Ev): Promise<Vorbereitet> {
  const da = await vorbereitet(f.id);
  if (da) return da;
  const fen = f.fens[f.ply];
  const gespielt = f.uci[f.ply];
  const r1 = await ev(fen, 1500, undefined, 1);
  const best = r1.best;
  const werte: Record<string, number> = {};
  if (best && best !== gespielt) Object.assign(werte, (await ev(fen, 1500, [gespielt, best])).byMove);
  const v = { best, werte };
  const c = await vorLaden();
  c[f.id] = v;
  await set(VOR, JSON.parse(JSON.stringify(c)));
  return v;
}

/** Für die neuesten Partien vorrechnen (nach dem Partien-Check und im Hintergrund des Trainers). */
export async function neuesteVorbereiten(faelle: Fall[], ev: Ev, max = 30, abbruch: () => boolean = () => false, fortschritt?: (i: number, n: number) => void) {
  const c = await vorLaden();
  const todo = [...faelle].filter((f) => !c[f.id]).sort((a, b) => b.partie.zeit_ms - a.partie.zeit_ms).slice(0, max);
  for (const [i, f] of todo.entries()) {
    if (abbruch()) return;
    fortschritt?.(i + 1, todo.length);
    await vorbereiten(f, ev);
  }
}
