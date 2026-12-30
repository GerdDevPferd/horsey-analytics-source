// Fehlerquote je Zug (Leon 29.12., Idee aus ChessRat): Wie oft macht die andere Seite direkt nach diesem Zug einen Fehler?
// Antworten und ihre Häufigkeit kommen aus der Lichess-Datenbank (mit dem Filter der Tabelle), ihr Wert von Lichess
// (cloud.ts) oder Stockfish. Fehler heißt wie im Partie-Review: mindestens 10 Prozentpunkte Gewinnchance verschenkt.
import { Chess, normalizeMove } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { cloudBewertung } from './cloud';
import { get, set } from './db';
import { Engine, type EvalResult } from './engine';
import { datenbankFrei, explore, explorerFilter, type ExplorerResult } from './explorer.svelte';
import { schlaf } from './takt.svelte';
import { winChance } from './prognose';

export const FEHLER_AB = 10;
/** nur für die häufigsten Züge der Tabelle: jede Quote kostet eine Datenbank-Abfrage */
const ZUEGE = 5;
const ZUG_ANTEIL = 0.03;
/** Antworten ab diesem Anteil werden bewertet. Bis 30.12. waren es 2 %: Seltene grobe Fehler fehlten, die Quote war zu niedrig */
const ANTWORT_ANTEIL = 0.005;
const ANTWORTEN = 20;
const MIN_PARTIEN = 100;
const TAGE = 180;
const SF_MS = 1000;

export interface Quote {
  /** Anteil der Partien mit einem Fehler (0..1) unter den bewerteten Antworten */
  q: number;
  /** Partien, auf denen das beruht */
  n: number;
  /** häufigster Fehler und sein Anteil */
  zug?: string;
  anteil?: number;
}
type Bewerten = (fen: string, zuege: string[]) => Promise<{ best: number; je: Record<string, number> } | null>;

const zahl = (m: { white: number; draws: number; black: number }) => m.white + m.draws + m.black;

/** Quote aus den Antworten der Datenbank; null = zu wenige Partien. bewerten liefert Werte in Centipawns, Sicht Weiß */
export async function quoteVon(fen: string, r: ExplorerResult, bewerten: Bewerten): Promise<Quote | null> {
  const alle = zahl(r);
  if (alle < MIN_PARTIEN) return null;
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const antworten = r.moves
    .flatMap((m) => {
      const u = parseUci(m.uci);
      const z = u && normalizeMove(pos, u);
      return z && pos.isLegal(z) && zahl(m) / alle >= ANTWORT_ANTEIL ? [{ u: makeUci(z), san: makeSan(pos, z), n: zahl(m) }] : [];
    })
    .slice(0, ANTWORTEN);
  if (!antworten.length) return null;
  const w = await bewerten(fen, antworten.map((a) => a.u));
  if (!w) return null;
  const weiss = pos.turn === 'white';
  const best = winChance(w.best, weiss);
  const bekannt = antworten.filter((a) => a.u in w.je);
  const n = bekannt.reduce((s, a) => s + a.n, 0);
  if (!n) return null;
  const fehler = bekannt.filter((a) => best - winChance(w.je[a.u], weiss) >= FEHLER_AB).sort((a, b) => b.n - a.n);
  return { q: fehler.reduce((s, a) => s + a.n, 0) / n, n, zug: fehler[0]?.san, anteil: fehler[0] && fehler[0].n / n };
}

let engine: Engine | null = null;
const sf = async (...a: Parameters<Engine['evalOnce']>): Promise<EvalResult> => {
  engine ??= new Engine(true);
  await engine.whenReady();
  return engine.evalOnce(...a);
};

/** Verglichen wird nur innerhalb einer Quelle: Was Lichess nicht bewertet hat, rechnet Stockfish zusammen mit dem besten Zug */
export async function antwortenBewerten(fen: string, zuege: string[], fertig: EvalResult | null, rechnen: (fen: string, ms: number, moves?: string[]) => Promise<EvalResult>): ReturnType<Bewerten> {
  const best = fertig?.best ?? (await rechnen(fen, SF_MS / 2)).best;
  if (!best) return null;
  const je: Record<string, number> = { ...fertig?.byMove };
  const offen = zuege.filter((u) => !(u in je));
  const cpBest = fertig?.cp;
  if (!offen.length) return { best: cpBest!, je };
  const r = await rechnen(fen, SF_MS, [...new Set([best, ...offen])]);
  const weiss = fen.split(' ')[1] !== 'b';
  const hier = weiss ? Math.max(...Object.values(r.byMove)) : Math.min(...Object.values(r.byMove));
  if (cpBest === undefined) return { best: hier, je: r.byMove };
  // Verlust gegenüber dem besten Zug derselben Rechnung, übertragen auf den fertigen Wert
  for (const u of offen) if (u in r.byMove) je[u] = cpBest + (r.byMove[u] - hier);
  return { best: cpBest, je };
}

const speicher = new Map<string, Quote | null>();
const schluessel = (fen: string) => {
  const f = explorerFilter;
  const filter = f.db === 'masters' ? 'masters' : `${[...f.speeds].sort().join(',')}|${[...f.ratings].sort((a, b) => a - b).join(',')}`;
  return `fq|2|${filter}|${fen.split(' ').slice(0, 4).join(' ')}`;
};

/** Quoten für die häufigsten Züge der Tabelle, nacheinander; fertig wird je Zug gerufen. Hört auf, sobald veraltet() gilt */
export async function quoten(fen: string, tabelle: ExplorerResult, veraltet: () => boolean, fertig: (uci: string, q: Quote | null) => void): Promise<void> {
  const alle = zahl(tabelle);
  const start = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  for (const m of tabelle.moves.slice(0, ZUEGE)) {
    if (zahl(m) / alle < ZUG_ANTEIL || zahl(m) < MIN_PARTIEN) continue;
    const u = parseUci(m.uci);
    if (!u) continue;
    const pos = start.clone();
    pos.play(normalizeMove(pos, u));
    if (pos.isEnd()) continue;
    const nach = makeFen(pos.toSetup());
    const k = schluessel(nach);
    let q = speicher.get(k);
    if (q === undefined) {
      const da = await get<{ t: number; q: Quote | null }>(k);
      if (da && Date.now() - da.t < TAGE * 86400000) q = da.q;
    }
    if (veraltet()) return;
    if (q === undefined) {
      // die Tabelle selbst hat Vorrang: Quoten nutzen höchstens die Hälfte der Lichess-Abfragen
      while (!datenbankFrei()) {
        await schlaf(500);
        if (veraltet()) return;
      }
      const r = await explore(nach, undefined, { hintergrund: true, abbruch: veraltet });
      if (veraltet()) return;
      q = await quoteVon(nach, r, async (f, zuege) => antwortenBewerten(f, zuege, await cloudBewertung(f, 5), sf));
      void set(k, { t: Date.now(), q }).catch(() => {});
    }
    speicher.set(k, q);
    if (veraltet()) return;
    fertig(m.uci, q);
  }
}
