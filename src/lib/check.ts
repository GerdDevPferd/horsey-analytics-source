// Repertoire prüfen (wie repertoire_check.py des alten Programms):
//   Konflikte       – dieselbe Stellung, du bist am Zug, über verschiedene Zugfolgen verschiedene eigene Züge
//   Lücken          – dieselbe Stellung mehrfach, in einer Linie endet die Vorbereitung, anderswo geht es weiter
//   Seitenvarianten – mehrere eigene Züge an derselben Stelle (vielleicht gewollt)
//   Andere Farbe    – Stellungen, in denen du mit der anderen Farbe selbst einen Zug spielst, den dieses Repertoire
//                     dort nicht als Gegnerzug kennt
//   Zugumstellungen – Gegnerzüge aus deinen Partien, die über einen unbekannten Weg zurück ins Repertoire führen
// Konflikte, Lücken und Seitenvarianten gelten je Datei (verschiedene Dateien sind getrennte Repertoires).
import { holen } from './netz';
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
  /** Zugfolge als Text (zugfolge_text) */
  pfad: string;
  /** Folgezüge: UCI → SAN */
  next: Map<string, string>;
  fen: string;
  turn: Color;
}
export type Positions = Map<string, Occ[]>;

/** zugfolge_text: „1.e4 e5 2.Nf3“, ab einer anderen Startstellung mit deren Zugnummer. */
export function moveText(sans: string[], start?: Position): string {
  let nr = start?.fullmoves ?? 1;
  let weiss = (start?.turn ?? 'white') === 'white';
  const t: string[] = [];
  sans.forEach((s, i) => {
    if (weiss) t.push(`${nr}.${s}`);
    else {
      t.push(i === 0 ? `${nr}...${s}` : s);
      nr++;
    }
    weiss = !weiss;
  });
  return t.length ? t.join(' ') : START_TEXT();
}
let START_TEXT = () => '(Ausgangsstellung)';
export function setStartText(f: () => string) {
  START_TEXT = f;
}

