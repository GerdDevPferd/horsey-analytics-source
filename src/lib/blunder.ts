// „Blunder finden“ und „Welcher Zug ist besser?“ (Leon 19./20.12., Idee nach bitochess):
// Übungen aus den eigenen, schon bewerteten Partien (Lichess-Analyse oder eigener Stockfish im Partien-Check).
import { Chess } from 'chessops/chess';
import { gewinnchance } from './gewinn';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import type { Key } from '@lichess-org/chessground/types';
import type { GameEntry } from './games';
import { aendern, get, set } from './db';
import { inSekunden, inTagen, tageBis } from './faelligkeit';
import { trEinst } from './trainer';

/** Gewinnchance in % aus cp (Sicht der Seite), Lichess-Formel */
export const wp = (cp: number) => gewinnchance(cp, 1000);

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
    // erst die Bewertungen: Die meisten Partien haben keinen passenden Zug und müssen nicht nachgespielt werden
    const vz = g.farbe === 'white' ? 1 : -1;
    const erste = g.farbe === 'white' ? 0 : 1;
    const treffer: { ply: number; vor: number; nach: number }[] = [];
    for (let ply = 6 + erste; ply < sans.length; ply += 2) {
      const a = cpNach(g, ply);
      const b = cpNach(g, ply + 1);
      if (a === null || b === null) continue;
      const vor = wp(vz * a);
      const nach = wp(vz * b);
      if (passt(vor, nach)) treffer.push({ ply, vor, nach });
    }
    if (!treffer.length) continue;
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
    for (const x of treffer) if (x.ply < uci.length) out.push({ id: `${g.id}:${x.ply}`, partie: g, ply: x.ply, uci, san, fens, vor: x.vor, nach: x.nach });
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
  /** Beginn des laufenden Abstands, wenn danach vor dem fälligen Tag noch einmal geübt wurde */
  seit?: number;
  /** Stockfish hält den Partiezug doch für gut: nicht mehr zeigen */
  weg?: boolean;
}
export type Staende = Record<string, Ergebnis>;
export type Art = 'finden' | 'besser';
export type Reihe = 'sr' | 'neueste' | 'zufall';
const KEY = 'blunder-stand';

export async function staendeLaden(): Promise<Staende> {
  return ((await get<Staende>(KEY)) ?? {}) as Staende;
}
/** einen Eintrag am gespeicherten Stand ändern; st bekommt dabei auch, was ein anderes Fenster eingetragen hat */
async function eintragen(st: Staende, k: string, f: (e: Ergebnis | undefined) => Ergebnis) {
  await aendern<Staende>(KEY, (alt) => {
    const neu = { ...(alt ?? {}) };
    neu[k] = f(neu[k]);
    Object.assign(st, neu);
    return neu;
  });
}
export const ergebnisMerken = (st: Staende, modus: Art, id: string, ok: boolean) => eintragen(st, `${modus}|${id}`, (e) => nachAntwort(e, ok));
export function nachAntwort(e: Ergebnis | undefined, ok: boolean, jetzt = Date.now()): Ergebnis {
  const neu: Ergebnis = { n: (e?.n ?? 0) + 1, richtig: (e?.richtig ?? 0) + (ok ? 1 : 0), zuletzt: jetzt, ok };
  // vor dem fälligen Tag richtig gelöst: Stufe und Termin bleiben, sonst reichte dreimal hintereinander für eine Woche
  if (ok && e?.ok && tageBis(jetzt, faelligAb(e)) >= 1) return { ...neu, serie: e.serie ?? 1, seit: e.seit ?? e.zuletzt };
  return { ...neu, serie: ok ? (e?.serie ?? 0) + 1 : 0 };
}

export const weglegen = (st: Staende, modus: Art, id: string) => eintragen(st, `${modus}|${id}`, () => ({ n: 0, richtig: 0, zuletzt: Date.now(), ok: true, weg: true }));

/** fällig ab: falsch → nach der eingestellten Zeit (Optionen › Trainer), richtig → 1, 3, 7, 15, 31 … Tage */
export function faelligAb(e: Ergebnis | undefined): number {
  if (!e) return 0;
  if (!e.ok) return inSekunden(e.zuletzt, trEinst.fehlerSek);
  return inTagen(e.seit ?? e.zuletzt, Math.min(120, 2 ** (e.serie ?? 1) - 1));
}

export const offeneFaelle = (faelle: Fall[], st: Staende, modus: Art) => faelle.filter((f) => !st[`${modus}|${f.id}`]?.weg);

