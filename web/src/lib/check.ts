// Repertoire prüfen (wie repertoire_check.py des alten Programms):
//   Konflikte       – dieselbe Stellung, du bist am Zug, über verschiedene Zugfolgen verschiedene eigene Züge
//   Lücken          – dieselbe Stellung mehrfach, in einer Linie endet die Vorbereitung, anderswo geht es weiter
//   Seitenvarianten – mehrere eigene Züge an derselben Stelle (vielleicht gewollt)
//   Andere Farbe    – Stellungen, in denen du mit der anderen Farbe selbst einen Zug spielst, den dieses Repertoire
//                     dort nicht als Gegnerzug kennt
//   Zugumstellungen – Gegnerzüge aus deinen Partien, die über einen unbekannten Weg zurück ins Repertoire führen
// Konflikte, Lücken und Seitenvarianten gelten je Datei (verschiedene Dateien sind getrennte Repertoires).
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { ChildNode, type Node, type PgnNodeData } from 'chessops/pgn';
import { epd } from './trainer';
import type { Color, GameEntry } from './games';
import { loadAll, type LoadedRep } from './repertoires';
import { readFile, writeFile } from './files.svelte';
import * as T from './pgntree';
import { get, set } from './db';

export interface Occ {
  file: string;
  chapter: string;
  sans: string[];
  /** Folgezüge: UCI → SAN */
  next: Map<string, string>;
  fen: string;
  turn: Color;
}
export type Positions = Map<string, Occ[]>;

export function moveText(sans: string[]): string {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s)).join(' ');
}

/** Alle Stellungen aller Dateien einer Farbe. */
export function collect(reps: LoadedRep[]): Positions {
  const out: Positions = new Map();
  for (const r of reps) {
    r.games.forEach((g, gi) => {
      if (g.headers.get('FEN')) return;
      const chapter = T.chapterName(g, gi);
      const stack: [Node<PgnNodeData>, Position, string[]][] = [[g.moves, Chess.default(), []]];
      while (stack.length) {
        const [n, pos, sans] = stack.pop()!;
        const next = new Map<string, string>();
        const kids: [Node<PgnNodeData>, Position, string[]][] = [];
        for (const c of n.children as ChildNode<PgnNodeData>[]) {
          const m = parseSan(pos, c.data.san);
          if (!m) continue;
          const san = makeSan(pos, m);
          next.set(makeUci(m), san);
          const nb = pos.clone();
          nb.play(m);
          kids.push([c, nb, [...sans, san]]);
        }
        const k = epd(pos);
        if (!out.has(k)) out.set(k, []);
        out.get(k)!.push({ file: r.name, chapter, sans, next, fen: makeFen(pos.toSetup()), turn: pos.turn });
        stack.push(...kids.reverse());
      }
    });
  }
  return out;
}

export interface Analysis {
  conflicts: Occ[][];
  sides: Occ[][];
  gaps: Occ[][];
}

export function analyse(st: Positions, color: Color): Analysis {
  const res: Analysis = { conflicts: [], sides: [], gaps: [] };
  for (const occ of st.values()) {
    const byFile = new Map<string, Occ[]>();
    for (const o of occ) {
      if (!byFile.has(o.file)) byFile.set(o.file, []);
      byFile.get(o.file)!.push(o);
    }
    for (const group of byFile.values()) {
      const all = new Set(group.flatMap((o) => [...o.next.keys()]));
      if (group[0].turn === color && all.size > 1) {
        (group.length === 1 ? res.sides : res.conflicts).push(group);
        continue;
      }
      if (group.length < 2) continue;
      const with_ = group.filter((o) => o.next.size);
      const without = group.filter((o) => !o.next.size);
      if (with_.length && without.length) res.gaps.push(group);
    }
  }
  const byLen = (a: Occ[], b: Occ[]) => Math.min(...a.map((o) => o.sans.length)) - Math.min(...b.map((o) => o.sans.length));
  res.conflicts.sort(byLen);
  res.sides.sort(byLen);
  res.gaps.sort(byLen);
  return res;
}

export interface OtherFind {
  key: string; // Ignorier-Schlüssel
  epd: string;
  fen: string;
  missing: Map<string, string>; // UCI → SAN
  known: Map<string, string>;
  pathThis: string[];
  pathOther: string[];
  file: string;
}

