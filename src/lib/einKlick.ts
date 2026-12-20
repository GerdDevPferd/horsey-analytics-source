// 1-Klick-Züge (Leon 20.12.: auch in den Taktik-Werkzeugen): Klick auf ein Zielfeld zieht die einzige eigene
// Figur, die dorthin kann. Können mehrere, entscheidet `bevorzugt` (z. B. die Lösung), sonst geschieht nichts.
import { normalizeMove, type Position } from 'chessops/chess';
import { makeSquare, makeUci, parseSquare } from 'chessops/util';
import type { NormalMove } from 'chessops/types';

export function einKlickZug(pos: Position, sq: string, bevorzugt: string[] = []): string | null {
  const to = parseSquare(sq);
  if (to === undefined) return null;
  const kand: string[] = [];
  // Rochade: Klick auf g1/c1 (g8/c8) – chessops führt sie als König → Turmfeld
  const koenig = pos.board.kingOf(pos.turn);
  if (koenig !== undefined && !pos.board.get(to)) {
    const reihe = pos.turn === 'white' ? '1' : '8';
    for (const turm of pos.dests(koenig)) {
      if (pos.board.get(turm)?.role !== 'rook' || pos.board.get(turm)?.color !== pos.turn) continue;
      if ((turm > koenig ? 'g' : 'c') + reihe === sq) kand.push(makeUci(normalizeMove(pos, { from: koenig, to: turm } as NormalMove)));
    }
  }
  for (const [from, dests] of pos.allDests()) {
    if (!dests.has(to)) continue;
    const promo = pos.board.get(from)?.role === 'pawn' && (sq[1] === '8' || sq[1] === '1');
    kand.push(promo ? makeSquare(from) + sq + 'q' : makeUci(normalizeMove(pos, { from, to } as NormalMove)));
  }
  if (!kand.length) return null;
  const vorzug = bevorzugt.find((m) => kand.includes(m));
  if (vorzug) return vorzug;
  return kand.length === 1 ? kand[0] : null;
}
