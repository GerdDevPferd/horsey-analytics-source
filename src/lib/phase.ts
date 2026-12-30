// Spielphasen, eine Regel für Review und Auswertung. Sie rechnet wie Lichess („Divider“), geht aber auch für Partien ohne
// Lichess-Analyse: Das Mittelspiel beginnt, wenn höchstens 10 Figuren (ohne Bauern und Könige) da sind, eine Grundreihe
// gelichtet ist oder die Steine beider Seiten ineinandergreifen; das Endspiel mit höchstens 6 Figuren.
import type { Board } from 'chessops/board';
import { SquareSet } from 'chessops/squareSet';

export const PHASEN = ['eroeffnung', 'mittelspiel', 'endspiel'] as const;
export type Phase = (typeof PHASEN)[number];

/** Wert eines 2×2-Felds in Reihe y (1–7) mit w weißen und s schwarzen Steinen */
function wert(y: number, w: number, s: number): number {
  switch (10 * w + s) {
    case 10: return 1 + (8 - y);
    case 20: return y > 2 ? 2 + (y - 2) : 0;
    case 30:
    case 40: return y > 1 ? 3 + (y - 1) : 0;
    case 1: return 1 + y;
    case 11: return 5 + Math.abs(4 - y);
    case 21: return 4 + (y - 1);
    case 31: return 5 + (y - 1);
    case 2: return y < 6 ? 2 + (6 - y) : 0;
    case 12: return 4 + (7 - y);
    case 22: return 7;
    case 3:
    case 4: return y < 7 ? 3 + (7 - y) : 0;
    case 13: return 5 + (7 - y);
    default: return 0;
  }
}
const FELDER = Array.from({ length: 49 }, (_, i) => {
  const [x, y] = [i % 7, Math.floor(i / 7)];
  const sq = 8 * y + x;
  return { y: y + 1, set: SquareSet.empty().with(sq).with(sq + 1).with(sq + 8).with(sq + 9) };
});
const verzahnt = (b: Board) => FELDER.reduce((a, { y, set }) => a + wert(y, b.white.intersect(set).size(), b.black.intersect(set).size()), 0) > 150;

/** Phase einer einzelnen Stellung; in einer Partie geht es nie zurück (phasenfolge) */
export function phaseVon(b: Board): Phase {
  const figuren = b.occupied.diff(b.pawn).diff(b.king).size();
  if (figuren <= 6) return 'endspiel';
  const gelichtet = b.white.intersect(SquareSet.fromRank(0)).size() < 4 || b.black.intersect(SquareSet.fromRank(7)).size() < 4;
  return figuren <= 10 || gelichtet || verzahnt(b) ? 'mittelspiel' : 'eroeffnung';
}
/** Phasen der Stellungen einer Partie der Reihe nach */
export function phasenfolge(): (b: Board) => Phase {
  let stufe = 0;
  return (b) => {
    if (stufe < 2) stufe = Math.max(stufe, PHASEN.indexOf(phaseVon(b)));
    return PHASEN[stufe];
  };
}