/** Deine Züge aus dem Repertoire der anderen Farbe, die hier als Gegnerzug fehlen. */
export function otherColor(stThis: Positions, colorThis: Color, stOther: Positions): OtherFind[] {
  const out: OtherFind[] = [];
  for (const [k, occOther] of stOther) {
    if (occOther[0].turn === colorThis) continue;
    const own = new Map<string, string>();
    for (const o of occOther) for (const [u, s] of o.next) own.set(u, s);
    const occThis = stThis.get(k);
    if (!own.size || !occThis) continue;
    const known = new Map<string, string>();
    for (const o of occThis) for (const [u, s] of o.next) known.set(u, s);
    if (!known.size) continue; // Linie endet hier ohnehin
    const missing = new Map([...own].filter(([u]) => !known.has(u)));
    if (!missing.size) continue;
    const shortest = (l: Occ[]) => l.reduce((a, b) => (b.sans.length < a.sans.length ? b : a));
    out.push({
      key: `${colorThis === 'white' ? 'W' : 'S'}|${k}|${[...missing.values()].sort().join(',')}`,
      epd: k,
      fen: occThis[0].fen,
      missing,
      known,
      pathThis: shortest(occThis).sans,
      pathOther: shortest(occOther).sans,
      file: occThis[0].file,
    });
  }
  return out.sort((a, b) => a.pathThis.length - b.pathThis.length);
}

export interface TransFind {
  key: string;
  fen: string; // Stellung vor dem Gegnerzug
  uci: string;
  san: string;
  attachable: boolean;
  pathGame: string[];
  pathRep: string[];
  games: { g: GameEntry; ply: number }[];
}

/** Zugumstellungen aus deinen Partien (nur Gegnerzüge, nur solange du dem Repertoire gefolgt bist). */
export function gameTranspositions(st: Positions, color: Color, games: GameEntry[]): TransFind[] {
  const found = new Map<string, TransFind>();
  for (const g of games) {
    if (g.farbe !== color) continue;
    const pos = Chess.default();
    const sans: string[] = [];
    const all = g.moves.split(' ').filter(Boolean);
    for (let ply = 0; ply < all.length; ply++) {
      const m = parseSan(pos, all[ply]);
      if (!m) break;
      const u = makeUci(m);
      const san = makeSan(pos, m);
      const p = epd(pos);
      const occ = st.get(p) ?? [];
      const prepared = new Set(occ.flatMap((o) => [...o.next.keys()]));
      const mine = pos.turn === color;
      if (mine && prepared.size && !prepared.has(u)) break; // selbst abgewichen
      const nb = pos.clone();
      nb.play(m);
      const q = epd(nb);
      if (mine && occ.length && !st.has(q)) break; // Repertoire selbst verlassen (auch am Linien-Ende)
      if (!mine && !prepared.has(u) && st.has(q)) {
        const k = `${p}|${u}`;
        let f = found.get(k);
        if (!f) {
          const repOcc = st.get(q)!;
          found.set(
            k,
            (f = {
              key: `${color === 'white' ? 'ZW' : 'ZS'}|${p}|${san}`,
              fen: makeFen(pos.toSetup()),
              uci: u,
              san,
              attachable: occ.length > 0,
              pathGame: [...sans],
              pathRep: repOcc.reduce((a, b) => (b.sans.length < a.sans.length ? b : a)).sans,
              games: [],
            }),
          );
        }
        f.games.push({ g, ply: ply + 1 });
      }
      sans.push(san);
      pos.play(m);
    }
  }
  return [...found.values()].sort((a, b) => b.games.length - a.games.length || a.pathGame.length - b.pathGame.length);
}

// ------------------------------------------------------------------ Ignorieren

export async function loadIgnored(): Promise<Record<string, string>> {
  return (await get<Record<string, string>>('check-ignored')) ?? {};
}
export async function saveIgnored(x: Record<string, string>) {
  await set('check-ignored', x);
}

// ------------------------------------------------------------------ Ändern

interface FileTree {
  rep: LoadedRep;
  games: T.PgnGame[];
  lastModified: number;
  changed: boolean;
}

async function loadTrees(color: Color): Promise<FileTree[]> {
  const out: FileTree[] = [];
  for (const rep of (await loadAll()).filter((r) => r.color === color)) {
    const { text, lastModified } = await readFile(rep.file);
    out.push({ rep, games: T.parseFile(text), lastModified, changed: false });
  }
  return out;
}

async function saveTrees(trees: FileTree[]) {
  for (const t of trees) if (t.changed) await writeFile(t.rep.file, T.writeFile(t.games), t.lastModified);
}

