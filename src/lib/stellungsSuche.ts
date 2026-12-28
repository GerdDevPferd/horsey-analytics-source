// Stellungssuche nach Figuren (Leon 19.12., Punkt 26): Muster auf einem Brett aufbauen und in Repertoire,
// eigenen Partien und eigenen Datenbanken die Stellungen finden, die dazu passen.
import { Chess } from 'chessops/chess';
import type { Position } from 'chessops/chess';
import type { Board } from 'chessops/board';
import { makeFen, parseBoardFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { ChildNode, Node, PgnNodeData } from 'chessops/pgn';
import { loadAll } from './repertoires';
import { run, ensureLoaded } from './gamesRun.svelte';
import * as E from './eigeneDbs.svelte';

/** figuren: gesetzte Figuren müssen dort stehen, Rest egal; genau: ganzes Brett gleich; bauern: alle Bauern genau so, Figuren egal */
export type Modus = 'figuren' | 'genau' | 'bauern';

export interface Treffer {
  /** eigene Partie (ID aus der Auswertung) */
  partie?: string;
  quelle: 'rep' | 'eigene' | 'edb';
  titel: string;
  unter: string;
  ucis: string[];
  /** Züge in SAN bis zur Trefferstellung (für den Editor) */
  sans: string[];
  /** Stellung des Treffers (Vorschau, Labels) */
  fen: string;
  ply: number;
  dreh: boolean;
}

export interface Suche {
  boardFen: string;
  modus: Modus;
  /** auch mit vertauschten Farben (Brett gespiegelt) */
  gespiegelt: boolean;
  bisPly: number;
  rep: boolean;
  eigene: boolean;
  dbs: string[];
}

type Pruefer = (b: Board) => boolean;

function spiegeln(b: Board): Board {
  const n = b.clone();
  n.clear();
  for (const [sq, p] of b) n.set(sq ^ 56, { role: p.role, color: p.color === 'white' ? 'black' : 'white' });
  return n;
}

function prueferFuer(muster: Board, modus: Modus): Pruefer {
  if (modus === 'genau') return (b) => b.occupied.equals(muster.occupied) && b.white.equals(muster.white) && ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'].every((r) => b[r as 'pawn'].equals(muster[r as 'pawn']));
  if (modus === 'bauern') {
    const w = muster.pawn.intersect(muster.white);
    const s = muster.pawn.intersect(muster.black);
    return (b) => b.pawn.intersect(b.white).equals(w) && b.pawn.intersect(b.black).equals(s);
  }
  const felder = [...muster].map(([sq, p]) => [sq, p.role, p.color] as const);
  return (b) => {
    for (const [sq, r, c] of felder) {
      const p = b.get(sq);
      if (!p || p.role !== r || p.color !== c) return false;
    }
    return true;
  };
}

export function musterLeer(boardFen: string): boolean {
  const b = parseBoardFen(boardFen);
  return b.isErr || b.value.occupied.isEmpty();
}

const pause = () => new Promise((r) => setTimeout(r, 0));

export async function suchen(s: Suche, fortschritt?: (text: string, n: number) => void, abbruch?: () => boolean): Promise<{ treffer: Treffer[]; voll: boolean }> {
  const bf = parseBoardFen(s.boardFen);
  if (bf.isErr) return { treffer: [], voll: false };
  const pr = [prueferFuer(bf.value, s.modus)];
  if (s.gespiegelt) pr.push(prueferFuer(spiegeln(bf.value), s.modus));
  const passt = (p: Position) => pr.some((f) => f(p.board));
  const MAX = 300;
  const treffer: Treffer[] = [];
  const voll = () => treffer.length >= MAX;

  // Partien (SAN-Folgen): erste passende Stellung je Partie
  const partieDurch = (sans: string[]): [string[], number, string[], string] | null => {
    const p = Chess.default();
    const ucis: string[] = [];
    for (let i = 0; i <= Math.min(sans.length, s.bisPly); i++) {
      if (i > 0 && passt(p)) return [ucis, i, sans.slice(0, i), makeFen(p.toSetup())];
      if (i === sans.length) break;
      const m = parseSan(p, sans[i]);
      if (!m) break;
      ucis.push(makeUci(m));
      p.play(m);
    }
    return null;
  };

  if (s.rep && !voll()) {
    fortschritt?.('rep', 0);
    for (const r of await loadAll()) {
      const gesehen = new Set<string>();
      for (const g of r.games) {
        if (g.headers.get('FEN')) continue;
        const stack: [Node<PgnNodeData>, Position, string[], string[]][] = [[g.moves, Chess.default(), [], []]];
        while (stack.length && !voll()) {
          const [n, pos, ucis, sans] = stack.pop()!;
          if (ucis.length && passt(pos)) {
            const k = ucis.join(' ');
            if (!gesehen.has(k)) {
              gesehen.add(k);
              treffer.push({ quelle: 'rep', titel: r.name, unter: zugText(sans), ucis, sans, fen: makeFen(pos.toSetup()), ply: ucis.length, dreh: r.color === 'black' });
            }
            continue; // tiefere Stellungen derselben Linie nicht noch einmal
          }
          if (ucis.length >= s.bisPly) continue;
          for (const c of n.children as ChildNode<PgnNodeData>[]) {
            const m = parseSan(pos, c.data.san);
            if (!m) continue;
            const np = pos.clone();
            np.play(m);
            stack.push([c, np, [...ucis, makeUci(m)], [...sans, c.data.san]]);
          }
        }
      }
    }
  }

  if (s.eigene && !voll()) {
    await ensureLoaded();
    const liste = Object.values(run.data?.partien ?? {}).sort((a, b) => (b.zeit_ms || 0) - (a.zeit_ms || 0));
    for (let i = 0; i < liste.length && !voll(); i++) {
      if (i % 300 === 0) {
        fortschritt?.('eigene', i);
        await pause();
        if (abbruch?.()) break;
      }
      const g = liste[i];
      const r = partieDurch(g.moves.split(' ').filter(Boolean));
      if (!r) continue;
      const datum = g.zeit_ms ? new Date(g.zeit_ms).toLocaleDateString() : '';
      treffer.push({ quelle: 'eigene', partie: g.id, titel: `${g.farbe === 'white' ? '♔' : '♚'} – ${g.gegner}`, unter: `${datum} · ${g.ergebnis} · ${g.tempo ?? ''}`, ucis: r[0], ply: r[1], sans: r[2], fen: r[3], dreh: g.farbe === 'black' });
    }
  }

  for (const id of s.dbs) {
    if (voll() || abbruch?.()) break;
    const meta = E.edb.liste.find((d) => d.id === id);
    const ps = await E.partienVon(id);
    const erg = ['*', '1-0', '½-½', '0-1'];
    for (let i = 0; i < ps.length && !voll(); i++) {
      if (i % 500 === 0) {
        fortschritt?.(meta?.name ?? 'DB', i);
        await pause();
        if (abbruch?.()) break;
      }
      const [w, b, we, be, r, d, ev] = ps[i];
      const t = partieDurch(ps[i][7].split(' '));
      if (!t) continue;
      treffer.push({ quelle: 'edb', titel: `${w}${we ? ' ' + we : ''} – ${b}${be ? ' ' + be : ''}`, unter: [meta?.name, ev, d.slice(0, 4).replace(/\?/g, ''), erg[r]].filter(Boolean).join(' · '), ucis: t[0], ply: t[1], sans: t[2], fen: t[3], dreh: false });
    }
  }
  return { treffer, voll: voll() };
}

function zugText(sans: string[]): string {
  return sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}.${s}`)).join(' ');
}
