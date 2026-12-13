// Plan Explorer (Leons Liste 24, Entwurf 13.12. bestätigt; überarbeitet 13.12. 12:14):
// Welche Pläne wurden aus dieser Stellung gespielt?
// Grundlage: Lichess-Datenbank (Zugbaum, Standard) und/oder Partien (eigene, Gegner, Ableiten).
// Ein „Ziel“ ist Figur + Zielfeld (ohne Schlagzüge) der gewählten Seite in den nächsten Zügen;
// ein „Szenario“ ist eine häufige Kombination von 2–6 Zielen, die in denselben Linien vorkommen.
// Längere Kombinationen zählen mehr (Leon); optional zählen stärkere Spieler mehr.
import { Chess, normalizeMove } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeUci, parseUci, makeSquare } from 'chessops/util';
import { makeFen } from 'chessops/fen';
import type { Position } from 'chessops/chess';
import type { Color, Role } from 'chessops/types';
import { run, ensureLoaded } from './gamesRun.svelte';
import { loadAccounts, type Account } from './derive';
import { loadOpponents } from './opponent';
import { explore, peek, RateLimited, type ExplorerResult } from './explorer.svelte';

export type PlanQuelle = 'db' | 'eigene' | 'gegner' | 'ableiten';
export const PLAN_MAX_PLY = 40;

interface PGame {
  z: string[]; // UCI ab Grundstellung
  /** Punkte für Weiß: 1, 0.5, 0 */
  w: number;
  name: string;
  link?: string;
  quelle: PlanQuelle;
  /** Rating des Gegners des Kontos (falls bekannt) */
  elo?: number;
}
interface Index {
  games: PGame[];
  /** EPD → [Partie, Halbzug vor dem Zug] */
  at: Map<string, [number, number][]>;
}
/** Eine Linie ab der Stellung: aus einer Partie oder aus dem Datenbankbaum */
interface Probe {
  z: string[]; // UCI ab der Stellung
  g: number; // Gewicht (Partien)
  p: number; // Punkte aus Sicht der gewählten Seite
  gi?: number; // Partie
}

const epd = (p: Position) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');
let cache: { key: string; idx: Index } | null = null;

/** Gewicht nach Spielstärke: 1500 → 1, 1900 → 2, 2300 → 4 */
export const eloGewicht = (elo?: number) => (elo ? Math.min(8, Math.max(0.25, 2 ** ((elo - 1500) / 400))) : 1);

async function sammeln(quellen: PlanQuelle[]): Promise<PGame[]> {
  const out: PGame[] = [];
  if (quellen.includes('eigene')) {
    await ensureLoaded();
    for (const e of Object.values(run.data?.partien ?? {})) {
      const w = e.ergebnis === '1-0' ? 1 : e.ergebnis === '0-1' ? 0 : e.ergebnis.startsWith('1/2') ? 0.5 : -1;
      if (w < 0) continue;
      const pos = Chess.default();
      const z: string[] = [];
      for (const tok of e.moves.split(' ')) {
        if (!tok) continue;
        const m = parseSan(pos, tok);
        if (!m) break;
        z.push(makeUci(m));
        pos.play(m);
        if (z.length >= PLAN_MAX_PLY + 30) break;
      }
      out.push({ z, w, name: `vs. ${e.gegner}`, link: e.link, quelle: 'eigene', elo: e.gegnerElo });
    }
  }
  const konto = (a: Account, q: PlanQuelle) => {
    for (const g of a.spiele) {
      if (g.e === null) continue;
      const w = g.w ? g.e : 1 - g.e;
      out.push({ z: g.z, w, name: g.w ? `${a.name} –` : `– ${a.name}`, quelle: q });
    }
  };
  if (quellen.includes('gegner')) for (const a of Object.values(await loadOpponents())) konto(a, 'gegner');
  if (quellen.includes('ableiten')) for (const a of Object.values(await loadAccounts())) konto(a, 'ableiten');
  return out;
}