/**
 * Nächste Übung.
 * sr: fällige (falsch beantwortete zuerst), dann nie gesehene (neueste zuerst), sonst die als nächste fällige.
 *   Mit neuen zuerst kam bei 100 Aufgaben die erste Wiederholung nach zehn Tagen statt nach einem (Prüfung vom 31.12.).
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
    if (!x) return [2, -f.partie.zeit_ms];
    const ab = faelligAb(x);
    if (ab <= jetzt) return [x.ok ? 1 : 0, ab];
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
  /** Bewertung (cp aus Sicht von Weiß) für Partiezug, besten Zug, falsche Züge und zweiten guten Zug */
  werte: Record<string, number>;
  /** mit den Zügen gerechnet, die Menschen spielen; fehlt = ohne Maia und Datenbank, später noch einmal versuchen */
  v?: 3;
  /** bis zu zwei falsche Züge neben dem Partiezug, die verlockenden zuerst; ältere Einträge haben keine */
  falsch?: Falsch[];
  /** weiterer guter Zug, den Menschen eher finden als Stockfishs ersten */
  auchGut?: string;
}
export interface Falsch {
  u: string;
  /** nur bei Fallen: So viele auf deinem Level spielen das */
  p?: number;
  quelle?: Menschlich['quelle'];
  /** Antwort des Gegners */
  antwort: string | null;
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

/** War der Partiezug gut? Dann ist er die richtige Antwort und braucht zwei falsche Züge neben sich, sonst einen. */
const partiezugGut = (f: Fall, v: Vorbereitet) => v.best === f.uci[f.ply] || verlust(f, v.werte, f.uci[f.ply]) < 5;

/** Stockfish rechnet die Züge zur Auswahl einmal; danach liegt das Ergebnis im Browser. */
export async function vorbereiten(f: Fall, ev: Ev, menschen?: Menschen): Promise<Vorbereitet> {
  const da = await vorbereitet(f.id);
  if (da?.v === 3) return da;
  const m = (await menschen?.(f)) ?? null;
  if (da?.falsch && !m) return da;
  const fen = f.fens[f.ply];
  const gespielt = f.uci[f.ply];
  const best = da?.best ?? (await ev(fen, 1500, undefined, 1)).best;
  const haeufig = (m ?? []).filter((x) => x.p >= HAEUFIG).slice(0, 6);
  const v: Vorbereitet = { best, werte: {} };
  const zuege = [...new Set([gespielt, ...(best ? [best] : []), ...haeufig.map((x) => x.u)])];
  if (zuege.length > 1) v.werte = (await ev(fen, m ? 2000 : 1500, zuege)).byMove;
  if (m) v.v = 3;
  // zusammen gerechnet liegt manchmal ein anderer Zug knapp vorn: ein Bester, zu dem die Zahlen passen
  v.best = Object.keys(v.werte).find((u) => verlust(f, v.werte, u) === 0) ?? best;
  const andere = haeufig.filter((x) => x.u !== gespielt && x.u in v.werte);
  const falsch: Omit<Falsch, 'antwort'>[] = andere.filter((x) => verlust(f, v.werte, x.u) >= FALSCH).slice(0, 2);
  const gut = andere.find((x) => x.u !== v.best && verlust(f, v.werte, x.u) <= GUT);
  if (gut) v.auchGut = gut.u;
  const behalten = new Set([gespielt, v.best, gut?.u, ...falsch.map((x) => x.u)]);
  const fehlen = v.best ? (partiezugGut(f, v) ? (falsch.length ? 2 : 0) : 1) - falsch.length : 0;
  if (fehlen > 0) {
    const mehr = await falscheSuchen(f, v, ev, new Set(zuege), (m ?? []).map((x) => x.u), fehlen);
    for (const [u, cp] of mehr) (v.werte[u] = cp), behalten.add(u), falsch.push({ u });
  }
  v.werte = Object.fromEntries(Object.entries(v.werte).filter(([u]) => behalten.has(u)));
  v.falsch = [];
  for (const x of falsch) v.falsch.push({ ...x, antwort: await antwortAuf(fen, x.u, ev) });
  (await vorLaden())[f.id] = v;
  await vorSichern();
  return v;
}
/** Es stehen immer drei Züge zur Wahl. Gibt es zu wenige Fallen, füllen andere falsche Züge auf: erst was Menschen ab
 *  und zu spielen, dann Schläge und Schachgebote, dann der Rest. */
async function falscheSuchen(f: Fall, v: Vorbereitet, ev: Ev, schon: Set<string>, menschlich: string[], n: number): Promise<[string, number][]> {
  const fen = f.fens[f.ply];
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const alle: string[] = [];
  for (const [from, ziele] of pos.allDests())
    for (const to of ziele) {
      const umwandlung = pos.board.get(from)?.role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0);
      alle.push(makeUci({ from, to, ...(umwandlung ? { promotion: 'queen' as const } : {}) }));
    }
  const auffaellig = (u: string) => {
    const p = pos.clone();
    p.play(parseUci(u)!);
    return p.isCheck() || p.board.occupied.size() < pos.board.occupied.size();
  };
  const rang = (u: string) => (menschlich.includes(u) ? menschlich.indexOf(u) - 1000 : auffaellig(u) ? 0 : 1);
  const kand = alle.filter((u) => !schon.has(u)).map((u) => ({ u, r: rang(u) })).sort((a, b) => a.r - b.r).map((x) => x.u);
  const out: [string, number][] = [];
  const knapp: { u: string; cp: number; weniger: number }[] = [];
  for (let i = 0; i < Math.min(kand.length, 24) && out.length < n; i += 8) {
    const teil = kand.slice(i, i + 8);
    const werte = { ...v.werte, ...(await ev(fen, 1200, teil)).byMove };
    for (const u of teil) {
      if (!(u in werte)) continue;
      const weniger = verlust(f, werte, u);
      if (weniger >= FALSCH) out.push([u, werte[u]]);
      else if (weniger >= 5) knapp.push({ u, cp: werte[u], weniger });
    }
  }
  knapp.sort((a, b) => b.weniger - a.weniger);
  return [...out, ...knapp.map((x): [string, number] => [x.u, x.cp])].slice(0, n);
}
async function antwortAuf(fen: string, u: string, ev: Ev): Promise<string | null> {
  const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  p.play(parseUci(u)!);
  return p.isEnd() ? null : (await ev(makeFen(p.toSetup()), 500, undefined, 1)).best;
}

