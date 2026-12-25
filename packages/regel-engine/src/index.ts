// Regel-Engine (Horsey Analytics): ein Schachgegner, der nach festen, erklärten Faustregeln zieht.
// API: zugFuerFen(fen, level) → bester Zug + Regel + Begründung. Ausführlich: README.md.
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { waehle, type Entscheidung, type Level, type Optionen } from './engine';
import { erklaere, regelName, type Sprache } from './texte';

export * from './engine';
export * from './texte';
export { Pruefsuche } from './suche';

export interface Zug {
  /** UCI in Standardschreibweise (Rochade e1g1) */
  uci: string;
  /** UCI wie chessops (Rochade König→Turm, e1h1) */
  uciChessops: string;
  regel: Entscheidung['regel'];
  /** Level, auf dem die Regel dazukommt */
  regelLevel: Level;
  name: string;
  begruendung: string;
  entscheidung: Entscheidung;
}

/** Standard-UCI (e1g1) aus chessops-UCI (e1h1) */
function standardUci(pos: Chess, e: Entscheidung): string {
  const { from, to } = e.move;
  const p = pos.board.get(from);
  const ziel = pos.board.get(to);
  if (p?.role === 'king' && ziel?.role === 'rook' && ziel.color === p.color) {
    const f = to > from ? 'g' : 'c';
    return e.uci.slice(0, 2) + f + e.uci[1];
  }
  return e.uci;
}

/** Bester Zug für eine Stellung (FEN) auf einem Level 1–6; null, wenn es keinen legalen Zug gibt. */
export function zugFuerFen(fen: string, level: Level, opt: Partial<Optionen> & { sprache?: Sprache } = {}): Zug | null {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const e = waehle(pos, level, { zufall: opt.zufall ?? true, rng: opt.rng, aus: opt.aus, pruefTiefe: opt.pruefTiefe, nachsicht: opt.nachsicht, verlauf: opt.verlauf });
  if (!e) return null;
  const lang = opt.sprache ?? 'en';
  return { uci: standardUci(pos, e), uciChessops: e.uci, regel: e.regel, regelLevel: e.level, name: regelName(e, lang), begruendung: erklaere(e, lang), entscheidung: e };
}
