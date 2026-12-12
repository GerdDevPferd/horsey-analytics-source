// Merger (wie mg_* im alten Programm): eine fremde PGN mit einer Repertoire-Datei verschmelzen. Wo die PGN bei deinen
// Zügen abweicht (Konflikt), entscheidest du; wo dein Repertoire endet und die PGN weitergeht oder die PGN neue
// Gegnerzüge kennt, wird ihre Fortsetzung übernommen (abwählbar).
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { ChildNode, type Node, type PgnNodeData } from 'chessops/pgn';
import { epd } from './trainer';
import type { Color } from './games';
import { readFile, writeFile, type RepFile } from './files.svelte';
import * as T from './pgntree';
import { get, set } from './db';

export type Kind = 'konflikt' | 'weiter' | 'gegner';
export interface NewMove {
  u: string;
  s: string;
  preview: string;
  count: number;
  comment: string;
}
export interface Entry {
  key: string;
  kind: Kind;
  fen: string;
  /** Zugfolge bis zur Stellung (_mg_weg, englische SAN) */
  weg: string;
  neu: NewMove[];
  alt: { u: string; s: string }[];
  /** nächster übergeordneter Eintrag samt Zug: wird der nicht genommen, entfällt dieser Eintrag */
  eltern: [string, string] | null;
}
export type Decision = boolean | { neu: string[]; alt: string[] };

export interface MergeInput {
  name: string;
  pgn: string;
  target: string; // Pfad der Zieldatei
}
export async function loadInput(): Promise<MergeInput | null> {
  return (await get<MergeInput>('merge-input')) ?? null;
}
export async function saveInput(x: MergeInput) {
  await set('merge-input', x);
}

/** Stellungen der Zieldatei → Folgezüge (UCI). */
export function altMap(games: T.PgnGame[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const g of games) {
    const stack: [Node<PgnNodeData>, Position][] = [[g.moves, T.startPos(g)]];
    while (stack.length) {
      const [n, pos] = stack.pop()!;
      const k = epd(pos);
      if (!out.has(k)) out.set(k, new Set());
      for (const c of n.children as ChildNode<PgnNodeData>[]) {
        const m = parseSan(pos, c.data.san);
        if (!m) continue;
        out.get(k)!.add(makeUci(m));
        const nb = pos.clone();
        nb.play(m);
        stack.push([c, nb]);
      }
    }
  }
  return out;
}

type Visit = (
  node: Node<PgnNodeData>,
  pos: Position,
  weg: string[],
  child: ChildNode<PgnNodeData>,
  u: string,
  key: string | null,
  known: Set<string> | undefined,
  eltern: [string, string] | null,
  start: Position,
) => boolean;

function walk(games: T.PgnGame[], color: Color, alt: Map<string, Set<string>>, visit: Visit) {
  for (const g of games) {
    let start: Position;
    try {
      start = T.startPos(g);
    } catch {
      continue;
    }
    const stack: [Node<PgnNodeData>, Position, string[], [string, string] | null][] = [[g.moves, start, [], null]];
    while (stack.length) {
      const [node, pos, weg, eltern] = stack.pop()!;
      const kids = node.children as ChildNode<PgnNodeData>[];
      if (!kids.length) continue;
      const k = epd(pos);
      const known = alt.get(k);
      const next: [ChildNode<PgnNodeData>, Position, string, [string, string] | null][] = [];
      for (const c of kids) {
        const m = parseSan(pos, c.data.san);
        if (!m) continue;
        const u = makeUci(m);
        const nb = pos.clone();
        nb.play(m);
        let key: string | null = null;
        if (pos.turn === color) {
          const own = known ?? new Set();
          if (own.size && !own.has(u)) key = 'k|' + k;
          else if (known && !own.size) key = `w|${k}|${u}`;
        } else if (known && !known.has(u) && !alt.has(epd(nb))) key = `g|${k}|${u}`;
        if (visit(node, pos, weg, c, u, key, known, eltern, start)) next.push([c, nb, makeSan(pos, m), key ? [key, u] : eltern]);
      }
      for (const [c, nb, san, el] of next.reverse()) stack.push([c, nb, [...weg, san], el]);
    }
  }
}

/** _mg_weg: „1. e4 e5 2. Nf3“, Schwarz am Anfang mit „1… e5“. */
function wegText(start: Position, sans: string[]): string {
  const p = start.clone();
  const t: string[] = [];
  for (const s of sans) {
    const m = parseSan(p, s);
    if (!m) break;
    t.push((p.turn === 'white' ? `${p.fullmoves}. ` : !t.length ? `${p.fullmoves}… ` : '') + s);
    p.play(m);
  }
  return t.join(' ');
}

function preview(c: ChildNode<PgnNodeData>, pos: Position): [string, number] {
  const sans: string[] = [];
  let x: ChildNode<PgnNodeData> | undefined = c;
  const p = pos.clone();
  let ply = 0;
  while (x && sans.length < 16) {
    const m = parseSan(p, x.data.san);
    if (!m) break;
    const fm = p.fullmoves;
    sans.push((p.turn === 'white' ? `${fm}. ` : ply === 0 ? `${fm}… ` : '') + makeSan(p, m));
    p.play(m);
    ply++;
    x = x.children[0] as ChildNode<PgnNodeData> | undefined;
  }
  let count = 0;
  const st: Node<PgnNodeData>[] = [c];
  while (st.length) {
    const y = st.pop()!;
    count++;
    st.push(...y.children);
  }
  return [sans.join(' ') + (x ? ' …' : ''), count];
}

