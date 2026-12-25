import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { pruefe, stufe, waehle, type Entscheidung, type Pruefung } from '../../packages/regel-engine/src/engine';

/** Was der Rule-Bot rechnen soll; mit uci: Regel-Check für diesen Zug, sonst der Zug des Bots */
export interface Auftrag {
  fen: string;
  stufe: number;
  /** bisherige Stellungen der Partie (stellungsSchluessel) */
  verlauf: string[];
  zufall?: boolean;
  uci?: string;
}

export function rechne(a: Auftrag): Entscheidung | Pruefung | null {
  const pos = Chess.fromSetup(parseFen(a.fen).unwrap()).unwrap();
  const { level, aus, pruefTiefe, nachsicht } = stufe(a.stufe);
  const { verlauf } = a;
  if (a.uci) return pruefe(pos, a.uci, level, aus, { pruefTiefe, nachsicht, verlauf });
  return waehle(pos, level, { zufall: !!a.zufall, aus, pruefTiefe, nachsicht, verlauf });
}
