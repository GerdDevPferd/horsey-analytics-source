// Stellungen › Selten (wie Klasse „Selten“ im alten Programm): Wie oft wirst du jede Stellung deines Repertoires in
// den nächsten N Partien voraussichtlich sehen? Deine Züge sicher, Gegnerzüge nach der Lichess-Statistik. Linien, die
// unter der Schwelle bleiben, sind Kandidaten zum Streichen („Schnitte“: die oberste seltene Stellung einer Linie).
// Linien ohne verlässliche Statistik (meist nach einem seltenen eigenen Zug) werden als „ohne Daten“ gesammelt.
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import type { Node, PgnNodeData } from 'chessops/pgn';
import { parseFile, writeFile, startPos } from './pgntree';
import { parseUci } from 'chessops/util';
import { epd } from './trainer';
import type { Color, RepIndex } from './games';
import type { Stat } from './positions';
import { frischLesen } from './files.svelte';

export const MIN_DATA = 20;

export interface Cut {
  ucis: string[];
  sans: string[];
  erwartet: number;
  p1: number;
  darunter: number;
  eigen: string[];
}
export interface NoData {
  ucis: string[];
  sans: string[];
  darunter: number;
}
export interface RareResult {
  /** Fingerabdruck von Repertoire, Einstellungen und Filter (Leon 13.12.: nicht bei jedem Öffnen neu rechnen) */
  sig?: string;
  partien: number;
  schwelle: number;
  zeit: number;
  farben: Record<Color, { gesamt: number; selten: number; schnitte: Cut[]; ohneDaten: number; luecken: NoData[] }>;
}

const own = (idx: RepIndex, f: Color, e: string) => {
  const s = idx[f].get(e);
  return s && s.size ? s : null;
};

function play(pos: Position, u: string): Position | null {
  const m = parseUci(u);
  if (!m || !pos.isLegal(m)) return null;
  const nb = pos.clone();
  nb.play(m);
  return nb;
}

function sansOf(ucis: string[]): string[] {
  const pos = Chess.default();
  const out: string[] = [];
  for (const u of ucis) {
    const m = parseUci(u);
    if (!m || !pos.isLegal(m)) break;
    out.push(makeSan(pos, m));
    pos.play(m);
  }
  return out;
}