async function index(quellen: PlanQuelle[]): Promise<Index> {
  const q = quellen.filter((x) => x !== 'db');
  const key = `${[...q].sort().join(',')}|${run.version}|${Object.keys(run.data?.partien ?? {}).length}`;
  if (cache?.key === key) return cache.idx;
  const games = q.length ? await sammeln(q) : [];
  const at = new Map<string, [number, number][]>();
  games.forEach((g, gi) => {
    const pos = Chess.default();
    const gesehen = new Set<string>();
    for (let i = 0; i <= Math.min(PLAN_MAX_PLY, g.z.length); i++) {
      const k = epd(pos);
      if (!gesehen.has(k)) {
        gesehen.add(k);
        let l = at.get(k);
        if (!l) at.set(k, (l = []));
        l.push([gi, i]);
      }
      const r = parseUci(g.z[i] ?? '');
      const m = r && normalizeMove(pos, r);
      if (!m || !pos.isLegal(m)) break;
      pos.play(m);
    }
  });
  const idx = { games, at };
  cache = { key, idx };
  return idx;
}
/** nach neuem Laden von Partien/Konten neu aufbauen */
export const planCacheLeeren = () => (cache = null);

// ---------------- Datenbankbaum
export interface DbOptionen {
  /** nur Züge mit mindestens diesem Anteil verfolgen */
  minAnteil?: number;
  /** Linien unter dieser Wahrscheinlichkeit enden */
  minWahrsch?: number;
  /** höchstens so viele neue Abfragen bei Lichess */
  maxAbfragen?: number;
  /** nur Zwischenspeicher (keine Abfragen) */
  nurCache?: boolean;
  abbruch?: { ab: boolean };
  fortschritt?: (abfragen: number) => void;
  /** Lichess bremst (zu viele Anfragen): true = wartet, false = weiter */
  warten?: (an: boolean) => void;
}
export const DB_MIN_PARTIEN = 30;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ZEITLIMIT = 15000;
async function holen(fen: string, o: DbOptionen, zaehler: { n: number }): Promise<ExplorerResult | null> {
  const k = await peek(fen);
  if (k) return k;
  if (o.nurCache || zaehler.n >= (o.maxAbfragen ?? 120)) return null;
  for (let v = 0; v < 6 && !o.abbruch?.ab; v++) {
    try {
      zaehler.n++;
      o.fortschritt?.(zaehler.n);
      // hängt eine Anfrage, endet die Linie hier statt die ganze Rechnung aufzuhalten
      return await Promise.race([explore(fen), sleep(ZEITLIMIT).then(() => null)]);
    } catch (e) {
      if (!(e instanceof RateLimited)) throw e;
      o.warten?.(true);
      for (let s = 0; s < 60 && !o.abbruch?.ab; s++) await sleep(1000);
      o.warten?.(false);
    }
  }
  return null;
}

