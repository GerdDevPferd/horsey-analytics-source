// „Blunder finden“ und „Welcher Zug ist besser?“ (Leon 19./20.12., Idee nach bitochess):
// Übungen aus den eigenen, schon bewerteten Partien (Lichess-Analyse oder eigener Stockfish im Partien-Check).
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import type { Key } from '@lichess-org/chessground/types';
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
export const faelleSuchen = (partien: GameEntry[], minAbfall: number): Fall[] => zuegeMit(partien, (vor, nach) => vor >= 30 && vor - nach >= minAbfall);

/** eigene Züge ab dem 4. Zug, deren Gewinnchance davor und danach passt */
function zuegeMit(partien: GameEntry[], passt: (vor: number, nach: number) => boolean): Fall[] {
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
      if (!passt(vor, nach)) continue;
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

export interface Menschlich {
  u: string;
  /** Anteil der Spieler auf deinem Level, 0..1 */
  p: number;
  quelle: 'maia' | 'db';
}
export interface Vorbereitet {
  /** bester Zug laut Stockfish */
  best: string | null;
  /** Bewertung (cp aus Sicht von Weiß) für Partiezug, besten Zug, Falle und zweiten guten Zug */
  werte: Record<string, number>;
  /** Seit 23.12. mit Fallen gerechnet (2); ältere Einträge kennen nur Partiezug und besten Zug */
  v?: 2;
  /** verlockender, aber falscher Zug und die Antwort des Gegners darauf */
  falle?: Menschlich & { antwort: string | null };
  /** zweiter falscher Zug: War der Partiezug gut, stehen damit trotzdem drei zur Wahl */
  falle2?: string;
  /** weiterer guter Zug, den Menschen eher finden als Stockfishs ersten */
  auchGut?: string;
}
/** liefert die Züge, die Menschen hier spielen, häufigste zuerst; null = gerade nicht verfügbar */
export type Menschen = (f: Fall) => Promise<Menschlich[] | null>;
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

const vorSichern = () => set(VOR, JSON.parse(JSON.stringify(vorCache)));
/** Verlust an Gewinnchance gegenüber dem besten der gerechneten Züge (Prozentpunkte, eigene Sicht) */
function verlust(f: Fall, werte: Record<string, number>, u: string): number {
  const vz = f.partie.farbe === 'white' ? 1 : -1;
  const eigen = (x: string) => wp(vz * werte[x]);
  return Math.max(...Object.keys(werte).map(eigen)) - eigen(u);
}
/** So viel muss ein falscher Zug kosten; so wenig darf ein guter kosten (Prozentpunkte) */
const FALSCH = 10;
const GUT = 3;
/** seltenere Züge verlocken niemanden */
const HAEUFIG = 0.05;

/** Stockfish rechnet die Züge zur Auswahl einmal; danach liegt das Ergebnis im Browser. */
export async function vorbereiten(f: Fall, ev: Ev, menschen?: Menschen): Promise<Vorbereitet> {
  const da = await vorbereitet(f.id);
  if (da?.v || (da && !menschen)) return da;
  const m = (await menschen?.(f)) ?? null;
  if (da && !m) return da;
  const fen = f.fens[f.ply];
  const gespielt = f.uci[f.ply];
  const best = da?.best ?? (await ev(fen, 1500, undefined, 1)).best;
  const haeufig = (m ?? []).filter((x) => x.p >= HAEUFIG).slice(0, 6);
  const v: Vorbereitet = { best, werte: {} };
  const zuege = [...new Set([gespielt, ...(best ? [best] : []), ...haeufig.map((x) => x.u)])];
  if (zuege.length > 1) v.werte = (await ev(fen, m ? 2000 : 1500, zuege)).byMove;
  if (m) {
    v.v = 2;
    // zusammen gerechnet liegt manchmal ein anderer Zug knapp vorn: ein Bester, zu dem die Zahlen passen
    v.best = Object.keys(v.werte).find((u) => verlust(f, v.werte, u) === 0) ?? best;
    const andere = haeufig.filter((x) => x.u !== gespielt && x.u in v.werte);
    const [falle, falle2] = andere.filter((x) => verlust(f, v.werte, x.u) >= FALSCH);
    if (falle) v.falle = { ...falle, antwort: await antwortAuf(fen, falle.u, ev) };
    if (falle2) v.falle2 = falle2.u;
    const gut = andere.find((x) => x.u !== v.best && verlust(f, v.werte, x.u) <= GUT);
    if (gut) v.auchGut = gut.u;
    const behalten = new Set([gespielt, v.best, falle?.u, falle2?.u, gut?.u]);
    v.werte = Object.fromEntries(Object.entries(v.werte).filter(([u]) => behalten.has(u)));
  }
  (await vorLaden())[f.id] = v;
  await vorSichern();
  return v;
}
async function antwortAuf(fen: string, u: string, ev: Ev): Promise<string | null> {
  const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  p.play(parseUci(u)!);
  return p.isEnd() ? null : (await ev(makeFen(p.toSetup()), 500, undefined, 1)).best;
}

export interface Wahl {
  /** zwei oder drei Züge in zufälliger Reihenfolge */
  optionen: string[];
  richtig: string;
}
/** Züge zur Auswahl; null = keine brauchbare Aufgabe (der Partiezug war gut, und es gibt keine Falle) */
export function wahl(f: Fall, v: Vorbereitet, zufall: () => number = Math.random): Wahl | null {
  const gespielt = f.uci[f.ply];
  if (!v.best) return null;
  let richtig: string;
  let falsche: string[];
  if (v.best === gespielt || verlust(f, v.werte, gespielt) < 5) {
    if (!v.falle) return null;
    richtig = gespielt;
    falsche = v.falle2 ? [v.falle.u, v.falle2] : [v.falle.u];
  } else {
    // nicht immer Stockfishs erste Wahl anbieten, sonst verrät sich der Computerzug
    richtig = v.auchGut && zufall() < 0.5 ? v.auchGut : v.best;
    falsche = v.falle ? [gespielt, v.falle.u] : [gespielt];
  }
  const optionen = [richtig, ...falsche];
  for (let i = optionen.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [optionen[i], optionen[j]] = [optionen[j], optionen[i]];
  }
  return { optionen, richtig };
}

const PINSEL = ['blue', 'purple', 'yellow'];
export const wahlPfeile = (w: Wahl, geloest: boolean) =>
  w.optionen.map((u, i) => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush: !geloest ? PINSEL[i] : u === w.richtig ? 'green' : 'red' }));

