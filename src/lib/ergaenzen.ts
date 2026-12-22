// Bestehendes Repertoire mit dem Generator ergänzen und Varianten herauslösen (Leon 22.12.).
import { makeSan, parseSan } from 'chessops/san';
import { normalizeMove, type Position } from 'chessops/chess';
import { makeUci } from 'chessops/util';
import { ChildNode, Node, type PgnNodeData } from 'chessops/pgn';
import { epd } from './trainer';
import { nodeAt, startPos, type Path, type PgnGame } from './pgntree';
import type { GKnoten } from './generator';

/** Stellung im Repertoire: alle Kapitel zu einem Baum vereint */
export interface RepKnoten {
  uci: string;
  san: string;
  eltern: RepKnoten | null;
  kinder: Map<string, RepKnoten>;
  /** erste Fundstelle in der Datei, dort werden neue Züge angehängt */
  pgn: Node<PgnNodeData>;
}
export interface RepBaum {
  wurzel: RepKnoten;
  /** Stellung (EPD) mit eigenem Zug → Stelle im Baum */
  eigene: Map<string, RepKnoten>;
}

/** Kapitel mit eigener Startstellung bleiben außen vor */
const vonAnfang = (g: PgnGame) => !g.headers.get('FEN');

export function repBaum(games: PgnGame[], farbe: 'white' | 'black'): RepBaum | null {
  const erstes = games.find(vonAnfang);
  if (!erstes) return null;
  const wurzel: RepKnoten = { uci: '', san: '', eltern: null, kinder: new Map(), pgn: erstes.moves };
  const eigene = new Map<string, RepKnoten>();
  for (const g of games.filter(vonAnfang)) {
    const stapel: [Node<PgnNodeData>, Position, RepKnoten][] = [[g.moves, startPos(g), wurzel]];
    while (stapel.length) {
      const [n, pos, r] = stapel.pop()!;
      if (pos.turn === farbe && n.children.length) {
        const k = epd(pos);
        if (!eigene.has(k)) eigene.set(k, r);
      }
      for (const c of n.children) {
        const m = parseSan(pos, c.data.san);
        if (!m) continue;
        const uci = makeUci(normalizeMove(pos, m));
        let kind = r.kinder.get(uci);
        if (!kind) r.kinder.set(uci, (kind = { uci, san: makeSan(pos, m), eltern: r, kinder: new Map(), pgn: c }));
        const np = pos.clone();
        np.play(m);
        stapel.push([c, np, kind]);
      }
    }
  }
  return { wurzel, eigene };
}

function alsPgnKnoten(k: GKnoten, kommentar: (k: GKnoten) => string): ChildNode<PgnNodeData> {
  const text = kommentar(k);
  const n = new ChildNode<PgnNodeData>(text ? { san: k.san, comments: [text] } : { san: k.san });
  n.children = k.kinder.map((c) => alsPgnKnoten(c, kommentar));
  return n;
}

/** Hängt alles aus dem Generator-Baum, was im Repertoire noch fehlt, an die passende Stelle der Datei. */
export function einfuegen(baum: RepBaum, neu: GKnoten, kommentar: (k: GKnoten) => string) {
  const stapel: [RepKnoten, GKnoten][] = [[baum.wurzel, neu]];
  while (stapel.length) {
    const [r, k] = stapel.pop()!;
    for (const c of k.kinder) {
      const da = r.kinder.get(c.uci);
      if (da) stapel.push([da, c]);
      else r.pgn.children.push(alsPgnKnoten(c, kommentar));
    }
  }
}

const kopie = (n: ChildNode<PgnNodeData>): ChildNode<PgnNodeData> => {
  const k = new ChildNode<PgnNodeData>(structuredClone(n.data));
  k.children = n.children.map(kopie);
  return k;
};

/** Variante herauslösen: Kapitel mit den Zügen bis zur Stellung (ohne Abzweigungen) und allem, was danach kommt. */
export function varianteHeraus(g: PgnGame, weg: Path, name: string, farbe: 'white' | 'black'): PgnGame {
  const headers = new Map(g.headers);
  headers.set('Event', name);
  headers.set('Orientation', farbe);
  if (headers.has('ChapterName')) headers.set('ChapterName', name);
  const moves = new Node<PgnNodeData>();
  let ziel: Node<PgnNodeData> = moves;
  weg.forEach((_, i) => {
    const alt = nodeAt(g, weg.slice(0, i + 1)) as ChildNode<PgnNodeData>;
    const neu = i === weg.length - 1 ? kopie(alt) : new ChildNode<PgnNodeData>(structuredClone(alt.data));
    ziel.children.push(neu);
    ziel = neu;
  });
  return { headers, comments: g.comments ? [...g.comments] : [], moves };
}