export interface Wahl {
  /** immer drei Züge in zufälliger Reihenfolge: Die Anzahl soll nichts verraten (Leon 23.12.) */
  optionen: string[];
  richtig: string;
}
/** Züge zur Auswahl; null = keine brauchbare Aufgabe (der Partiezug war gut, und es gibt keine Falle) */
export function wahl(f: Fall, v: Vorbereitet, zufall: () => number = Math.random): Wahl | null {
  const gespielt = f.uci[f.ply];
  if (!v.best) return null;
  const falsch = v.falsch ?? [];
  let richtig: string;
  let falsche: string[];
  if (partiezugGut(f, v)) {
    if (!falsch.some((x) => x.quelle)) return null;
    richtig = gespielt;
    falsche = falsch.slice(0, 2).map((x) => x.u);
  } else {
    // nicht immer Stockfishs erste Wahl anbieten, sonst verrät sich der Computerzug
    richtig = v.auchGut && zufall() < 0.5 ? v.auchGut : v.best;
    falsche = [gespielt, ...falsch.slice(0, 1).map((x) => x.u)];
  }
  if (falsche.length < 2) return null;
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
  const je = new Set(Object.entries(vor).filter(([, v]) => v.falsch?.some((x) => x.quelle)).map(([id]) => id.slice(0, id.lastIndexOf(':'))));
  return partien.filter((g) => je.has(g.id)).flatMap((g) => guteZuege(g).filter((f) => vor[f.id] && wahl(f, vor[f.id])?.richtig === f.uci[f.ply]));
}
/** Höchstens `versuche` gute Züge dieser Partie prüfen, bis `ziel` mit Falle gefunden sind */
export async function guteSuchen(g: GameEntry, ev: Ev, menschen: Menschen, ziel: number, versuche: number, abbruch: () => boolean = () => false): Promise<Fall[]> {
  const out: Fall[] = [];
  let n = 0;
  for (const f of guteZuege(g)) {
    if (out.length >= ziel || n >= versuche || abbruch()) break;
    let v = await vorbereitet(f.id);
    if (v?.v !== 3) {
      const m = await menschen(f);
      if (!m) break;
      // ohne zweiten Zug, den viele spielen würden, lohnt das Rechnen nicht
      if (!m.some((x) => x.u !== f.uci[f.ply] && x.p >= 2 * HAEUFIG)) continue;
      n++;
      v = await vorbereiten(f, ev, async () => m);
    }
    if (wahl(f, v)?.richtig === f.uci[f.ply]) out.push(f);
  }
  return out;
}

/** Für die neuesten Partien vorrechnen (nach dem Partien-Check und im Hintergrund des Trainers). */
export async function neuesteVorbereiten(faelle: Fall[], ev: Ev, menschen: Menschen, max = 30, abbruch: () => boolean = () => false, fortschritt?: (i: number, n: number) => void) {
  const c = await vorLaden();
  const todo = [...faelle].filter((f) => !c[f.id]?.falsch).sort((a, b) => b.partie.zeit_ms - a.partie.zeit_ms).slice(0, max);
  for (const [i, f] of todo.entries()) {
    if (abbruch()) return;
    fortschritt?.(i + 1, todo.length);
    await vorbereiten(f, ev, menschen);
  }
}