type NodeRef = { node: Node<PgnNodeData>; tree: FileTree; pos: Position; anc: Set<Node<PgnNodeData>> };

function nodeIndex(trees: FileTree[]): Map<string, NodeRef[]> {
  const idx = new Map<string, NodeRef[]>();
  for (const tree of trees) {
    for (const g of tree.games) {
      if (g.headers.get('FEN')) continue;
      const stack: [Node<PgnNodeData>, Position, Set<Node<PgnNodeData>>][] = [[g.moves, Chess.default(), new Set()]];
      while (stack.length) {
        const [n, pos, anc] = stack.pop()!;
        const k = epd(pos);
        if (!idx.has(k)) idx.set(k, []);
        idx.get(k)!.push({ node: n, tree, pos, anc });
        const a2 = new Set(anc).add(n);
        for (const c of n.children as ChildNode<PgnNodeData>[]) {
          const m = parseSan(pos, c.data.san);
          if (!m) continue;
          const nb = pos.clone();
          nb.play(m);
          stack.push([c, nb, a2]);
        }
      }
    }
  }
  return idx;
}

function subtreeSize(n: Node<PgnNodeData>): number {
  let s = 0;
  const st = [...n.children];
  while (st.length) {
    const c = st.pop()!;
    s++;
    st.push(...c.children);
  }
  return s;
}

function cloneChild(c: ChildNode<PgnNodeData>): ChildNode<PgnNodeData> {
  const n = new ChildNode<PgnNodeData>({ ...c.data, comments: c.data.comments ? [...c.data.comments] : undefined, nags: c.data.nags ? [...c.data.nags] : undefined });
  n.children = (c.children as ChildNode<PgnNodeData>[]).map(cloneChild);
  return n;
}

/** Lücken füllen: Linienenden, deren Stellung in derselben Datei weitergeht, bekommen die Fortsetzung. */
export async function fillGaps(color: Color, trees?: FileTree[]): Promise<number> {
  const own = !trees;
  trees ??= await loadTrees(color);
  let total = 0;
  for (let round = 0; round < 20; round++) {
    const idx = nodeIndex(trees);
    let n = 0;
    for (const refs of idx.values()) {
      const byFile = new Map<FileTree, NodeRef[]>();
      for (const r of refs) {
        if (!byFile.has(r.tree)) byFile.set(r.tree, []);
        byFile.get(r.tree)!.push(r);
      }
      for (const group of byFile.values()) {
        const withMoves = group.filter((r) => r.node.children.length);
        if (!withMoves.length) continue;
        // Konflikt (verschiedene eigene Züge)? Dann nicht raten.
        if (withMoves[0].pos.turn === color && withMoves.length > 1) {
          const moves = new Set(withMoves.flatMap((r) => r.node.children.map((c) => c.data.san.replace(/[+#!?]/g, ''))));
          if (moves.size > 1) continue;
        }
        const src = withMoves.reduce((a, b) => (subtreeSize(b.node) > subtreeSize(a.node) ? b : a));
        for (const r of group) {
          if (r.node.children.length || src.anc.has(r.node) || r.anc.has(src.node)) continue;
          r.node.children = (src.node.children as ChildNode<PgnNodeData>[]).map(cloneChild);
          r.tree.changed = true;
          n++;
        }
      }
    }
    total += n;
    if (!n) break;
  }
  if (own) await saveTrees(trees);
  return total;
}

/** Zugumstellungen übernehmen: Gegnerzug an der passenden Stelle anhängen, dann Lücken füllen. */
export async function adoptTranspositions(color: Color, finds: TransFind[]): Promise<number> {
  const trees = await loadTrees(color);
  const idx = nodeIndex(trees);
  let added = 0;
  for (const f of finds) {
    if (!f.attachable) continue;
    const pos = Chess.fromSetup(parseFen(f.fen).unwrap()).unwrap();
    const refs = idx.get(epd(pos));
    if (!refs?.length) continue;
    const r = refs.reduce((a, b) => (subtreeSize(b.node) > subtreeSize(a.node) ? b : a));
    const m = parseUci(f.uci)!;
    const san = makeSan(r.pos, m);
    if (r.node.children.some((c) => c.data.san.replace(/[+#!?]/g, '') === san.replace(/[+#!?]/g, ''))) continue;
    r.node.children.push(new ChildNode<PgnNodeData>({ san }));
    r.tree.changed = true;
    added++;
  }
  if (added) await fillGaps(color, trees);
  await saveTrees(trees);
  return added;
}