/** Linien aus dem Lichess-Zugbaum: jeder häufige Zug wird verfolgt, jede Linie nach ihrer Häufigkeit gewichtet. */
async function dbProben(pos: Position, seite: Color, horizont: number, nachElo: boolean, o: DbOptionen): Promise<{ proben: Probe[]; n: number; abfragen: number; unvollstaendig: boolean }> {
  const minAnteil = o.minAnteil ?? 0.05;
  const minW = o.minWahrsch ?? 0.002;
  const zaehler = { n: 0 };
  const proben: Probe[] = [];
  let unvollstaendig = false;
  const wurzel = await holen(makeFen(pos.toSetup()), o, zaehler);
  if (!wurzel) return { proben, n: 0, abfragen: zaehler.n, unvollstaendig: true };
  const N = wurzel.white + wurzel.draws + wurzel.black;
  if (!N) return { proben, n: 0, abfragen: zaehler.n, unvollstaendig: false };
  const punkte = (r: ExplorerResult) => {
    const s = r.white + r.draws + r.black;
    const w = (r.white + r.draws / 2) / s;
    return seite === 'white' ? w : 1 - w;
  };
  // Bestensuche: immer die wahrscheinlichste offene Linie zuerst verlängern (eine Abfragegrenze trifft so die seltenen)
  type Knoten = { q: Position; r: ExplorerResult; z: string[]; w: number };
  const offen: Knoten[] = [{ q: pos.clone(), r: wurzel, z: [], w: 1 }];
  while (offen.length) {
    let bi = 0;
    for (let i = 1; i < offen.length; i++) if (offen[i].w > offen[bi].w) bi = i;
    const { q, r, z, w } = offen.splice(bi, 1)[0];
    const sum = r.white + r.draws + r.black;
    if (o.abbruch?.ab || z.length >= horizont || sum < DB_MIN_PARTIEN || w < minW || !r.moves.length) {
      proben.push({ z, g: w * N, p: punkte(r) });
      continue;
    }
    const gew = r.moves.map((m) => (m.white + m.draws + m.black) * (nachElo ? eloGewicht(m.averageRating) : 1));
    const gs = gew.reduce((a, b) => a + b, 0) || 1;
    let rest = 1;
    // höchstens 3 Fortsetzungen, bis 80 % der Partien abgedeckt sind; die Abfragen dazu gleichzeitig
    const folge = r.moves.map((_, i) => i).sort((a, b) => gew[b] - gew[a]);
    const kinder: { m: ExplorerResult['moves'][number]; anteil: number; k: Position; kz: string[] }[] = [];
    let gedeckt = 0;
    for (const i of folge) {
      const m = r.moves[i];
      const anteil = gew[i] / gs;
      if (anteil < minAnteil || gedeckt >= 0.8 || kinder.length >= 3) break;
      gedeckt += anteil;
      const mz = parseUci(m.uci);
      const mm = mz && normalizeMove(q, mz);
      if (!mm || !q.isLegal(mm)) continue;
      const k = q.clone();
      k.play(mm);
      kinder.push({ m, anteil, k, kz: [...z, makeUci(mm)] });
    }
    const antworten = await Promise.all(kinder.map((c) => holen(makeFen(c.k.toSetup()), o, zaehler)));
    kinder.forEach(({ m, anteil, k, kz }, i) => {
      const kr = antworten[i];
      if (!kr) {
        unvollstaendig = true;
        const ww = (m.white + m.draws / 2) / Math.max(1, m.white + m.draws + m.black);
        proben.push({ z: kz, g: w * anteil * N, p: seite === 'white' ? ww : 1 - ww });
      } else offen.push({ q: k, r: kr, z: kz, w: w * anteil });
      rest -= anteil;
    });
    // seltene Züge: die Linie endet hier
    if (rest > 0.001) proben.push({ z, g: w * rest * N, p: punkte(r) });
  }
  return { proben, n: N, abfragen: zaehler.n, unvollstaendig };
}

// ---------------- Auswertung
export interface PlanZiel {
  key: string; // z. B. "N:d5", "P:f5", "O-O"
  san: string; // Anzeige: "Nd5", "f5", "O-O"
  n: number; // Gewicht
  punkte: number; // 0…1 aus Sicht der gewählten Seite
  /** häufigstes Ausgangsfeld (für Pfeil und Vorschau) */
  von: string;
  nach: string;
  rolle: Role;
  /** durchschnittlicher Halbzug (Reihenfolge in Szenarien) */
  ply: number;
  partien: number[];
}
/** Szenarien aus 2 bis 6 Zielen (Leon 13.12.) */
export const KOMBI_MAX = 6;
export interface PlanSzenario {
  ziele: string[];
  n: number;
  punkte: number;
  /** Rangwert: Häufigkeit × Länge² (längere Kombinationen nach oben) */
  rang: number;
  partien: number[];
  /** häufigste Linie, die alle Ziele enthält (UCI ab der Stellung) */
  beispiel: string[];
}
export interface PlanErgebnis {
  /** Summe der Gewichte */
  n: number;
  /** Partien (Datenbank + geladene) */
  anzahl: number;
  punkte: number;
  ziele: PlanZiel[];
  szenarien: PlanSzenario[];
  games: PGame[];
  /** je Partie der Halbzug, an dem die Stellung erreicht wurde */
  ply: Map<number, number>;
  db?: { n: number; abfragen: number; unvollstaendig: boolean };
}

