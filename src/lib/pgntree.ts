// Zugbaum einer Repertoire-Datei: Lesen, Ändern und wieder als PGN schreiben (chessops).
// Ein Knoten wird über seinen Pfad angesprochen: die Liste der Varianten-Nummern ab dem Start
// ([] = Ausgangsstellung, [0,0,1] = zweite Variante im dritten Halbzug).
import { parsePgn, makePgn, emptyHeaders, startingPosition, ChildNode, type Game, type Node, type PgnNodeData } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';
import type { Position } from 'chessops/chess';
import type { Move } from 'chessops/types';

export type PgnGame = Game<PgnNodeData>;
export type Path = number[];

export function parseFile(text: string): PgnGame[] {
  return parsePgn(text, emptyHeaders).filter((g) => g.moves.children.length || g.headers.size);
}

export function writeFile(games: PgnGame[]): string {
  return games.map((g) => makePgn(g).trim()).join('\n\n') + '\n';
}

export function chapterName(g: PgnGame, i: number): string {
  const e = (g.headers.get('ChapterName') || g.headers.get('Event') || '').trim();
  return e && e !== '?' ? e : `Kapitel ${i + 1}`;
}

export function startPos(g: PgnGame): Position {
  return startingPosition(g.headers).unwrap();
}

export function nodeAt(g: PgnGame, path: Path): Node<PgnNodeData> {
  let n: Node<PgnNodeData> = g.moves;
  for (const i of path) n = n.children[i];
  return n;
}

/** Stellung nach dem Pfad; null, wenn ein Zug im PGN nicht legal ist. */
export function positionAt(g: PgnGame, path: Path): Position | null {
  const pos = startPos(g);
  let n: Node<PgnNodeData> = g.moves;
  for (const i of path) {
    n = n.children[i];
    const m = parseSan(pos, (n as ChildNode<PgnNodeData>).data.san);
    if (!m) return null;
    pos.play(m);
  }
  return pos;
}

/** Letzter Zug (von, nach) für die Hervorhebung auf dem Brett. */
export function lastMoveAt(g: PgnGame, path: Path): Move | undefined {
  if (!path.length) return undefined;
  const before = positionAt(g, path.slice(0, -1));
  const n = nodeAt(g, path) as ChildNode<PgnNodeData>;
  return before ? parseSan(before, n.data.san) : undefined;
}