export async function computeRare(
  idx: RepIndex,
  N: number,
  schwelle: number,
  stat: (fen: string) => Promise<Stat | null>,
  statWide: (fen: string) => Promise<Stat | null>,
  progress: (requests: number) => void,
  aborted: () => boolean,
): Promise<RareResult | null> {
  const H = N / 2;
  type Nd = { pos: Position; sum: number; done: number; pfad: string[]; u: number; uDone: number };
  const nodes = new Map<string, Nd>();
  const heap: [number, string][] = [];
  const push = (x: [number, string]) => {
    heap.push(x);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] >= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] > heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] > heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const inflow = (f: Color, pos: Position, p: number, pfad: string[], unsure = false) => {
    if (pfad.length > 80) return;
    const k = `${f}|${epd(pos)}`;
    let n = nodes.get(k);
    if (!n) nodes.set(k, (n = { pos, sum: 0, done: 0, pfad, u: 0, uDone: 0 }));
    n.sum += p;
    if (unsure) n.u += p;
    if (n.sum * H >= schwelle) push([n.sum, k]);
  };
  for (const f of ['white', 'black'] as Color[]) inflow(f, Chess.default(), 1, []);
  let requests = 0;
  while (heap.length) {
    if (aborted()) return null;
    const [, k] = pop();
    const n = nodes.get(k)!;
    const inc = n.sum - n.done;
    if (inc <= 1e-15) continue;
    n.done = n.sum;
    const uInc = Math.min(inc, n.u - n.uDone);
    n.uDone = n.u;
    const f = k.slice(0, 5) as Color;
    const e = epd(n.pos);
    if (n.pos.turn === f) {
      const moves = [...(own(idx, f, e) ?? [])].filter((u) => play(n.pos, u));
      for (const u of moves) {
        const nb = play(n.pos, u)!;
        if (uInc > 0) inflow(f, nb, uInc / moves.length, [...n.pfad, u], true);
        if (inc - uInc > 0) inflow(f, nb, (inc - uInc) / moves.length, [...n.pfad, u]);
      }
    } else {
      const fen = makeFen(n.pos.toSetup());
      let st = await stat(fen);
      requests++;
      progress(requests);
      if (aborted()) return null;
      if (!st || st.total < MIN_DATA) {
        const st2 = await statWide(fen);
        if (st2 && st2.total > (st?.total ?? 0)) st = st2;
      }
      if (!st || st.total < MIN_DATA) {
        // keine verlässliche Statistik: gleichmäßig auf deine vorbereiteten Antworten, als „ohne Daten“ markiert
        const targets = [...(idx[f].get(e) ?? [])].map((u) => [u, play(n.pos, u)] as const).filter(([, nb]) => nb && own(idx, f, epd(nb)));
        for (const [u, nb] of targets) inflow(f, nb!, inc / targets.length, [...n.pfad, u], true);
        continue;
      }
      for (const sm of st.moves) {
        const nb = play(n.pos, sm.uci);
        if (!nb) continue;
        const a = sm.n / st.total;
        if (uInc > 0) inflow(f, nb, uInc * a, [...n.pfad, sm.uci], true);
        if (inc - uInc > 0) inflow(f, nb, (inc - uInc) * a, [...n.pfad, sm.uci]);
      }
    }
  }

  const res: RareResult = { partien: N, schwelle, zeit: Date.now(), farben: {} as RareResult['farben'] };
  for (const f of ['white', 'black'] as Color[]) {
    const expected = (e: string) => (nodes.get(`${f}|${e}`)?.sum ?? 0) * H;
    const noData = (e: string) => {
      const n = nodes.get(`${f}|${e}`);
      return !!n && n.sum > 0 && n.u > n.sum / 2;
    };
    // Kinder: dein Zug, dann ein Gegnerzug aus dem Repertoire, der wieder in eine eigene Stellung führt
    const kids = (pos: Position): [string[], Position][] => {
      const out: [string[], Position][] = [];
      for (const u of own(idx, f, epd(pos)) ?? []) {
        const b2 = play(pos, u);
        if (!b2) continue;
        for (const u2 of idx[f].get(epd(b2)) ?? []) {
          const b3 = play(b2, u2);
          if (b3 && own(idx, f, epd(b3))) out.push([[u, u2], b3]);
        }
      }
      return out;
    };
    const roots: [string[], Position][] = [];
    const start = Chess.default();
    if (f === 'white') {
      if (own(idx, f, epd(start))) roots.push([[], start]);
    } else {
      for (const u of idx[f].get(epd(start)) ?? []) {
        const b = play(start, u);
        if (b && own(idx, f, epd(b))) roots.push([[u], b]);
      }
    }
    const path = new Map<string, string[]>();
    const board = new Map<string, Position>();
    const parents = new Map<string, Set<string | null>>();
    const order: string[] = [];
    for (const [pf, b] of roots) {
      const e = epd(b);
      if (!path.has(e)) {
        path.set(e, pf);
        board.set(e, b);
        parents.set(e, new Set([null]));
        order.push(e);
      }
    }
    for (let i = 0; i < order.length; i++) {
      const e = order[i];
      for (const [zz, b3] of kids(board.get(e)!)) {
        const e3 = epd(b3);
        if (!parents.has(e3)) parents.set(e3, new Set());
        parents.get(e3)!.add(e);
        if (!path.has(e3)) {
          path.set(e3, [...path.get(e)!, ...zz]);
          board.set(e3, b3);
          order.push(e3);
        }
      }
    }
    const unsure = new Set(order.filter(noData));
    const rare = new Set(order.filter((e) => expected(e) < schwelle && !unsure.has(e)));
    const gapGroups = new Map<string, NoData>();
    for (const e of order) {
      if (!unsure.has(e) || ![...parents.get(e)!].some((p) => p === null || !unsure.has(p))) continue;
      const pf = path.get(e)!;
      const below = 1 + order.filter((x) => x !== e && unsure.has(x) && path.get(x)!.slice(0, pf.length).join() === pf.join()).length;
      const cut = pf.slice(0, -1);
      const k = cut.join(',');
      const g = gapGroups.get(k) ?? { ucis: cut, sans: sansOf(cut), darunter: 0 };
      g.darunter += below;
      gapGroups.set(k, g);
    }
    const cuts: Cut[] = [];
    for (const e of order) {
      if (!rare.has(e) || ![...parents.get(e)!].some((p) => p === null || !rare.has(p))) continue;
      const seen = new Set([e]);
      const stack = [e];
      while (stack.length) {
        const x = stack.pop()!;
        for (const [, b3] of kids(board.get(x)!)) {
          const e3 = epd(b3);
          if (rare.has(e3) && !seen.has(e3)) {
            seen.add(e3);
            stack.push(e3);
          }
        }
      }
      const E = expected(e);
      const pos = board.get(e)!;
      cuts.push({
        ucis: path.get(e)!,
        sans: sansOf(path.get(e)!),
        erwartet: E,
        p1: 1 - Math.exp(-E),
        darunter: seen.size,
        eigen: [...(own(idx, f, e) ?? [])].map((u) => {
          const m = parseUci(u);
          return m && pos.isLegal(m) ? makeSan(pos, m) : u;
        }),
      });
    }
    cuts.sort((a, b) => b.darunter - a.darunter || a.erwartet - b.erwartet);
    res.farben[f] = { gesamt: order.length, selten: rare.size, schnitte: cuts, ohneDaten: unsure.size, luecken: [...gapGroups.values()].sort((a, b) => b.darunter - a.darunter) };
  }
  return res;
}


