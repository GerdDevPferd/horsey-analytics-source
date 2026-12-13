// Sichtbare Bewertung fürs Analysebrett (Leons Liste Frage 29): rein regelbasiert, ohne Engine.
// - Feldkontrolle: wie viele Figuren jeder Seite ein Feld angreifen (Differenz eingefärbt)
// - Starke Felder (Vorposten): von einem eigenen Bauern gedeckt, kein gegnerischer Bauer kann sie je angreifen
// - Hängende Figuren: angegriffen und nicht gedeckt, oder von einer billigeren Figur angegriffen
import type { Position } from 'chessops/chess';
import { attacks } from 'chessops/attacks';

import { makeSquare, squareFile, squareRank } from 'chessops/util';
import type { Color, Role } from 'chessops/types';

export interface Sicht {
  kontrolle: boolean;
  vorposten: boolean;
  haengend: boolean;
}

const WERT: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };

/** Angreifer je Feld und Farbe (Werte der angreifenden Figuren) */
function angreifer(pos: Position): Record<Color, number[][]> {
  const out: Record<Color, number[][]> = { white: [], black: [] };
  for (let s = 0; s < 64; s++) out.white[s] = [], out.black[s] = [];
  const occ = pos.board.occupied;
  for (const sq of occ) {
    const p = pos.board.get(sq)!;
    for (const z of attacks(p, sq, occ)) out[p.color][z].push(WERT[p.role]);
  }
  return out;
}

/** CSS-Klassen je Feld für Chessground (highlight.custom) */
export function kontrollFelder(pos: Position): Map<string, string> {
  const a = angreifer(pos);
  const m = new Map<string, string>();
  for (let s = 0; s < 64; s++) {
    const d = a.white[s].length - a.black[s].length;
    if (!d) continue;
    m.set(makeSquare(s), `vk-${d > 0 ? 'w' : 'b'}${Math.min(3, Math.abs(d))}`);
  }
  return m;
}

/** Vorposten je Farbe: Feld in der gegnerischen Hälfte (Reihe 4–6 aus eigener Sicht),
 *  von eigenem Bauern gedeckt, kein gegnerischer Bauer auf den Nachbarlinien davor */
export function vorposten(pos: Position): { sq: string; farbe: Color; besetzt: boolean }[] {
  const out: { sq: string; farbe: Color; besetzt: boolean }[] = [];
  for (const farbe of ['white', 'black'] as const) {
    const eigeneBauern = pos.board.pieces(farbe, 'pawn');
    const gegnerBauern = pos.board.pieces(farbe === 'white' ? 'black' : 'white', 'pawn');
    for (let s = 0; s < 64; s++) {
      const r = squareRank(s);
      const rel = farbe === 'white' ? r : 7 - r;
      if (rel < 3 || rel > 5) continue;
      const f = squareFile(s);
      // gedeckt von eigenem Bauern?
      let gedeckt = false;
      for (const b of eigeneBauern) {
        if (Math.abs(squareFile(b) - f) === 1 && squareRank(b) === r + (farbe === 'white' ? -1 : 1)) gedeckt = true;
      }
      if (!gedeckt) continue;
      // kann ein gegnerischer Bauer das Feld je angreifen?
      let bedroht = false;
      for (const b of gegnerBauern) {
        if (Math.abs(squareFile(b) - f) !== 1) continue;
        if (farbe === 'white' ? squareRank(b) > r : squareRank(b) < r) bedroht = true;
      }
      if (bedroht) continue;
      const p = pos.board.get(s);
      if (p?.role === 'pawn') continue;
      out.push({ sq: makeSquare(s), farbe, besetzt: !!p && p.color === farbe && (p.role === 'knight' || p.role === 'bishop') });
    }
  }
  return out;
}

/** Hängende Figuren (ohne König): angegriffen und ungedeckt, oder billigster Angreifer < Figurwert */
export function haengend(pos: Position): string[] {
  const a = angreifer(pos);
  const out: string[] = [];
  for (const sq of pos.board.occupied) {
    const p = pos.board.get(sq)!;
    if (p.role === 'king') continue;
    const gegner = p.color === 'white' ? 'black' : 'white';
    const ang = a[gegner][sq];
    if (!ang.length) continue;
    const deck = a[p.color][sq];
    if (!deck.length || Math.min(...ang) < WERT[p.role]) out.push(makeSquare(sq));
  }
  return out;
}

