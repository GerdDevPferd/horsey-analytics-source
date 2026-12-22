// Wie wahrscheinlich kommt eine Stellung des Repertoires in deinen Partien vor? (Leon 22.12.: der Trainer zeigt neue
// Stellungen in dieser Reihenfolge). Deine Züge gelten als sicher; Gegnerzüge nach der Lichess-Datenbank (nur schon
// gespeicherte Zahlen, keine Abfrage), verfeinert durch deine eigenen Partien. Ohne Zahlen gleich verteilt.
import type { Position } from 'chessops/chess';
import type { ChildNode, Node, PgnNodeData } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import { normalizeMove } from 'chessops/chess';
import { makeUci } from 'chessops/util';
import { epd, type Card } from './trainer';
import { startPos, type PgnGame } from './pgntree';
import type { ExplorerResult } from './explorer.svelte';

export type Farbe = 'white' | 'black';
export interface Quellen {
  db: (pos: Position) => Promise<ExplorerResult | null>;
  eigene: (pos: Position, farbe: Farbe) => Promise<ExplorerResult | null>;
}
/** so viele „gedachte“ Partien wiegt die Datenbank gegenüber den eigenen */
const GEWICHT_DB = 30;

const zahl = (r: { white: number; draws: number; black: number } | null | undefined) => (r ? r.white + r.draws + r.black : 0);

/** Anteil jedes Gegnerzugs (UCI) an einer Stellung */
export function anteile(ucis: string[], db: ExplorerResult | null, eigene: ExplorerResult | null): number[] {
  const nDb = zahl(db);
  const nEig = zahl(eigene);
  const von = (r: ExplorerResult | null, u: string) => zahl(r?.moves.find((m) => m.uci === u));
  return ucis.map((u) => {
    const grund = nDb ? von(db, u) / nDb : 1 / ucis.length;
    return (von(eigene, u) + GEWICHT_DB * grund) / (nEig + GEWICHT_DB);
  });
}

/** Wahrscheinlichkeit je Karte (Schlüssel wie im Trainer); führen mehrere Wege hin, zählt der häufigste */
export async function haeufigkeiten(files: { color: Farbe; games: PgnGame[] }[], q: Quellen): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const cache = new Map<string, Promise<[ExplorerResult | null, ExplorerResult | null]>>();
  const stat = (pos: Position, farbe: Farbe) => {
    const k = `${farbe}|${epd(pos)}`;
    let p = cache.get(k);
    if (!p) cache.set(k, (p = Promise.all([q.db(pos), q.eigene(pos, farbe)])));
    return p;
  };
  for (const f of files) {
    for (const g of f.games) {
      let start: Position;
      try {
        start = startPos(g);
      } catch {
        continue;
      }
      // Dateien mit eigener Startstellung: Häufigkeit unbekannt, ans Ende
      let ebene: [Node<PgnNodeData>, Position, number][] = [[g.moves, start, g.headers.get('FEN') ? 0 : 1]];
      while (ebene.length) {
        const naechste = await Promise.all(
          ebene.map(async ([n, pos, p]) => {
            const kids: [ChildNode<PgnNodeData>, Position, string][] = [];
            for (const c of n.children) {
              const m = parseSan(pos, c.data.san);
              if (!m) continue;
              const np = pos.clone();
              np.play(m);
              kids.push([c, np, makeUci(normalizeMove(pos, m))]);
            }
            if (!kids.length) return [];
            if (pos.turn === f.color) {
              const k = `${f.color}|${epd(pos)}`;
              out.set(k, Math.max(out.get(k) ?? 0, p));
              return kids.map(([c, np]): [Node<PgnNodeData>, Position, number] => [c, np, p]);
            }
            const [db, eigene] = await stat(pos, f.color);
            const a = anteile(kids.map((x) => x[2]), db, eigene);
            return kids.map(([c, np], i): [Node<PgnNodeData>, Position, number] => [c, np, p * a[i]]);
          }),
        );
        ebene = naechste.flat();
      }
    }
  }
  return out;
}

/** Karten.rang setzen: 0 = häufigste; bei Gleichstand in Repertoire-Reihenfolge */
export function rangSetzen(cards: Map<string, Card>, p: Map<string, number>) {
  [...cards.values()]
    .sort((a, b) => (p.get(b.key) ?? 0) - (p.get(a.key) ?? 0) || a.ordnung - b.ordnung)
    .forEach((c, i) => (c.rang = i));
}