// ---------- Richtig gespielte Stellungen mit Falle: sonst wäre der eigene Zug immer der falsche
/** eigene gute Züge in umkämpften Stellungen, je Partie in fester zufälliger Reihenfolge */
export function guteZuege(g: GameEntry): Fall[] {
  const mische = (id: string) => [...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) * 2654435761 % 4294967296;
  return zuegeMit([g], (vor, nach) => vor >= 30 && vor <= 85 && vor - nach <= 2).sort((a, b) => mische(a.id) - mische(b.id));
}
/** schon geprüfte gute Züge, zu denen es eine Falle gibt */
export function guteMitFalle(partien: GameEntry[], vor: Record<string, Vorbereitet>): Fall[] {
  const je = new Set(Object.entries(vor).filter(([, v]) => v.falle).map(([id]) => id.slice(0, id.lastIndexOf(':'))));
  return partien.filter((g) => je.has(g.id)).flatMap((g) => guteZuege(g).filter((f) => vor[f.id]?.falle && wahl(f, vor[f.id])?.richtig === f.uci[f.ply]));
}
/** Höchstens `versuche` gute Züge dieser Partie prüfen, bis `ziel` mit Falle gefunden sind */
export async function guteSuchen(g: GameEntry, ev: Ev, menschen: Menschen, ziel: number, versuche: number, abbruch: () => boolean = () => false): Promise<Fall[]> {
  const out: Fall[] = [];
  let n = 0;
  for (const f of guteZuege(g)) {
    if (out.length >= ziel || n >= versuche || abbruch()) break;
    let v = await vorbereitet(f.id);
    if (!v?.v) {
      const m = await menschen(f);
      if (!m) break;
      // ohne zweiten Zug, den viele spielen würden, lohnt das Rechnen nicht
      if (!m.some((x) => x.u !== f.uci[f.ply] && x.p >= 2 * HAEUFIG)) continue;
      n++;
      v = await vorbereiten(f, ev, async () => m);
    }
    if (v.falle && wahl(f, v)?.richtig === f.uci[f.ply]) out.push(f);
  }
  return out;
}

/** Für die neuesten Partien vorrechnen (nach dem Partien-Check und im Hintergrund des Trainers). */
export async function neuesteVorbereiten(faelle: Fall[], ev: Ev, menschen: Menschen, max = 30, abbruch: () => boolean = () => false, fortschritt?: (i: number, n: number) => void) {
  const c = await vorLaden();
  const todo = [...faelle].filter((f) => !c[f.id]).sort((a, b) => b.partie.zeit_ms - a.partie.zeit_ms).slice(0, max);
  for (const [i, f] of todo.entries()) {
    if (abbruch()) return;
    fortschritt?.(i + 1, todo.length);
    await vorbereiten(f, ev, menschen);
  }
}
