// Kommentar direkt im Trainer bearbeiten (Leon 19.12.): schreibt den Kommentar an den Lösungszug (★, erster
// eigener Zug) überall dort, wo die Stellung in den Repertoire-Dateien dieser Farbe vorkommt.
import { normalizeMove, type Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { ChildNode, Node, PgnNodeData } from 'chessops/pgn';
import { parseFile, writeFile as pgnText, startPos } from './pgntree';
import { readFile, writeFile } from './files.svelte';
import { epd, positionOf, type Card } from './trainer';
import type { LoadedRep } from './repertoires';

const CMD = /\[%(?:eval|csl|cal|clk|emt)[^\]]*\]/g;

/** Gibt die Zahl der geänderten Stellen zurück. */
export async function kommentarSetzen(c: Card, text: string, reps: LoadedRep[]): Promise<number> {
  const ziel = epd(positionOf(c));
  const zug = c.loesung[0];
  let gesamt = 0;
  for (const r of reps) {
    if (r.color !== c.farbe) continue;
    const { text: alt, lastModified } = await readFile(r.file);
    const games = parseFile(alt);
    let n = 0;
    for (const g of games) {
      let start: Position;
      try {
        start = startPos(g);
      } catch {
        continue;
      }
      const stack: [Node<PgnNodeData>, Position][] = [[g.moves, start]];
      while (stack.length) {
        const [node, pos] = stack.pop()!;
        const hier = pos.turn === c.farbe && epd(pos) === ziel;
        for (const kind of node.children) {
          const m = parseSan(pos, kind.data.san);
          if (!m) continue;
          if (hier && makeUci(normalizeMove(pos, m)) === zug) {
            const k = kind as ChildNode<PgnNodeData>;
            const cmds = (k.data.comments ?? []).join(' ').match(CMD) ?? [];
            const teile = [...cmds, text.trim()].filter(Boolean);
            k.data.comments = teile.length ? [teile.join(' ')] : undefined;
            n++;
          }
          const p = pos.clone();
          p.play(m);
          stack.push([kind, p]);
        }
      }
    }
    if (n) {
      await writeFile(r.file, pgnText(games), lastModified);
      gesamt += n;
    }
  }
  return gesamt;
}
