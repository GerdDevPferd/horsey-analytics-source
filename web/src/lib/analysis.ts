// Analysebrett wie im alten Programm (seite_analyse / ANALYSE_JS): Tabs, Variantenbaum als Knotenliste,
// gespeicherte Analysen. Die offenen Tabs bleiben erhalten (IDB „an-tabs“), gespeicherte Analysen in „analyses“.
import { Chess, normalizeMove } from 'chessops/chess';
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci, makeUci } from 'chessops/util';
import { get, set } from './db';

/** Knoten: f = FEN, u = Zug dorthin (UCI, chessops-Schreibweise), s = SAN, p = Elternknoten, k = Kinder (erstes = Hauptlinie). */
export interface Knoten {
  f: string;
  u?: string;
  s?: string;
  p?: number;
  k: number[];
}

export interface Tab {
  name: string;
  id: string;
  knoten: (Knoten | null)[];
  akt: number;
  dreh: boolean;
  geaendert: boolean;
  /** zuletzt eingegebene Züge (für Strg+Z) */
  neu?: number[];
}

export interface Saved {
  id: string;
  name: string;
  knoten: Knoten[];
  akt: number;
  dreh: boolean;
  zeit: number;
}

export const START = INITIAL_FEN;

export const newTab = (fen = START): Tab => ({ name: '', id: '', knoten: [{ f: fen, k: [] }], akt: 0, dreh: false, geaendert: false });

export async function loadTabs(): Promise<{ tabs: Tab[]; aktiv: number }> {
  const d = await get<{ tabs: Tab[]; aktiv: number }>('an-tabs');
  const tabs = (d?.tabs ?? []).filter((t) => t?.knoten?.length);
  if (!d) {
    // frühere Web-Fassung: eine einzige Linie unter „analysis“
    const alt = await get<{ startFen: string; moves: string[]; cursor: number }>('analysis');
    if (alt?.moves?.length) {
      const kn = lineKnoten(alt.startFen, alt.moves);
      return { tabs: [{ ...newTab(alt.startFen), knoten: kn, akt: Math.min(alt.cursor, kn.length - 1) }], aktiv: 0 };
    }
  }
  if (!tabs.length) return { tabs: [newTab()], aktiv: 0 };
  return { tabs, aktiv: Math.max(0, Math.min(d?.aktiv ?? 0, tabs.length - 1)) };
}

export const saveTabs = (tabs: Tab[], aktiv: number) => set('an-tabs', { tabs: $stateSnapshotSafe(tabs), aktiv });

function $stateSnapshotSafe<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}

export async function loadSaved(): Promise<Saved[]> {
  return (await get<Saved[]>('analyses')) ?? [];
}
export const storeSaved = (l: Saved[]) => set('analyses', $stateSnapshotSafe(l));

/** Zug spielen: neue FEN und SAN; null, wenn nicht legal. */
export function playUci(fen: string, uci: string): { f: string; u: string; s: string } | null {
  const setup = parseFen(fen);
  if (setup.isErr) return null;
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) return null;
  const p = pos.value;
  const m = parseUci(uci);
  if (!m) return null;
  const nm = normalizeMove(p, m);
  if (!p.isLegal(nm)) return null;
  const s = makeSan(p, nm);
  p.play(nm);
  return { f: makeFen(p.toSetup()), u: makeUci(nm), s };
}

/** Knotenliste aus Startstellung und Zügen (eine Linie). */
export function lineKnoten(startFen: string, ucis: string[], neben: Record<number, string[]> = {}): Knoten[] {
  const kn: Knoten[] = [{ f: startFen, k: [] }];
  const weg = [0];
  for (const u of ucis) {
    const prev = kn.length - 1;
    const r = playUci(kn[prev].f, u);
    if (!r) break;
    kn.push({ ...r, p: prev, k: [] });
    kn[prev].k.push(kn.length - 1);
    weg.push(kn.length - 1);
  }
  // an_knoten: zusätzliche Züge als Nebenvarianten nach dem Halbzug
  for (const [hz, us] of Object.entries(neben)) {
    const vater = weg[+hz];
    if (vater === undefined) continue;
    for (const u of us) {
      const r = playUci(kn[vater].f, u);
      if (!r || kn[vater].k.some((c) => kn[c].u === r.u)) continue;
      kn.push({ ...r, p: vater, k: [] });
      kn[vater].k.push(kn.length - 1);
    }
  }
  return kn;
}