const ROLLE: Record<string, string> = { knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K', pawn: 'P' };

export interface PlanOptionen extends DbOptionen {
  /** stärkere Spieler stärker gewichten */
  nachElo?: boolean;
}

export async function plaene(pos: Position, seite: Color, quellen: PlanQuelle[], horizont = 20, o: PlanOptionen = {}): Promise<PlanErgebnis> {
  const proben: Probe[] = [];
  const idx = await index(quellen);
  const treffer = idx.at.get(epd(pos)) ?? [];
  const ply = new Map<number, number>();
  for (const [gi, start] of treffer) {
    const g = idx.games[gi];
    ply.set(gi, start);
    proben.push({ z: g.z.slice(start, start + horizont), g: o.nachElo ? eloGewicht(g.elo) : 1, p: seite === 'white' ? g.w : 1 - g.w, gi });
  }
  let db: PlanErgebnis['db'];
  if (quellen.includes('db')) {
    const r = await dbProben(pos, seite, horizont, !!o.nachElo, o);
    proben.push(...r.proben);
    db = { n: r.n, abfragen: r.abfragen, unvollstaendig: r.unvollstaendig };
  }
  return auswerten(pos, seite, proben, idx.games, ply, treffer.length + (db?.n ?? 0), db);
}

function auswerten(pos: Position, seite: Color, proben: Probe[], games: PGame[], ply: Map<number, number>, anzahl: number, db?: PlanErgebnis['db']): PlanErgebnis {
  type Z = PlanZiel & { vonZ: Map<string, number>; plySumme: number };
  const ziele = new Map<string, Z>();
  const jeProbe: { pr: Probe; keys: string[] }[] = [];
  let summe = 0;
  let gesamt = 0;
  for (const pr of proben) {
    summe += pr.p * pr.g;
    gesamt += pr.g;
    const q = pos.clone();
    const keys: string[] = [];
    for (let i = 0; i < pr.z.length; i++) {
      const r = parseUci(pr.z[i]);
      const m = r && normalizeMove(q, r);
      if (!m || !('from' in m) || !q.isLegal(m)) break;
      if (q.turn === seite) {
        const stein = q.board.get(m.from);
        const ziel = q.board.get(m.to);
        let key = '';
        let san = '';
        let nach = makeSquare(m.to);
        if (stein?.role === 'king' && ziel?.role === 'rook' && ziel.color === seite) {
          key = san = m.to > m.from ? 'O-O' : 'O-O-O';
          nach = makeSquare(((m.from >> 3) << 3) + (m.to > m.from ? 6 : 2));
        } else if (stein && !ziel && !(stein.role === 'pawn' && (m.from & 7) !== (m.to & 7))) {
          key = ROLLE[stein.role] + ':' + nach;
          san = (stein.role === 'pawn' ? '' : ROLLE[stein.role]) + nach;
        }
        if (key && stein && !keys.includes(key)) {
          keys.push(key);
          let z = ziele.get(key);
          if (!z) ziele.set(key, (z = { key, san, n: 0, punkte: 0, von: '', nach, rolle: stein.role, ply: 0, plySumme: 0, partien: [], vonZ: new Map() }));
          z.n += pr.g;
          z.punkte += pr.p * pr.g;
          z.plySumme += i * pr.g;
          if (pr.gi !== undefined) z.partien.push(pr.gi);
          const v = makeSquare(m.from);
          z.vonZ.set(v, (z.vonZ.get(v) ?? 0) + pr.g);
        }
      }
      q.play(m);
    }
    jeProbe.push({ pr, keys });
  }
  const n = gesamt;
  const minN = n * 0.05;
  const liste: PlanZiel[] = [...ziele.values()]
    .filter((z) => z.n >= minN && z.n > 0)
    .sort((a, b) => b.n - a.n)
    .map(({ vonZ, plySumme, ...z }) => ({ ...z, punkte: z.punkte / z.n, ply: plySumme / z.n, von: [...vonZ.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '' }));
  const plyVon = new Map(liste.map((z) => [z.key, z.ply]));
  // Szenarien: Kombinationen aus 2–4 der 10 häufigsten Ziele, die oft zusammen vorkommen.
  // Ziele, die fast immer vorkommen (z. B. Rochade), unterscheiden keine Szenarien.
  const top = new Set(liste.filter((z) => z.n < n * 0.9).slice(0, 10).map((z) => z.key));
  type S = PlanSzenario & { bestG: number };
  const kombis = new Map<string, S>();
  for (const { pr, keys } of jeProbe) {
    const k = keys.filter((x) => top.has(x)).sort();
    const bis = Math.min(KOMBI_MAX, k.length);
    const rek = (ab: number, wahl: string[]) => {
      if (wahl.length >= 2) {
        const id = wahl.join('|');
        let s = kombis.get(id);
        if (!s) kombis.set(id, (s = { ziele: [...wahl], n: 0, punkte: 0, rang: 0, partien: [], beispiel: [], bestG: -1 }));
        s.n += pr.g;
        s.punkte += pr.p * pr.g;
        if (pr.gi !== undefined) s.partien.push(pr.gi);
        if (pr.g > s.bestG) {
          s.bestG = pr.g;
          s.beispiel = pr.z;
        }
      }
      if (wahl.length >= bis) return;
      for (let i = ab; i < k.length; i++) rek(i + 1, [...wahl, k[i]]);
    };
    rek(0, []);
  }
  const minS = n * 0.03;
  let alle = [...kombis.values()].filter((s) => s.n >= minS && s.n > 0);
  // Teilmengen weglassen, wenn eine längere Kombination fast genauso oft vorkommt
  alle = alle.filter((s) => !alle.some((o) => o.ziele.length > s.ziele.length && o.n >= s.n * 0.7 && s.ziele.every((x) => o.ziele.includes(x))));
  const szenarien: PlanSzenario[] = alle
    .map(({ bestG, ...s }) => ({
      ...s,
      ziele: [...s.ziele].sort((a, b) => (plyVon.get(a) ?? 0) - (plyVon.get(b) ?? 0)),
      punkte: s.punkte / s.n,
      rang: s.n * s.ziele.length ** 2,
    }))
    .sort((a, b) => b.rang - a.rang)
    .slice(0, 12);
  return { n, anzahl, punkte: n ? summe / n : 0, ziele: liste, szenarien, games, ply, db };
}

// ---------------- Vorschau auf dem Brett: Figuren der Stellung verblassen, die gezogenen stehen kräftig auf ihren Zielfeldern
export interface PlanVorschau {
  /** Pfeile von → nach */
  pfeile: [string, string][];
  /** Figuren, die kräftig auf ihren neuen Feldern gezeigt werden */
  figuren: { feld: string; rolle: Role; farbe: Color }[];
}
export function vorschau(ziele: PlanZiel[], seite: Color): PlanVorschau {
  const pfeile: [string, string][] = [];
  const figuren: PlanVorschau['figuren'] = [];
  for (const z of ziele) {
    if (!z.von) continue;
    pfeile.push([z.von, z.nach]);
    figuren.push({ feld: z.nach, rolle: z.rolle, farbe: seite });
    if (z.key === 'O-O' || z.key === 'O-O-O') {
      const reihe = z.nach[1];
      figuren.push({ feld: (z.key === 'O-O' ? 'f' : 'd') + reihe, rolle: 'rook', farbe: seite });
    }
  }
  return { pfeile, figuren };
}
