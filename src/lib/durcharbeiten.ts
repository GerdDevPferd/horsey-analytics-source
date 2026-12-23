// „Partie durcharbeiten“ (Leon 23.12.): eine eigene Partie Schritt für Schritt als Aufgaben – Abweichung vom Repertoire
// raten, Blunder finden, besseren Zug wählen, Taktiken, Endspiel. Hier das Rechnen, die Ansicht ist Durcharbeiten.svelte.
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import type { Knoten } from './analysis';
import { faelleSuchen, type Fall } from './blunder';
import { get, set } from './db';
import { clampCp, type CheckResult, type GameEntry } from './games';
import { hauptlinie, type ReviewDaten } from './review';

export const SCHRITTE = ['abweichung', 'blunder', 'besser', 'taktik', 'endspiel'] as const;
export type Schritt = (typeof SCHRITTE)[number];
export interface Ergebnis {
  richtig: number;
  von: number;
}
/** null = übersprungen, von 0 = in dieser Partie gab es dazu nichts */
export type Ergebnisse = Partial<Record<Schritt, Ergebnis | null>>;

// ---------- Partie nachspielen
export interface Verlauf {
  uci: string[];
  san: string[];
  /** fens[i] = Stellung nach i Halbzügen */
  fens: string[];
}
export function nachspielen(moves: string): Verlauf {
  const pos = Chess.default();
  const v: Verlauf = { uci: [], san: [], fens: [makeFen(pos.toSetup())] };
  for (const s of moves.split(' ').filter(Boolean)) {
    const m = parseSan(pos, s);
    if (!m) break;
    v.uci.push(makeUci(normalizeMove(pos, m)));
    v.san.push(s);
    pos.play(m);
    v.fens.push(makeFen(pos.toSetup()));
  }
  return v;
}
export const stellung = (fen: string): Position => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
/** Stellung nach einem Zug (UCI) */
export function nachZug(fen: string, uci: string): string {
  const p = stellung(fen);
  p.play(parseUci(uci)!);
  return makeFen(p.toSetup());
}

/** Zugfolge aus einer beliebigen Stellung (Taktik, Endspiel) */
export function linieSpielen(fen: string, uci: string[]): Verlauf {
  const pos = stellung(fen);
  const v: Verlauf = { uci, san: [], fens: [fen] };
  for (const u of uci) {
    v.san.push(makeSanAndPlay(pos, parseUci(u)!));
    v.fens.push(makeFen(pos.toSetup()));
  }
  return v;
}

/** Bearbeitete Aufgabe zum späteren Ansehen */
export interface Rueck {
  name: string;
  ok: boolean;
  /** erster Satz = Ergebnis */
  texte: string[];
  /** Stellung der Aufgabe: gespielte Halbzüge der Partie oder der eigenen Linie */
  ply: number;
  /** Zug (UCI) und Farbe */
  pfeile: [string, 'green' | 'red' | 'blue'][];
  /** eigene Zugfolge statt der Partie; ab = Halbzug der Partie, bei dem sie beginnt */
  linie?: { fen: string; zuege: string[]; letzter?: string; ab: number; seite: 'white' | 'black' };
}
export type Rueckschau = Partial<Record<Schritt, Rueck[]>>;

// ---------- Bewertungen
/** Review-Werte je Halbzug, soweit die Hauptlinie des Analysebretts die Partie ist */
export function werteDerPartie(g: GameEntry, N: (Knoten | null)[], r: ReviewDaten): Record<number, number> {
  const { uci, fens } = nachspielen(g.moves);
  const out: Record<number, number> = {};
  if (N[0]?.f !== fens[0]) return out;
  for (const [ply, id] of hauptlinie(N).entries()) {
    if (ply === 0) continue;
    if (N[id]!.u !== uci[ply - 1]) break;
    if (r.cp[id] !== undefined) out[ply] = clampCp(r.cp[id]);
  }
  return out;
}
/** Ist jede Stellung der Partie bewertet? (Lichess lässt die Mattstellung am Ende weg.) */
export function bewertet(g: GameEntry, n: number): boolean {
  if (g.evals?.length) return g.evals.length >= n - 1;
  for (let ply = 1; ply <= n; ply++) if (g.evals_lokal?.[ply] === undefined) return false;
  return n > 0;
}

/** Blunder (ab 20 Prozentpunkten) und die kleineren Fehler ab 10, wie in den Trainer-Tabs */
export function faelleDerPartie(g: GameEntry): { blunder: Fall[]; besser: Fall[] } {
  const alle = faelleSuchen([g], 10);
  const blunder = faelleSuchen([g], 20);
  const ids = new Set(blunder.map((f) => f.id));
  return { blunder, besser: alle.filter((f) => !ids.has(f.id)) };
}

// ---------- Schritt 1: Wo wurde das Repertoire verlassen?
/** ply = Halbzug-Index des markierten Zugs, null = „Niemand ist abgewichen“ */
export function abweichungRichtig(c: CheckResult, ply: number | null): boolean {
  if (c.status === 'abweichung' || c.status === 'neuerung') return ply === c.halbzuege;
  return ply === null;
}
export const hatRepertoire = (g: GameEntry) => !!g.check && g.check.status !== 'nicht_im_rep' && !(g.check.status === 'ende' && g.check.halbzuege === 0);

// ---------- Stand je Partie: Unterbrechen und später weitermachen
export interface Stand {
  /** Index des offenen Schritts; SCHRITTE.length = Abschluss */
  schritt: number;
  erg: Ergebnisse;
  rueck?: Rueckschau;
  zeit: number;
}
const KEY = 'durch-stand';
const MAX = 200;
export const staendeLaden = async (): Promise<Record<string, Stand>> => (await get<Record<string, Stand>>(KEY)) ?? {};
export const standLaden = async (id: string): Promise<Stand | null> => (await staendeLaden())[id] ?? null;
export async function standSichern(id: string, s: Stand) {
  const alle = { ...(await staendeLaden()), [id]: s };
  await set(KEY, Object.fromEntries(Object.entries(alle).sort((a, b) => b[1].zeit - a[1].zeit).slice(0, MAX)));
}