/** Hängt einen Zug an; gibt es ihn schon, wird nur dorthin gesprungen. */
export function addMove(g: PgnGame, path: Path, pos: Position, move: Move): { path: Path; added: boolean } {
  const parent = nodeAt(g, path);
  const san = makeSan(pos, move);
  const strip = (s: string) => s.replace(/[+#!?]/g, '');
  const i = parent.children.findIndex((c) => strip(c.data.san) === strip(san));
  if (i >= 0) return { path: [...path, i], added: false };
  parent.children.push(new ChildNode<PgnNodeData>({ san }));
  return { path: [...path, parent.children.length - 1], added: true };
}

/** Hochstufen: die Variante rückt an der nächsten Verzweigung eine Stufe nach vorn. */
export function promote(g: PgnGame, path: Path): Path {
  for (let d = path.length - 1; d >= 0; d--) {
    if (path[d] > 0) {
      const parent = nodeAt(g, path.slice(0, d));
      const i = path[d];
      [parent.children[i - 1], parent.children[i]] = [parent.children[i], parent.children[i - 1]];
      const np = [...path];
      np[d] = i - 1;
      return np;
    }
  }
  return path;
}

/** Zur Hauptlinie: an jeder Verzweigung auf dem Weg wird dieser Zug der erste. */
export function makeMainline(g: PgnGame, path: Path): Path {
  let n: Node<PgnNodeData> = g.moves;
  for (const i of path) {
    if (i > 0) {
      const [c] = n.children.splice(i, 1);
      n.children.unshift(c);
    }
    n = n.children[0];
  }
  return path.map(() => 0);
}

/** Löscht den Zug samt allen Fortsetzungen; Rückgabe: Pfad der Stellung davor. */
export function deleteAt(g: PgnGame, path: Path): Path {
  if (!path.length) return path;
  const parent = nodeAt(g, path.slice(0, -1));
  parent.children.splice(path[path.length - 1], 1);
  return path.slice(0, -1);
}

/** Kommentar ohne [%eval …]/[%csl …]/[%cal …]-Teile (die bleiben beim Speichern erhalten). */
const CMD = /\[%(?:eval|csl|cal|clk|emt)[^\]]*\]/g;

export function visibleComment(c: string): string {
  return c.replace(CMD, '').replace(/\s+/g, ' ').trim();
}

export function evalOf(n: Node<PgnNodeData>): string | undefined {
  const c = (n as ChildNode<PgnNodeData>).data?.comments?.join(' ') ?? '';
  const m = c.match(/\[%eval\s+([^\]\s]+)/);
  return m?.[1];
}

/** Kommentar nach dem Zug setzen; Befehle wie [%eval] bleiben stehen. */
export function setComment(g: PgnGame, path: Path, text: string) {
  const clean = text.trim();
  if (!path.length) {
    g.comments = clean ? [clean] : [];
    return;
  }
  const n = nodeAt(g, path) as ChildNode<PgnNodeData>;
  const cmds = (n.data.comments ?? []).join(' ').match(CMD) ?? [];
  const parts = [...cmds, clean].filter(Boolean);
  n.data.comments = parts.length ? [parts.join(' ')] : undefined;
}

export function getComment(g: PgnGame, path: Path): string {
  if (!path.length) return visibleComment((g.comments ?? []).join(' '));
  const n = nodeAt(g, path) as ChildNode<PgnNodeData>;
  return visibleComment((n.data.comments ?? []).join(' '));
}

/**
 * Farbe aus dem Tag „Orientation“, sonst aus dem Dateinamen (Weiß/White/Schwarz/Black), sonst geraten:
 * wo der Baum verzweigt, zieht meist der Gegner. Gezählt werden die zusätzlichen Antworten je Verzweigung,
 * denn eigene Seitenvarianten (Haupt-/Nebenzug) sind meist 2 Züge, Gegnerverzweigungen oft 3–6
 * (Leon 19.12.: ein Weiß-Repertoire mit vielen eigenen Alternativen landete bei Schwarz).
 */
export function colorOf(games: PgnGame[], name = ''): 'white' | 'black' {
  const o = games.find((g) => g.headers.has('Orientation'))?.headers.get('Orientation')?.toLowerCase();
  if (o === 'white' || o === 'black') return o;
  const n = name.toLowerCase();
  const w = /wei(ß|ss)|white/.test(n);
  const b = /schwarz|black/.test(n);
  if (w !== b) return w ? 'white' : 'black';
  let whiteBranches = 0;
  let blackBranches = 0;
  for (const g of games) {
    const stack: [Node<PgnNodeData>, number][] = [[g.moves, 0]];
    while (stack.length) {
      const [n, ply] = stack.pop()!;
      const extra = n.children.length - 1;
      if (extra > 0) (ply % 2 === 0 ? (whiteBranches += extra) : (blackBranches += extra));
      for (const c of n.children) stack.push([c, ply + 1]);
    }
  }
  return blackBranches >= whiteBranches ? 'white' : 'black';
}

/** Nachbarvariante (↑/↓): gleicher Halbzug, nächste/vorige Variante an der letzten Verzweigung. */
export function siblingPath(g: PgnGame, path: Path, dir: 1 | -1): Path {
  for (let d = path.length - 1; d >= 0; d--) {
    const parent = nodeAt(g, path.slice(0, d));
    const j = path[d] + dir;
    if (parent.children.length > 1 && j >= 0 && j < parent.children.length) return [...path.slice(0, d), j];
  }
  return path;
}

export function mainlineEnd(g: PgnGame, path: Path): Path {
  const p = [...path];
  let n = nodeAt(g, p);
  while (n.children.length) {
    p.push(0);
    n = n.children[0];
  }
  return p;
}

export const samePath = (a: Path, b: Path) => a.length === b.length && a.every((x, i) => x === b[i]);
export const isPrefix = (a: Path, b: Path) => a.length <= b.length && a.every((x, i) => x === b[i]);