export function analyse(games: T.PgnGame[], color: Color, alt: Map<string, Set<string>>): { entries: Entry[]; moves: number } {
  const entries = new Map<string, Entry>();
  let moves = 0;
  walk(games, color, alt, (_node, pos, weg, c, u, key, known, eltern, start) => {
    moves++;
    if (!key) return true;
    let e = entries.get(key);
    if (!e) {
      e = { key, kind: key[0] === 'k' ? 'konflikt' : key[0] === 'w' ? 'weiter' : 'gegner', fen: makeFen(pos.toSetup()), weg: wegText(start, weg), neu: [], alt: [], eltern };
      if (key[0] !== 'w')
        for (const a of [...(known ?? [])].sort()) {
          const m = parseUci(a);
          if (m && pos.isLegal(m)) e.alt.push({ u: a, s: makeSan(pos, m) });
        }
      entries.set(key, e);
    }
    if (!e.neu.some((x) => x.u === u)) {
      const [pv, count] = preview(c, pos);
      const m = parseSan(pos, c.data.san)!;
      e.neu.push({ u, s: makeSan(pos, m), preview: pv, count, comment: T.visibleComment((c.data.comments ?? []).join(' ')) });
    }
    return true;
  });
  return { entries: [...entries.values()], moves };
}

/** Entscheidungen umsetzen; schreibt die Zieldatei (vorher gesichert). */
export async function apply(file: RepFile, color: Color, newGames: T.PgnGame[], dec: Record<string, Decision>, chapterName: string): Promise<{ added: number; removed: number }> {
  const { text, lastModified } = await readFile(file);
  const target = T.parseFile(text);
  const alt = altMap(target);
  // 1. abgewählte eigene Züge bei Konflikten
  const remove = new Map<string, Set<string>>();
  for (const [k, d] of Object.entries(dec)) {
    if (!k.startsWith('k|') || typeof d !== 'object') continue;
    const e = k.slice(2);
    const gone = new Set([...(alt.get(e) ?? [])].filter((u) => !d.alt.includes(u)));
    if (gone.size) remove.set(e, gone);
  }
  let removed = 0;
  if (remove.size) {
    for (const g of target) {
      const st: [Node<PgnNodeData>, Position][] = [[g.moves, T.startPos(g)]];
      while (st.length) {
        const [n, pos] = st.pop()!;
        const gone = remove.get(epd(pos));
        const keep: ChildNode<PgnNodeData>[] = [];
        for (const c of n.children as ChildNode<PgnNodeData>[]) {
          const m = parseSan(pos, c.data.san);
          if (m && gone?.has(makeUci(m))) {
            removed++;
            continue;
          }
          keep.push(c);
          if (m) {
            const nb = pos.clone();
            nb.play(m);
            st.push([c, nb]);
          }
        }
        n.children = keep;
      }
    }
  }
  // 2. Index der Zieldatei: Stellung → Knoten (erstes Vorkommen)
  const index = new Map<string, Node<PgnNodeData>>();
  const reindex = () => {
    index.clear();
    for (const g of target) {
      const st: [Node<PgnNodeData>, Position][] = [[g.moves, T.startPos(g)]];
      while (st.length) {
        const [n, pos] = st.pop()!;
        const k = epd(pos);
        if (!index.has(k)) index.set(k, n);
        for (const c of n.children as ChildNode<PgnNodeData>[]) {
          const m = parseSan(pos, c.data.san);
          if (!m) continue;
          const nb = pos.clone();
          nb.play(m);
          st.push([c, nb]);
        }
      }
    }
  };
  reindex();
  // 3. die neue PGN durchgehen und angenommene Züge einfügen (an der tiefsten schon bekannten Stellung)
  let added = 0;
  const at = new Map<Node<PgnNodeData>, Node<PgnNodeData>>(); // Knoten der neuen PGN → Knoten der Zieldatei
  const strip = (s: string) => s.replace(/[+#!?]/g, '');
  walk(newGames, color, alt, (node, pos, _weg, c, u, key) => {
    const gone = remove.get(epd(pos));
    if (gone?.has(u)) return false;
    let ok: boolean;
    if (!key) ok = true;
    else if (key[0] === 'k') ok = typeof dec[key] === 'object' && (dec[key] as { neu: string[] }).neu.includes(u);
    else ok = dec[key] !== false;
    if (!ok) return false;
    let tn = at.get(node) ?? index.get(epd(pos));
    if (!tn) {
      // nicht einmal die Ausgangsstellung bekannt: neues Kapitel
      const fen = makeFen(pos.toSetup());
      const g = T.parseFile(`[Event "${chapterName.replace(/"/g, "'")}"]\n[Orientation "${color}"]\n${pos.fullmoves === 1 && fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') ? '' : `[FEN "${fen}"]\n[SetUp "1"]\n`}\n*`)[0];
      target.push(g);
      tn = g.moves;
      index.set(epd(pos), tn);
    }
    const nb = pos.clone();
    const m = parseSan(pos, c.data.san)!;
    nb.play(m);
    const san = makeSan(pos, m);
    let child = (tn.children as ChildNode<PgnNodeData>[]).find((x) => strip(x.data.san) === strip(san));
    if (!child) {
      const there = index.get(epd(nb));
      if (there) {
        at.set(c, there); // Zugumstellung: dort weiter, ohne den Zug doppelt einzutragen
        return true;
      }
      child = new ChildNode<PgnNodeData>({ san, comments: c.data.comments ? [...c.data.comments] : undefined, nags: c.data.nags ? [...c.data.nags] : undefined });
      tn.children.push(child);
      index.set(epd(nb), child);
      added++;
    }
    at.set(c, child);
    return true;
  });
  if (added || removed) await writeFile(file, T.writeFile(target), lastModified);
  return { added, removed };
}
