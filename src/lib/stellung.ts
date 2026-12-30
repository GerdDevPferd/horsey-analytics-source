// Kleine Helfer rund um Stellungen (chessops), eine Stelle für die ganze App.
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';

export const fromFen = (fen: string): Position => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
export const fenOf = (p: Position): string => makeFen(p.toSetup());
/** FEN ohne die Zugzähler */
export const epdVon = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');
/** EPD wie python-chess board.epd(): Stellung, Zugrecht, Rochade, e.p. (nur wenn schlagbar) */
export const epd = (p: Position): string => epdVon(fenOf(p));
