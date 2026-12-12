// Zugeingabe per Tastatur wie im alten Programm (BRETT_JS, Feld „Zug eingeben (Z) …“ unter jedem Brett):
// SAN mit deutschen oder englischen Figurenbuchstaben (Sf3 = Nf3), UCI (e2e4), O-O / 0-0, e8=D.
// Ein Zug wird sofort gespielt, sobald die Eingabe eindeutig ist und kein längerer Zug mehr so beginnt; Enter erzwingt.
import type { Position } from 'chessops/chess';
import { makeSquare, squareFile } from 'chessops/util';

/** Zug als [von, nach, Umwandlung]; Rochade in chessops-Schreibweise (König auf Turmfeld). */
export type TypedMove = { from: string; to: string; promotion?: 'queen' | 'rook' | 'bishop' | 'knight' };

const BUCH: Record<string, string[]> = { knight: ['N', 'S', 'n', 's'], bishop: ['B', 'L', 'l'], rook: ['R', 'T', 'r', 't'], queen: ['Q', 'D', 'q'], king: ['K', 'k'] };
const UMW: Record<string, string[]> = { queen: ['q', 'Q', 'D'], rook: ['r', 'R', 'T'], bishop: ['b', 'B', 'L'], knight: ['n', 'N', 'S'] };
const PROMO_UCI: Record<string, string> = { queen: 'q', rook: 'r', bishop: 'b', knight: 'n' };

export const normInput = (t: string) => t.replace(/[\sx+#=:!?\-]/g, '');

interface Cand {
  move: TypedMove;
  keys: string[];
}

function candidates(pos: Position): Cand[] {
  const out: Cand[] = [];
  for (const [from, dests] of pos.allDests()) {
    const piece = pos.board.get(from);
    if (!piece) continue;
    const von = makeSquare(from);
    for (const to of dests) {
      const nach = makeSquare(to);
      const target = pos.board.get(to);
      if (piece.role === 'king' && target?.role === 'rook' && target.color === piece.color) {
        const kurz = squareFile(to) > squareFile(from);
        const kz = kurz ? 'g' : 'c';
        const uciStd = von + kz + von[1];
        out.push({ move: { from: von, to: nach }, keys: [von + nach, uciStd, ...(kurz ? ['OO', 'oo', '00'] : ['OOO', 'ooo', '000'])] });
        continue;
      }
      if (piece.role === 'pawn') {
        const sl = von[0] !== nach[0];
        const basis = sl ? von[0] + nach : nach;
        const prom = nach[1] === '8' || nach[1] === '1';
        if (prom) {
          for (const r of ['queen', 'rook', 'bishop', 'knight'] as const) {
            const keys = [von + nach + PROMO_UCI[r], ...UMW[r].map((x) => basis + x)];
            if (r === 'queen') keys.push(basis, von + nach);
            out.push({ move: { from: von, to: nach, promotion: r }, keys });
          }
        } else out.push({ move: { from: von, to: nach }, keys: [von + nach, basis] });
        continue;
      }
      const keys = [von + nach];
      for (const L of BUCH[piece.role]) keys.push(L + nach, L + von[0] + nach, L + von[1] + nach, L + von + nach);
      out.push({ move: { from: von, to: nach }, keys });
    }
  }
  return out;
}

/** exact: passende Züge; prefix: wie viele Züge noch länger so beginnen. */
export function matchTyped(pos: Position, text: string): { exact: TypedMove[]; prefix: number } {
  const s = normInput(text);
  if (!s) return { exact: [], prefix: 0 };
  const exact: TypedMove[] = [];
  let prefix = 0;
  for (const c of candidates(pos)) {
    if (c.keys.includes(s)) exact.push(c.move);
    if (c.keys.some((k) => k.length > s.length && k.startsWith(s))) prefix++;
  }
  return { exact, prefix };
}
