// „Beste praktische Züge“ (Leon, 09.12.): je Stellung auf Knopfdruck.
//   Eigene Züge: Stockfish-Top 3 + Datenbank-Züge über 5 %, davon jeweils der beste.
//   Gegnerzüge: nach ihrem Anteil in der Lichess-Datenbank (wie Prognose Teil 2).
//   Blätter: Datenbank-Ausbeute ab DB_MIN Partien, sonst Stockfish-WDL (Ersatz: Gewinnchance aus cp).
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { epd } from './trainer';
import { fromEngineUci, type EvalResult } from './engine';
import { winChance, P_MIN, MOVETIME, DB_MIN, Aborted } from './prognose';
import type { ExplorerResult } from './explorer.svelte';

export { Aborted };
export const SF_TOP = 3;
export const DB_EIGEN = 0.05; // eigene Datenbank-Züge ab diesem Anteil
export const GEGNER_MIN = 0.02; // seltenere Gegnerzüge zählen nicht

export interface Deps {
  evalOnce(fen: string, movetime: number, moves?: string[], multipv?: number): Promise<EvalResult>;
  /** Lichess-Datenbank (mit Zwischenspeicher); null = keine Daten */
  explore(fen: string): Promise<ExplorerResult | null>;
  aborted(): boolean;
  progress(sf: number, db: number): void;
}

export interface Kandidat {
  uci: string;
  san: string;
  /** praktische Ausbeute in % aus Sicht der Seite am Zug */
  praktisch: number;
  /** Stockfish-Gewinnchance in % (Lichess-Formel) */
  sf: number | null;
  /** Anteil in der Datenbank (0–1) und Partien */
  anteil: number | null;
  partien: number;
  /** Datenbank-Ausbeute dieses Zugs in % (ab DB_MIN Partien) */
  db: number | null;
  /** Herkunft: Stockfish-Top 3 und/oder Datenbank */
  ausSf: boolean;
  ausDb: boolean;
}

export interface Ergebnis {
  fen: string;
  tiefe: number;
  kandidaten: Kandidat[];
  sf: number;
  db: number;
}

const fenOf = (p: Position) => makeFen(p.toSetup());

function nach(b: Position, uci: string): Position | null {
  const m = parseUci(fromEngineUci(fenOf(b), uci));
  if (!m || !b.isLegal(m)) return null;
  const nb = b.clone();
  nb.play(m);
  return nb;
}

function sanVon(b: Position, uci: string): string {
  const m = parseUci(fromEngineUci(fenOf(b), uci));
  try {
    return m ? makeSan(b, m) : uci;
  } catch {
    return uci;
  }
}

/** Ausbeute (0–1) für Weiß bzw. Schwarz aus einer Datenbank-Zeile. */
function ausbeute(r: { white: number; draws: number; black: number }, weiss: boolean): number | null {
  const n = r.white + r.draws + r.black;
  if (!n) return null;
  return ((weiss ? r.white : r.black) + r.draws / 2) / n;
}

