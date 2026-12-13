// Plan Explorer (Leons Liste 24, Entwurf 13.12. bestätigt): Welche Pläne wurden aus dieser Stellung gespielt?
// Datengrundlage: eigene Partien (Partien-Check) und die geladenen Gegner- und Ableiten-Konten.
// Ein „Ziel“ ist Figur + Zielfeld (ohne Schlagzüge) der gewählten Seite in den nächsten Zügen;
// ein „Szenario“ ist ein häufiges Paar von Zielen, die in denselben Partien vorkommen. Je mit Punktquote.
import { Chess, normalizeMove } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeUci, parseUci, makeSquare } from 'chessops/util';
import { makeFen } from 'chessops/fen';
import type { Position } from 'chessops/chess';
import type { Color } from 'chessops/types';
import { run, ensureLoaded } from './gamesRun.svelte';
import { loadAccounts, type Account } from './derive';
import { loadOpponents } from './opponent';

export type PlanQuelle = 'eigene' | 'gegner' | 'ableiten';
export const PLAN_MAX_PLY = 40;

interface PGame {
  z: string[]; // UCI ab Grundstellung
  /** Punkte für Weiß: 1, 0.5, 0 */
  w: number;
  name: string;
  link?: string;
  quelle: PlanQuelle;
}
interface Index {
  games: PGame[];
  /** EPD → [Partie, Halbzug vor dem Zug] */
  at: Map<string, [number, number][]>;
}

const epd = (p: Position) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');
let cache: { key: string; idx: Index } | null = null;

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
      out.push({ z, w, name: `vs. ${e.gegner}`, link: e.link, quelle: 'eigene' });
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
  const key = `${[...quellen].sort().join(',')}|${run.version}|${Object.keys(run.data?.partien ?? {}).length}`;
  if (cache?.key === key) return cache.idx;
  const games = await sammeln(quellen);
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

export interface PlanZiel {
  key: string; // z. B. "N:d5", "P:f5", "O-O"
  san: string; // Anzeige: "Nd5", "f5", "O-O"
  n: number;
  punkte: number; // 0…1 aus Sicht der gewählten Seite
  /** häufigstes Ausgangsfeld (für den Pfeil) */
  von: string;
  nach: string;
  partien: number[];
}
export interface PlanSzenario {
  ziele: [string, string];
  n: number;
  punkte: number;
  partien: number[];
}
export interface PlanErgebnis {
  n: number;
  punkte: number;
  ziele: PlanZiel[];
  szenarien: PlanSzenario[];
  games: PGame[];
  /** je Partie der Halbzug, an dem die Stellung erreicht wurde */
  ply: Map<number, number>;
}

const ROLLE: Record<string, string> = { knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K', pawn: 'P' };

export async function plaene(pos: Position, seite: Color, quellen: PlanQuelle[], horizont = 20): Promise<PlanErgebnis> {
  const idx = await index(quellen);
  const treffer = idx.at.get(epd(pos)) ?? [];
  const ziele = new Map<string, PlanZiel & { vonZ: Map<string, number> }>();
  const jePartie: { gi: number; keys: string[]; p: number }[] = [];
  const ply = new Map<number, number>();
  let summe = 0;
  for (const [gi, start] of treffer) {
    const g = idx.games[gi];
    ply.set(gi, start);
    const p = seite === 'white' ? g.w : 1 - g.w;
    summe += p;
    const q = pos.clone();
    const keys = new Set<string>();
    for (let i = start; i < Math.min(g.z.length, start + horizont); i++) {
      const r = parseUci(g.z[i]);
      const m = r && normalizeMove(q, r);
      if (!m || !('from' in m) || !q.isLegal(m)) break;
      if (q.turn === seite) {
        const stein = q.board.get(m.from);
        const ziel = q.board.get(m.to);
        let key = '';
        let san = '';
        const nach = makeSquare(m.to);
        if (stein?.role === 'king' && ziel?.role === 'rook' && ziel.color === seite) key = san = m.to > m.from ? 'O-O' : 'O-O-O';
        else if (stein && !ziel && !(stein.role === 'pawn' && (m.from & 7) !== (m.to & 7))) {
          key = ROLLE[stein.role] + ':' + nach;
          san = (stein.role === 'pawn' ? '' : ROLLE[stein.role]) + nach;
        }
        if (key && !keys.has(key)) {
          keys.add(key);
          let z = ziele.get(key);
          if (!z) ziele.set(key, (z = { key, san, n: 0, punkte: 0, von: '', nach, partien: [], vonZ: new Map() }));
          z.n++;
          z.punkte += p;
          z.partien.push(gi);
          const v = makeSquare(m.from);
          z.vonZ.set(v, (z.vonZ.get(v) ?? 0) + 1);
        }
      }
      q.play(m);
    }
    jePartie.push({ gi, keys: [...keys], p });
  }
  const n = treffer.length;
  const minN = Math.max(2, Math.ceil(n * 0.05));
  const liste = [...ziele.values()]
    .filter((z) => z.n >= minN)
    .sort((a, b) => b.n - a.n)
    .map(({ vonZ, ...z }) => ({ ...z, punkte: z.punkte / z.n, von: [...vonZ.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '' }));
  // Szenarien: Paare der 15 häufigsten Ziele, die oft zusammen vorkommen
  // Ziele, die fast immer vorkommen (z. B. Rochade), unterscheiden keine Szenarien
  const top = new Set(liste.filter((z) => z.n < n * 0.9).slice(0, 15).map((z) => z.key));
  const paare = new Map<string, PlanSzenario>();
  for (const { gi, keys, p } of jePartie) {
    const k = keys.filter((x) => top.has(x)).sort();
    for (let i = 0; i < k.length; i++)
      for (let j = i + 1; j < k.length; j++) {
        const id = k[i] + '|' + k[j];
        let s = paare.get(id);
        if (!s) paare.set(id, (s = { ziele: [k[i], k[j]], n: 0, punkte: 0, partien: [] }));
        s.n++;
        s.punkte += p;
        s.partien.push(gi);
      }
  }
  const minS = Math.max(3, Math.ceil(n * 0.1));
  const szenarien = [...paare.values()]
    .filter((s) => s.n >= minS)
    .map((s) => ({ ...s, punkte: s.punkte / s.n }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 8);
  return { n, punkte: n ? summe / n : 0, ziele: liste, szenarien, games: idx.games, ply };
}
