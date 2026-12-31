// Der Weg einer Partie: Stellungen und Züge, einmal nachgespielt und für alle Auswertungen gemerkt. Vorher spielte jeder
// Reiter dieselben Partien für sich nach. Nachgespielt wird nur so weit, wie jemand fragt.
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { epd } from './stellung';

export interface Weg {
  /** Stellung nach i Halbzügen; [0] ist die Grundstellung */
  epds: string[];
  /** Züge, Rochade als „König schlägt Turm“ (wie im Repertoire-Index) */
  ucis: string[];
  /** Züge, wie chessops sie liest (Rochade e1g1) */
  roh: string[];
  /** Zugfolge der Partie, ganz */
  sans: string[];
}
interface Merker extends Weg {
  moves: string;
  /** Stellung am Ende des Gemerkten; null = Partie zu Ende oder Zug unlesbar */
  pos: Position | null;
}
const da = new WeakMap<object, Merker>();

/** Weg der Partie über mindestens n Halbzüge (oder bis zum Ende). Schon Gemerktes kann länger sein: selbst begrenzen. */
export function wegDer(g: { moves: string }, n: number): Weg {
  let w = da.get(g);
  if (!w || w.moves !== g.moves) {
    const pos = Chess.default();
    da.set(g, (w = { moves: g.moves, epds: [epd(pos)], ucis: [], roh: [], sans: g.moves.split(' ').filter(Boolean), pos }));
  }
  while (w.pos && w.ucis.length < n) {
    const san = w.sans[w.ucis.length];
    const m = san === undefined ? undefined : parseSan(w.pos, san);
    if (!m) {
      w.pos = null;
      break;
    }
    w.ucis.push(makeUci(normalizeMove(w.pos, m)));
    w.roh.push(makeUci(m));
    w.pos.play(m);
    w.epds.push(epd(w.pos));
  }
  return w;
}