/** selten_schnitte: Stellungen nach einem Gegnerzug, ab denen eine Linie selten wird (für „Ohne seltene Stellungen“). */
export function rareCuts(r: RareResult | null): Record<Color, Set<string>> | null {
  if (!r) return null;
  const out = { white: new Set<string>(), black: new Set<string>() };
  for (const farbe of ['white', 'black'] as Color[]) {
    for (const c of r.farben[farbe]?.schnitte ?? []) {
      if (!c.ucis.length) continue;
      let pos: Position | null = Chess.default();
      for (const u of c.ucis) pos = pos && play(pos, u);
      if (pos) out[farbe].add(epd(pos));
    }
  }
  return out;
}

/**
 * „Ohne seltene Linien“ (selten_dateien_erstellen): je Repertoire-Datei eine Kopie „Name (without rare).pgn“ daneben,
 * in der die Gegnerzüge zu den seltenen Stellungen samt allem danach fehlen. „Ohne Daten“-Linien bleiben, das Original
 * bleibt unverändert; eine vorhandene Kopie (auch ältere „(ohne seltene)“) wird überschrieben.
 */
export async function ohneSelteneErstellen(
  r: RareResult,
  reps: { file: { name: string; handle: FileSystemFileHandle; dirHandle: FileSystemDirectoryHandle | null }; color: Color; name: string }[],
): Promise<{ farbe: Color; datei: string; ziel: string | null; entfernt: number; text: string }[]> {
  const zeilen: { farbe: Color; datei: string; ziel: string | null; entfernt: number; text: string }[] = [];
  for (const farbe of ['white', 'black'] as Color[]) {
    const schnitte = new Set<string>();
    for (const c of r.farben[farbe]?.schnitte ?? []) {
      if (!c.ucis.length) continue;
      let pos: Position | null = Chess.default();
      for (const u of c.ucis) pos = pos && play(pos, u);
      if (pos) schnitte.add(epd(pos));
    }
    for (const rep of reps.filter((x) => x.color === farbe)) {
      const stem = rep.file.name;
      if (stem.endsWith(' (without rare)') || stem.endsWith(' (ohne seltene)')) continue;
      const dir = rep.file.dirHandle;
      if (!dir) {
        zeilen.push({ farbe, datei: stem + '.pgn', ziel: null, entfernt: 0, text: 'nicht gefunden' });
        continue;
      }
      const games = parseFile((await frischLesen(rep.file.handle, (x) => x.text())).wert);
      let entfernt = 0;
      for (const g of games) {
        const stack: [Node<PgnNodeData>, Position][] = [[g.moves, startPos(g)]];
        while (stack.length) {
          const [n, pos] = stack.pop()!;
          n.children = n.children.filter((c) => {
            const m = parseSan(pos, c.data.san);
            if (!m) return true;
            const nb = pos.clone();
            nb.play(m);
            if (pos.turn !== farbe && schnitte.has(epd(nb))) {
              entfernt++;
              return false;
            }
            stack.push([c, nb]);
            return true;
          });
        }
      }
      if (!entfernt) {
        zeilen.push({ farbe, datei: stem + '.pgn', ziel: null, entfernt: 0, text: 'keine seltenen Linien – keine neue Datei' });
        continue;
      }
      let zielName = `${stem} (ohne seltene).pgn`;
      try {
        await dir.getFileHandle(zielName);
      } catch {
        zielName = `${stem} (without rare).pgn`;
      }
      const h = await dir.getFileHandle(zielName, { create: true });
      const w = await h.createWritable();
      await w.write(writeFile(games));
      await w.close();
      // .info (En Croissant) mitkopieren, Name angepasst
      try {
        const info = JSON.parse(await (await (await dir.getFileHandle(`${stem}.info`)).getFile()).text());
        for (const k of ['name', 'title']) if (typeof info[k] === 'string') info[k] = zielName.slice(0, -4);
        const ih = await dir.getFileHandle(zielName.slice(0, -4) + '.info', { create: true });
        const iw = await ih.createWritable();
        await iw.write(JSON.stringify(info));
        await iw.close();
      } catch {
        /* keine .info */
      }
      zeilen.push({ farbe, datei: stem + '.pgn', ziel: zielName, entfernt, text: '' });
    }
  }
  return zeilen;
}

/** läuft gerade eine Berechnung? (über das Verlassen der Seite hinaus) */
export const rareLauf = { an: false };

/** Fingerabdruck des Repertoires samt Einstellungen */
export function rareSig(idx: RepIndex, extra: unknown): string {
  let h = 2166136261;
  const add = (x: string) => {
    for (let i = 0; i < x.length; i++) {
      h ^= x.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  };
  for (const f of ['white', 'black'] as Color[]) {
    for (const k of [...idx[f].keys()].sort()) add(f + k + [...(idx[f].get(k) ?? [])].sort().join(','));
  }
  add(JSON.stringify(extra));
  return (h >>> 0).toString(36);
}