const zugNr = (f: string, w: boolean) => {
  const n = +f.split(' ')[5];
  return w ? n + '.' : n + '…';
};

export function wegIds(K: (Knoten | null)[], id: number): number[] {
  const w: number[] = [];
  let c = id;
  while (K[c] && K[c]!.p !== undefined) {
    w.unshift(c);
    c = K[c]!.p!;
  }
  return w;
}

export function wegText(K: (Knoten | null)[], id: number): string {
  const w = wegIds(K, id);
  return w
    .map((x, i) => {
      const p = K[K[x]!.p!]!;
      const ww = p.f.split(' ')[1] === 'w';
      return (ww ? zugNr(p.f, true) + ' ' : i === 0 ? zugNr(p.f, false) + ' ' : '') + K[x]!.s;
    })
    .join(' ');
}

export function tabName(t: Tab, start: string): string {
  if (t.name) return t.name;
  let c = 0;
  while (t.knoten[c] && t.knoten[c]!.k.length) c = t.knoten[c]!.k[0];
  const w = wegText(t.knoten, c);
  return w ? (w.length > 34 ? w.slice(0, 33) + '…' : w) : start;
}

/** Ohne gelöschte Knoten (für Speichern). */
export function kompakt(N: (Knoten | null)[], akt: number): { knoten: Knoten[]; akt: number } {
  const map: Record<number, number> = {};
  const neu: Knoten[] = [];
  N.forEach((n, i) => {
    if (n) {
      map[i] = neu.length;
      neu.push(n);
    }
  });
  return {
    knoten: neu.map((n) => {
      const x: Knoten = { f: n.f, k: n.k.map((c) => map[c]) };
      if (n.u) {
        x.u = n.u;
        x.s = n.s;
        x.p = map[n.p!];
      }
      return x;
    }),
    akt: map[akt] ?? 0,
  };
}

/** PGN mit allen Varianten (für „In Lichess öffnen“). */
export function pgnText(N: (Knoten | null)[]): string {
  const zug = (id: number, nr: boolean) => {
    const n = N[id]!;
    const p = N[n.p!]!;
    const w = p.f.split(' ')[1] === 'w';
    const z = +p.f.split(' ')[5];
    return (w ? z + '. ' : nr ? z + '... ' : '') + n.s;
  };
  const lin = (id: number, nr: boolean): string => {
    let cur = id;
    let nn = nr;
    const t: string[] = [];
    while (N[cur]!.k.length) {
      const k = N[cur]!.k;
      const h = k[0];
      t.push(zug(h, nn));
      nn = false;
      for (const v of k.slice(1)) {
        t.push('(' + zug(v, true) + (N[v]!.k.length ? ' ' + lin(v, false) : '') + ')');
        nn = true;
      }
      cur = h;
    }
    return t.join(' ');
  };
  const kopf = N[0]!.f !== START ? '[SetUp "1"]\n[FEN "' + N[0]!.f + '"]\n\n' : '';
  return kopf + (lin(0, true) || '*');
}

export function lichessUrl(N: (Knoten | null)[]): string {
  if (N[0]!.f !== START && !N[0]!.k.length) return 'https://lichess.org/analysis/' + N[0]!.f.replace(/ /g, '_');
  return 'https://lichess.org/analysis/pgn/' + encodeURIComponent(pgnText(N));
}

/**
 * Aus anderen Reitern (Trainer, Partien …): öffnet die Linie in einem neuen Tab des Analysebretts.
 * Ist eine gespeicherte Analyse schon offen, wird nur ihr Tab aktiv.
 */
export async function openInAnalysis(startFen: string, ucis: string[], cursor = ucis.length, name = '', dreh = false, neben: Record<number, string[]> = {}) {
  const { tabs } = await loadTabs();
  const kn = lineKnoten(startFen, ucis, neben);
  const t: Tab = { ...newTab(startFen), name, knoten: kn, akt: Math.min(cursor, kn.length - 1), dreh };
  const neu = [...tabs, t];
  await saveTabs(neu, neu.length - 1);
  location.hash = '#analysis';
}

export { makeUci };
