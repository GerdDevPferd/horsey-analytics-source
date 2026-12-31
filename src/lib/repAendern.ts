// Einen Zug im Repertoire durch einen besseren ersetzen (Leon 30.12.): Das Start-Repertoire entsteht aus den eigenen
// Zügen und enthielt damit auch genau den Zug, vor dem das erste Ergebnis warnt.
import { makeSan, parseSan } from 'chessops/san';
import { normalizeMove, type Position } from 'chessops/chess';
import { makeUci, parseUci } from 'chessops/util';
import { ChildNode, type Node, type PgnNodeData } from 'chessops/pgn';
import { parseFile, startPos, writeFile, type PgnGame } from './pgntree';
import { epd } from './stellung';

export interface Ersatz {
  farbe: 'white' | 'black';
  pos: Position;
  /** Züge in chessops-Schreibweise (Rochade als „König schlägt Turm“) */
  alt: string;
  neu: string;
}

function lauf(games: PgnGame[], f: (n: Node<PgnNodeData>, pos: Position) => void) {
  for (const g of games) {
    const stapel: [Node<PgnNodeData>, Position][] = [[g.moves, startPos(g)]];
    while (stapel.length) {
      const [n, pos] = stapel.pop()!;
      f(n, pos);
      for (const c of n.children) {
        const m = parseSan(pos, c.data.san);
        if (!m) continue;
        const np = pos.clone();
        np.play(m);
        stapel.push([c, np]);
      }
    }
  }
}
const uciVon = (pos: Position, san: string) => {
  const m = parseSan(pos, san);
  return m && makeUci(normalizeMove(pos, m));
};

/** Nimmt die alten Züge samt allem dahinter heraus und trägt die neuen ein, überall wo die Stellung vorkommt */
export function zuegeErsetzen(text: string, ersatz: Ersatz[]): { text: string; ersetzt: Ersatz[] } {
  const games = parseFile(text);
  const nach = new Map(ersatz.map((e) => [`${epd(e.pos)}|${e.alt}`, e]));
  const ersetzt = new Set<Ersatz>();
  lauf(games, (n, pos) => {
    const stelle = epd(pos);
    for (const c of [...n.children]) {
      const e = nach.get(`${stelle}|${uciVon(pos, c.data.san)}`);
      if (!e || e.farbe !== pos.turn) continue;
      const i = n.children.indexOf(c);
      const da = n.children.some((x) => uciVon(pos, x.data.san) === e.neu);
      n.children.splice(i, 1, ...(da ? [] : [new ChildNode<PgnNodeData>({ san: makeSan(pos, parseUci(e.neu)!) })]));
      ersetzt.add(e);
    }
  });
  return ersetzt.size ? { text: writeFile(games), ersetzt: [...ersetzt] } : { text, ersetzt: [] };
}

/** Stellungen, in denen du am Zug bist (wie derive.stellungenAmZug, aber aus der Datei) */
export function stellungenAmZug(text: string, farbe: 'white' | 'black'): number {
  const s = new Set<string>();
  lauf(parseFile(text), (n, pos) => void (pos.turn === farbe && n.children.length && s.add(epd(pos))));
  return s.size;
}