/** sammle_stellungen: alle Stellungen aller Dateien einer Farbe (Reihenfolge wie im alten Programm: Tiefensuche). */
export function collect(reps: LoadedRep[]): Positions {
  const out: Positions = new Map();
  for (const r of reps) {
    r.games.forEach((g, gi) => {
      const chapter = T.chapterName(g, gi);
      let start: Position;
      try {
        start = T.startPos(g);
      } catch {
        return;
      }
      const stack: [Node<PgnNodeData>, Position, string[]][] = [[g.moves, start, []]];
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
        out.get(k)!.push({ file: r.name, chapter, sans, pfad: moveText(sans, start), next, fen: makeFen(pos.toSetup()), turn: pos.turn });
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
  /** Verteilte Gegnerzüge (nur mit „mit verteilten Gegnerzügen“) */
  spread: Occ[][];
}

/** analysiere: jede Datei für sich (verschiedene Dateien derselben Farbe sind getrennte Repertoires). */
export function analyse(st: Positions, color: Color, alle = false): Analysis {
  const res: Analysis = { conflicts: [], sides: [], gaps: [], spread: [] };
  const gruppen: Occ[][] = [];
  for (const occ of st.values()) {
    const byFile = new Map<string, Occ[]>();
    for (const o of occ) {
      if (!byFile.has(o.file)) byFile.set(o.file, []);
      byFile.get(o.file)!.push(o);
    }
    gruppen.push(...byFile.values());
  }
  for (const group of gruppen) {
    const am = group[0].turn;
    const all = new Set(group.flatMap((o) => [...o.next.values()]));
    if (am === color && all.size > 1) {
      (group.length === 1 ? res.sides : res.conflicts).push(group);
      continue;
    }
    if (group.length < 2) continue;
    const mit = group.filter((o) => o.next.size);
    const ohne = group.filter((o) => !o.next.size);
    if (mit.length && ohne.length) {
      res.gaps.push(group);
      continue;
    }
    if (alle && am !== color && new Set(mit.map((o) => [...o.next.values()].sort().join(','))).size > 1) res.spread.push(group);
  }
  return res;
}

export interface OtherFind {
  epd: string;
  fen: string;
  missing: Map<string, string>; // UCI → SAN
  known: Map<string, string>;
  pathThis: string;
  sansThis: string[];
  pathOther: string;
  file: string;
}

/** andersfarbige_zuege: deine Züge aus dem Repertoire der anderen Farbe, die hier als Gegnerzug fehlen. */
export function otherColor(stThis: Positions, colorThis: Color, stOther: Positions): OtherFind[] {
  const out: OtherFind[] = [];
  const shortest = (l: Occ[]) => l.reduce((a, b) => (b.pfad.length < a.pfad.length ? b : a));
  for (const [k, occOther] of stOther) {
    if (occOther[0].turn === colorThis) continue;
    const own = new Map<string, string>();
    for (const o of occOther) for (const [u, s] of o.next) own.set(u, s);
    const occThis = stThis.get(k);
    if (!own.size || !occThis) continue;
    const known = new Map<string, string>();
    for (const o of occThis) for (const [u, s] of o.next) known.set(u, s);
    if (!known.size) continue; // Linie endet hier ohnehin
    const knownSan = new Set(known.values());
    const missing = new Map([...own].filter(([, s]) => !knownSan.has(s)));
    if (!missing.size) continue;
    const kurz = shortest(occThis);
    out.push({ epd: k, fen: occThis[0].fen, missing, known, pathThis: kurz.pfad, sansThis: kurz.sans, pathOther: shortest(occOther).pfad, file: occThis[0].file });
  }
  return out.sort((a, b) => a.pathThis.length - b.pathThis.length || (a.pathThis < b.pathThis ? -1 : a.pathThis > b.pathThis ? 1 : 0));
}

export interface TransFind {
  epd: string; // Stellung vor dem Gegnerzug
  fen: string;
  uci: string;
  san: string;
  attachable: boolean;
  pathGame: string;
  sansGame: string[];
  pathRep: string;
  games: { g: GameEntry; ply: number }[];
}

/** partie_zugumstellungen: nur Gegnerzüge, nur solange du dem Repertoire gefolgt bist. */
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
      const prepared = new Set(occ.flatMap((o) => [...o.next.values()]));
      const mine = pos.turn === color;
      if (mine && prepared.size && !prepared.has(san)) break; // selbst abgewichen
      const nb = pos.clone();
      nb.play(m);
      const q = epd(nb);
      if (mine && occ.length && !st.has(q)) break; // Repertoire selbst verlassen (auch am Linien-Ende)
      if (!mine && !prepared.has(san) && st.has(q)) {
        const k = `${p}|${u}`;
        let f = found.get(k);
        if (!f) {
          const repOcc = st.get(q)!;
          found.set(
            k,
            (f = {
              epd: p,
              fen: makeFen(pos.toSetup()),
              uci: u,
              san,
              attachable: occ.length > 0,
              pathGame: moveText(sans),
              sansGame: [...sans],
              pathRep: repOcc.reduce((a, b) => (b.pfad.length < a.pfad.length ? b : a)).pfad,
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
  return [...found.values()].sort((a, b) => b.games.length - a.games.length || (a.pathGame < b.pathGame ? -1 : a.pathGame > b.pathGame ? 1 : 0));
}

// ------------------------------------------------------------------ Ignorieren
// Wie repertoire_check_ignore.txt: ein Eintrag je Zug – „W|S|ZW|ZS | Stellung (EPD) | Zug (SAN)“ → Zugfolge (nur zur Info).

export async function loadIgnored(): Promise<Record<string, string>> {
  const roh = (await get<Record<string, string>>('check-ignored')) ?? {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(roh)) {
    const [fa, e, sans] = k.split('|');
    if (!fa || !e || !sans) continue;
    for (const san of sans.split(',')) if (san) out[`${fa}|${e}|${san}`] = v; // ältere Web-Fassung: mehrere Züge in einem Schlüssel
  }
  return out;
}
export async function saveIgnored(x: Record<string, string>) {
  await set('check-ignored', x);
}

// ------------------------------------------------------------------ Ändern

interface FileTree {
  rep: LoadedRep;
  games: T.PgnGame[];
  stand: number;
  changed: boolean;
}

/** Dateien einer Farbe; nur = gewählte Pfade (leer/undefiniert = alle). */
async function loadTrees(color: Color | null, nur?: string[] | null, datei?: string): Promise<FileTree[]> {
  const out: FileTree[] = [];
  for (const rep of await loadAll()) {
    if (color && rep.color !== color) continue;
    if (nur?.length && !nur.includes(rep.file.path)) continue;
    if (datei && rep.name !== datei) continue;
    const { text, stand } = await readFile(rep.file);
    out.push({ rep, games: T.parseFile(text), stand, changed: false });
  }
  return out;
}

async function saveTrees(trees: FileTree[]) {
  for (const t of trees) if (t.changed) await writeFile(t.rep.file, T.writeFile(t.games), t.stand);
}

type NodeRef = { node: Node<PgnNodeData>; tree: FileTree; pos: Position; anc: Set<Node<PgnNodeData>>; sans: string[]; start: Position };

function nodeIndex(trees: FileTree[]): Map<string, NodeRef[]> {
  const idx = new Map<string, NodeRef[]>();
  for (const tree of trees) {
    for (const g of tree.games) {
      let start: Position;
      try {
        start = T.startPos(g);
      } catch {
        continue;
      }
      const stack: [Node<PgnNodeData>, Position, Set<Node<PgnNodeData>>, string[]][] = [[g.moves, start, new Set(), []]];
      while (stack.length) {
        const [n, pos, anc, sans] = stack.pop()!;
        const k = epd(pos);
        if (!idx.has(k)) idx.set(k, []);
        idx.get(k)!.push({ node: n, tree, pos, anc, sans, start });
        const a2 = new Set(anc).add(n);
        for (const c of n.children as ChildNode<PgnNodeData>[]) {
          const m = parseSan(pos, c.data.san);
          if (!m) continue;
          const nb = pos.clone();
          nb.play(m);
          stack.push([c, nb, a2, [...sans, makeSan(pos, m)]]);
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
  const n = new ChildNode<PgnNodeData>({
    ...c.data,
    comments: c.data.comments ? [...c.data.comments] : undefined,
    startingComments: c.data.startingComments ? [...c.data.startingComments] : undefined,
    nags: c.data.nags ? [...c.data.nags] : undefined,
  });
  n.children = (c.children as ChildNode<PgnNodeData>[]).map(cloneChild);
  return n;
}

const ohneZeichen = (s: string) => s.replace(/[+#!?]/g, '');

export interface Gefuellt {
  datei: string;
  pfad: string;
  n: number;
  qdatei: string;
  qpfad: string;
}

/** fuelle_luecken: Linienenden, deren Stellung in derselben Datei weitergeht, bekommen die Fortsetzung (mehrere Runden). */
function luecken(trees: FileTree[], color: Color): Gefuellt[] {
  const out: Gefuellt[] = [];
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
        const mit = group.filter((r) => r.node.children.length);
        if (!mit.length) continue;
        // Konflikt (verschiedene eigene Züge)? Dann nicht raten.
        if (mit[0].pos.turn === color && mit.length > 1 && new Set(mit.flatMap((r) => r.node.children.map((c) => ohneZeichen(c.data.san)))).size > 1) continue;
        const src = mit.reduce((a, b) => (subtreeSize(b.node) > subtreeSize(a.node) ? b : a));
        for (const r of group) {
          if (r.node.children.length || src.anc.has(r.node) || r.anc.has(src.node)) continue;
          r.node.children = (src.node.children as ChildNode<PgnNodeData>[]).map(cloneChild);
          r.tree.changed = true;
          out.push({ datei: r.tree.rep.name, pfad: moveText(r.sans, r.start), n: subtreeSize(r.node), qdatei: src.tree.rep.name, qpfad: moveText(src.sans, src.start) });
          n++;
        }
      }
    }
    if (!n) break;
  }
  return out;
}

export async function fillGaps(nur: string[] | null): Promise<Gefuellt[]> {
  const out: Gefuellt[] = [];
  for (const color of ['white', 'black'] as Color[]) {
    const trees = await loadTrees(color, nur);
    const g = luecken(trees, color);
    await saveTrees(trees);
    out.push(...g);
  }
  return out;
}

export interface Uebernommen {
  datei: string;
  pfad: string;
  san: string;
}

/** uebernehme_zugumstellungen + fuelle_luecken: Gegnerzüge anhängen, Fortsetzung kommt über das Lücken-Füllen. */
export async function adoptTranspositions(nur: string[] | null, finds: Record<Color, TransFind[]>): Promise<Uebernommen[]> {
  const out: Uebernommen[] = [];
  for (const color of ['white', 'black'] as Color[]) {
    const fs = finds[color].filter((f) => f.attachable);
    if (!fs.length) continue;
    const trees = await loadTrees(color, nur);
    const idx = nodeIndex(trees);
    const neu: Uebernommen[] = [];
    for (const f of fs) {
      const refs = idx.get(f.epd);
      if (!refs?.length) continue;
      const r = refs.reduce((a, b) => (subtreeSize(b.node) > subtreeSize(a.node) ? b : a));
      const m = parseUci(f.uci);
      if (!m) continue;
      const san = makeSan(r.pos, m);
      if (r.node.children.some((c) => ohneZeichen(c.data.san) === ohneZeichen(san))) continue;
      r.node.children.push(new ChildNode<PgnNodeData>({ san }));
      r.tree.changed = true;
      neu.push({ datei: r.tree.rep.name, pfad: f.pathGame, san: f.san });
    }
    if (!neu.length) continue;
    luecken(trees, color);
    await saveTrees(trees);
    out.push(...neu);
  }
  return out;
}

/** rc_zug_uebernehmen: einen Gegnerzug ins Repertoire (alle Dateien der Farbe); pruefen sagt nur, wie viele Folgezüge sich anbieten. */
export async function zugUebernehmen(
  fen: string,
  uci: string,
  color: Color,
  pruefen: boolean,
  fortsetzung = false,
): Promise<{ fehler?: string; schon?: boolean; fortsetzung?: number; datei?: string }> {
  const setup = parseFen(fen);
  if (setup.isErr) return { fehler: 'fen' };
  const pos = Chess.fromSetup(setup.value).unwrap();
  const m = parseUci(uci);
  if (!m || !pos.isLegal(m)) return { fehler: 'zug' };
  const vor = epd(pos);
  const nb = pos.clone();
  nb.play(m);
  const nach = epd(nb);
  const trees = await loadTrees(color);
  const idx = nodeIndex(trees);
  const ziele = idx.get(vor) ?? [];
  if (!ziele.length) return { fehler: 'weg' };
  const ziel = ziele.reduce((a, b) => (subtreeSize(b.node) > subtreeSize(a.node) ? b : a));
  const san = makeSan(ziel.pos, m);
  if (ziel.node.children.some((c) => ohneZeichen(c.data.san) === ohneZeichen(san))) return { schon: true };
  const quellen = (idx.get(nach) ?? []).filter((r) => r.node.children.length);
  const quelle = quellen.length ? quellen.reduce((a, b) => (subtreeSize(b.node) > subtreeSize(a.node) ? b : a)) : null;
  const nFort = quelle ? subtreeSize(quelle.node) : 0;
  if (pruefen) return { fortsetzung: nFort, datei: ziel.tree.rep.name };
  const neu = new ChildNode<PgnNodeData>({ san });
  if (quelle && fortsetzung) neu.children = (quelle.node.children as ChildNode<PgnNodeData>[]).map(cloneChild);
  ziel.node.children.push(neu);
  ziel.tree.changed = true;
  await saveTrees(trees);
  return { datei: ziel.tree.rep.name, fortsetzung: fortsetzung ? nFort : 0 };
}

/** rc_verteilt_angleichen: alle hier ausgearbeiteten Gegnerzüge (samt Fortsetzung) in jede Linie mit dieser Stellung. */
export async function verteiltAngleichen(
  fen: string,
  color: Color,
  datei: string,
  pruefen: boolean,
): Promise<{ fehler?: string; linien?: number; zuege?: number; namen?: string[] }> {
  const setup = parseFen(fen);
  if (setup.isErr) return { fehler: 'fen' };
  const vor = epd(Chess.fromSetup(setup.value).unwrap());
  let trees = await loadTrees(color, null, datei);
  let refs = nodeIndex(trees).get(vor) ?? [];
  if (!refs.length) {
    trees = await loadTrees(color);
    refs = nodeIndex(trees).get(vor) ?? [];
  }
  const alle = new Map<string, ChildNode<PgnNodeData>>();
  for (const r of refs)
    for (const c of r.node.children as ChildNode<PgnNodeData>[]) {
      const k = ohneZeichen(c.data.san);
      const x = alle.get(k);
      if (!x || subtreeSize(c) > subtreeSize(x)) alle.set(k, c);
    }
  const fehlt: [NodeRef, string][] = [];
  for (const r of refs) for (const k of alle.keys()) if (!r.node.children.some((c) => ohneZeichen(c.data.san) === k)) fehlt.push([r, k]);
  const zuege = fehlt.reduce((s, [, k]) => s + 1 + subtreeSize(alle.get(k)!), 0);
  if (pruefen) return { linien: new Set(fehlt.map(([r]) => r.node)).size, zuege, namen: [...new Set(fehlt.map(([, k]) => k))].sort() };
  for (const [r, k] of fehlt) {
    r.node.children.push(cloneChild(alle.get(k)!));
    r.tree.changed = true;
  }
  await saveTrees(trees);
  return { zuege };
}

// ------------------------------------------------------------------ Eröffnungsnamen

/** lade_eroeffnungsnamen: Lichess-Namen samt Familien und Zwischenstufen, einmal geladen und gespeichert. */
export async function loadOpeningNames(): Promise<string[]> {
  let namen = await get<string[]>('opening-names');
  if (!namen) {
    const set_ = new Set<string>();
    for (const b of 'abcde') {
      const r = await holen(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${b}.tsv`, {}, 'GitHub');
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      for (const zeile of (await r.text()).split('\n').slice(1)) {
        const t = zeile.split('\t');
        if (t.length < 2) continue;
        const name = t[1].trim();
        set_.add(name);
        const stufen = name.split(': ');
        for (let i = 1; i < stufen.length; i++) set_.add(stufen.slice(0, i).join(': '));
        for (let i = 0; i < name.length; i++) if (name[i] === ',') set_.add(name.slice(0, i));
      }
    }
    namen = [...set_].filter(Boolean);
    await set('opening-names', namen);
  }
  return [...namen].sort((a, b) => b.length - a.length);
}

/** ohne_eroeffnungsnamen: Namen am Anfang des Kommentars (nach [%…]-Befehlen) entfernen. */
export function ohneName(kommentar: string, namen: string[]): string | null {
  const m = /^((?:\s*\[%[^\]]*\])*)\s*([\s\S]*)$/.exec(kommentar)!;
  const befehle = m[1].trim();
  const text = m[2];
  for (const name of namen) {
    if (text.startsWith(name) && (text.length === name.length || ' :,.;-'.includes(text[name.length]))) {
      const rest = text.slice(name.length).replace(/^[ :,;\n]+/, '');
      return [befehle, rest].filter(Boolean).join(' ');
    }
  }
  return null;
}

export async function namenEntfernen(nur: string[] | null): Promise<{ datei: string; n: number }[]> {
  const namen = await loadOpeningNames();
  const trees = await loadTrees(null, nur);
  const out: { datei: string; n: number }[] = [];
  for (const tree of trees) {
    let n = 0;
    for (const g of tree.games) {
      const st = [...g.moves.children] as ChildNode<PgnNodeData>[];
      while (st.length) {
        const k = st.pop()!;
        for (const attr of ['comments', 'startingComments'] as const) {
          const l = k.data[attr];
          if (!l) continue;
          l.forEach((c, i) => {
            const neu = ohneName(c, namen);
            if (neu !== null) {
              l[i] = neu;
              n++;
            }
          });
        }
        st.push(...(k.children as ChildNode<PgnNodeData>[]));
      }
    }
    if (n) tree.changed = true;
    out.push({ datei: tree.rep.name, n });
  }
  await saveTrees(trees);
  return out;
}