export async function berechnen(fen: string, tiefe: number, deps: Deps): Promise<Ergebnis> {
  const start = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const ich = start.turn === 'white';
  let sfZahl = 0;
  let dbZahl = 0;
  const sfMemo = new Map<string, Promise<EvalResult>>();
  const dbMemo = new Map<string, Promise<ExplorerResult | null>>();
  const wert = new Map<string, number>();

  const pruefen = () => {
    if (deps.aborted()) throw new Aborted();
  };
  const sf = (b: Position): Promise<EvalResult> => {
    const f = fenOf(b);
    const k = epd(b);
    let p = sfMemo.get(k);
    if (!p) {
      p = deps.evalOnce(f, MOVETIME, undefined, SF_TOP).then((r) => {
        sfZahl++;
        deps.progress(sfZahl, dbZahl);
        return r;
      });
      sfMemo.set(k, p);
    }
    return p;
  };
  const db = (b: Position): Promise<ExplorerResult | null> => {
    const f = fenOf(b);
    const k = epd(b);
    let p = dbMemo.get(k);
    if (!p) {
      p = deps.explore(f).then((r) => {
        dbZahl++;
        deps.progress(sfZahl, dbZahl);
        return r;
      });
      dbMemo.set(k, p);
    }
    return p;
  };
  const gesamt = (r: ExplorerResult | null) => (r ? r.white + r.draws + r.black : 0);

  /** Endstellung: Ergebnis für mich (0–1), sonst null */
  function ende(b: Position): number | null {
    if (b.isCheckmate()) return (b.turn === 'white') === ich ? 0 : 1;
    if (b.isEnd()) return 0.5;
    return null;
  }

  /** Blatt: Datenbank-Ausbeute ab DB_MIN Partien, sonst Stockfish (WDL bzw. Gewinnchance). */
  async function blatt(b: Position): Promise<number> {
    const e = ende(b);
    if (e !== null) return e;
    const r = await db(b);
    if (gesamt(r) >= DB_MIN) return ausbeute(r!, ich)!;
    pruefen();
    const s = await sf(b);
    const l = s.lines[0];
    if (l?.wdl) {
      const [w, d, v] = l.wdl;
      const summe = w + d + v || 1000;
      return ((ich ? w : v) + d / 2) / summe;
    }
    return winChance(s.cp, ich) / 100;
  }

  /** Eigene Kandidaten: Stockfish-Top 3 + Datenbank-Züge über 5 % (ab DB_MIN Partien). */
  async function kandidaten(b: Position): Promise<{ uci: string; ausSf: boolean; ausDb: boolean }[]> {
    const [s, r] = await Promise.all([sf(b), db(b)]);
    const liste = new Map<string, { uci: string; ausSf: boolean; ausDb: boolean }>();
    for (const l of s.lines.slice(0, SF_TOP)) if (l.u && nach(b, l.u)) liste.set(l.u, { uci: l.u, ausSf: true, ausDb: false });
    const n = gesamt(r);
    if (n >= DB_MIN)
      for (const m of r!.moves) {
        const u = fromEngineUci(fenOf(b), m.uci);
        if ((m.white + m.draws + m.black) / n <= DB_EIGEN || !nach(b, u)) continue;
        const k = liste.get(u);
        if (k) k.ausDb = true;
        else liste.set(u, { uci: u, ausSf: false, ausDb: true });
      }
    return [...liste.values()];
  }

  async function eigen(b: Position, rest: number, p: number): Promise<number> {
    const e = ende(b);
    if (e !== null) return e;
    if (rest <= 0) return blatt(b);
    const key = 'e|' + rest + '|' + epd(b);
    const w0 = wert.get(key);
    if (w0 !== undefined) return w0;
    pruefen();
    let best = -1;
    for (const k of await kandidaten(b)) {
      const v = await gegner(nach(b, k.uci)!, rest - 1, p);
      if (v > best) best = v;
    }
    if (best < 0) best = await blatt(b);
    wert.set(key, best);
    return best;
  }

  async function gegner(b: Position, rest: number, p: number): Promise<number> {
    const e = ende(b);
    if (e !== null) return e;
    if (rest <= 0 || p < P_MIN) return blatt(b);
    const key = 'g|' + rest + '|' + epd(b);
    const w0 = wert.get(key);
    if (w0 !== undefined) return w0;
    pruefen();
    const r = await db(b);
    const n = gesamt(r);
    if (n < DB_MIN) {
      const v = await blatt(b);
      wert.set(key, v);
      return v;
    }
    let summe = 0;
    let gewicht = 0;
    for (const m of r!.moves) {
      const a = (m.white + m.draws + m.black) / n;
      if (a < GEGNER_MIN) continue;
      const nb = nach(b, m.uci);
      if (!nb) continue;
      summe += a * (await eigen(nb, rest, p * a));
      gewicht += a;
    }
    const v = gewicht > 0 ? summe / gewicht : await blatt(b);
    wert.set(key, v);
    return v;
  }

  // Wurzel: alle Kandidaten mit Stockfish (gleiche Rechenzeit, searchmoves) und Datenbank-Werten
  const ks = await kandidaten(start);
  pruefen();
  const r0 = await db(start);
  const n0 = gesamt(r0);
  const sfWurzel = ks.length ? await deps.evalOnce(fen, MOVETIME, ks.map((k) => k.uci)) : null;
  sfZahl++;
  const ergebnis: Kandidat[] = [];
  for (const k of ks) {
    const nb = nach(start, k.uci)!;
    const praktisch = await gegner(nb, tiefe - 1, 1);
    const dm = r0?.moves.find((m) => fromEngineUci(fen, m.uci) === k.uci);
    const dn = dm ? dm.white + dm.draws + dm.black : 0;
    const cp = sfWurzel?.byMove[k.uci];
    ergebnis.push({
      uci: k.uci,
      san: sanVon(start, k.uci),
      praktisch: praktisch * 100,
      sf: cp === undefined ? null : winChance(cp, ich),
      anteil: dm && n0 ? dn / n0 : null,
      partien: dn,
      db: dm && dn >= DB_MIN ? ausbeute(dm, ich)! * 100 : null,
      ausSf: k.ausSf,
      ausDb: k.ausDb,
    });
  }
  ergebnis.sort((a, b) => b.praktisch - a.praktisch);
  return { fen, tiefe, kandidaten: ergebnis, sf: sfZahl, db: dbZahl };
}
