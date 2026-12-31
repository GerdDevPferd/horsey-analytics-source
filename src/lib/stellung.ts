// Kleine Helfer rund um Stellungen (chessops), eine Stelle für die ganze App.
import { Chess, type Position } from 'chessops/chess';
import { makeCastlingFen, makeFen, parseFen } from 'chessops/fen';
import type { SquareSet } from 'chessops/squareSet';

export const fromFen = (fen: string): Position => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
export const fenOf = (p: Position): string => makeFen(p.toSetup());
/** FEN ohne die Zugzähler */
export const epdVon = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');
/** EPD wie python-chess board.epd(): Stellung, Zugrecht, Rochade, e.p. (nur wenn schlagbar) */
export function epd(p: Position): string {
  // En passant zählt nur, wenn es wirklich geht: das prüft chessops
  if (p.epSquare !== undefined) return epdVon(fenOf(p));
  const rechte = p.castles.castlingRights;
  return `${brettFen(p)} ${p.turn[0]} ${rechte.isEmpty() ? '-' : makeCastlingFen(p.board, rechte)} -`;
}

// Die Stellung als Text entsteht hunderttausendfach (jede Stellung jeder Partie). makeFen kopiert dafür das Brett und fragt
// jedes Feld einzeln; hier wird je Figurenart nur gelesen, was da ist.
const FIGUREN = [['pawn', 'P', 'p'], ['knight', 'N', 'n'], ['bishop', 'B', 'b'], ['rook', 'R', 'r'], ['queen', 'Q', 'q'], ['king', 'K', 'k']] as const;
const feld: string[] = new Array(64).fill('');
function legen(s: SquareSet, zeichen: string) {
  for (let x = s.lo; x; x &= x - 1) feld[31 - Math.clz32(x & -x)] = zeichen;
  for (let x = s.hi; x; x &= x - 1) feld[63 - Math.clz32(x & -x)] = zeichen;
}
function brettFen(p: Position): string {
  const b = p.board;
  feld.fill('');
  for (const [art, w, s] of FIGUREN) {
    legen(b[art].intersect(b.white), w);
    legen(b[art].intersect(b.black), s);
  }
  let fen = '';
  for (let r = 56; r >= 0; r -= 8) {
    let leer = 0;
    for (let i = r; i < r + 8; i++) {
      if (!feld[i]) {
        leer++;
        continue;
      }
      if (leer) fen += leer;
      leer = 0;
      fen += feld[i];
    }
    if (leer) fen += leer;
    if (r) fen += '/';
  }
  return fen;
}
