// Kritische Stellungen (wie kritisch_suchen im alten Programm): Stellungen deines Repertoires, in denen nur dein Zug
// hält und dieser schwer zu finden ist (in der Datenbank selten gespielt oder eine flache Rechnung übersieht ihn).
// Alle Messwerte werden gespeichert, die Strenge wirkt erst beim Zeigen.
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import type { Card } from './trainer';
import { winChance } from './prognose';
import { get, set } from './db';
import type { ExplorerResult } from './explorer.svelte';

export const KR_MS = 200;
export type Stufe = 'streng' | 'mittel' | 'locker';
export const STUFEN: Record<Stufe, [number, number, boolean]> = { streng: [15, 0.4, false], mittel: [10, 0.5, true], locker: [6, 0.6, true] };

export interface Erg {
  vorsprung: number; // Prozentpunkte vor dem besten anderen Zug
  anteil: number | null; // Datenbank-Anteil deiner Züge in %
  flach: boolean; // eine flache Rechnung (Tiefe 4) findet ihn nicht
  zug: string; // SAN
}
export interface CriticalData {
  geprueft: Record<string, Erg | null>; // Schlüssel: Karte|Lösungen
  zeit?: number;
}
export async function loadCritical(): Promise<CriticalData> {
  return (await get<CriticalData>('critical')) ?? { geprueft: {} };
}
export async function saveCritical(d: CriticalData) {
  await set('critical', d);
}
export const sig = (c: Card) => `${c.key}|${c.loesung.join(',')}`;

export function passt(e: Erg | null | undefined, stufe: Stufe): boolean {
  const [v, grenze, flachGenuegt] = STUFEN[stufe] ?? STUFEN.mittel;
  if (!e || e.vorsprung < v) return false;
  const a = e.anteil;
  if (a !== null && a < grenze * 100) return true;
  return e.flach && (a === null || flachGenuegt || a < 60);
}

/** Karten, die nach der Strenge kritisch sind (und noch so im Repertoire stehen). */
export function visible(cards: Map<string, Card>, d: CriticalData, stufe: Stufe): Map<string, Card> {
  const out = new Map<string, Card>();
  for (const c of cards.values()) if (passt(d.geprueft[sig(c)], stufe)) out.set(c.key, c);
  return out;
}

export interface Deps {
  evalOnce(fen: string, ms: number, moves?: string[], multipv?: number, depth?: number): Promise<{ cp: number; best: string | null; byMove: Record<string, number> }>;
  stat(fen: string): Promise<ExplorerResult | null>;
}

/** Eine Karte prüfen (null = nicht kritisch). */
export async function check(c: Card, deps: Deps): Promise<Erg | null> {
  const pos = Chess.fromSetup(parseFen(c.start).unwrap()).unwrap();
  for (const u of c.weg) pos.play(parseUci(u)!);
  const fen = makeFen(pos.toSetup());
  const white = pos.turn === 'white';
  let legal = 0;
  for (const [, d] of pos.allDests()) legal += d.size();
  if (legal < 2) return null;
  const r = await deps.evalOnce(fen, KR_MS, undefined, Math.min(3, legal));
  const werte = Object.entries(r.byMove).map(([u, cp]) => [u, winChance(Math.max(-1000, Math.min(1000, cp)), white)] as const);
  if (werte.length < 2) return null;
  const loes = new Set(c.loesung);
  const rep = werte.filter(([u]) => loes.has(u)).map(([, w]) => w);
  if (!rep.length) return null; // dein Zug ist nicht unter den besten drei
  const best = Math.max(...rep);
  const andere = werte.filter(([u]) => !loes.has(u)).map(([, w]) => w);
  const zweit = andere.length ? Math.max(...andere) : null;
  if (zweit === null || best - zweit < STUFEN.locker[0] || best < Math.max(...werte.map(([, w]) => w)) - 3) return null;
  const by = Object.fromEntries(werte);
  const haupt = [...loes].sort((a, b) => (by[b] ?? 0) - (by[a] ?? 0))[0];
  const hm = parseUci(haupt)!;
  // Rückschlagen zählt nie
  if (c.weg.length && 'from' in hm) {
    const last = parseUci(c.weg[c.weg.length - 1])!;
    if ('to' in last && hm.to === last.to && pos.board.get(hm.to)) return null;
  }
  let anteil: number | null = null;
  const st = await deps.stat(fen);
  if (st) {
    const sum = st.white + st.draws + st.black;
    if (sum >= 30) anteil = Math.round((st.moves.filter((m) => loes.has(m.uci)).reduce((a, m) => a + m.white + m.draws + m.black, 0) / sum) * 100);
  }
  const flach = await deps.evalOnce(fen, 0, undefined, 1, 4);
  return { vorsprung: Math.round((best - zweit) * 10) / 10, anteil, flach: !flach.best || !loes.has(flach.best), zug: makeSan(pos, hm) };
}
