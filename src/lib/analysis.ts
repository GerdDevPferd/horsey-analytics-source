// Analysebrett wie im alten Programm (seite_analyse / ANALYSE_JS): Tabs, Variantenbaum als Knotenliste,
// gespeicherte Analysen. Die offenen Tabs bleiben erhalten (IDB „an-tabs“), gespeicherte Analysen in „analyses“.
import { Chess, normalizeMove } from 'chessops/chess';
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { parsePgn, startingPosition, type Node as PgnNode, type PgnNodeData } from 'chessops/pgn';
import { parseUci, makeUci } from 'chessops/util';
import { aendern, get, set } from './db';
import { AN_WEG, analysenZusammen, ohneGeloeschte, type AnWeg } from './zusammen';
import { hauptOrdner } from './files.svelte';

/** Knoten: f = FEN, u = Zug dorthin (UCI, chessops-Schreibweise), s = SAN, p = Elternknoten, k = Kinder (erstes = Hauptlinie). */
export interface Knoten {
  f: string;
  u?: string;
  s?: string;
  p?: number;
  k: number[];
  /** Kommentar zum Zug (Leon 14.12.) */
  c?: string;
  /** Diagramm an dieser Stellung im PDF */
  d?: 1;
  /** gezeichnete Pfeile/Kreise (Leon 15.12.) wie im PGN: Farbe G/R/B/Y + Felder, z. B. „Ge2e4“ (Pfeil) oder „Re4“ (Kreis) */
  a?: string[];
}

const FARBE_ZU: Record<string, string> = { green: 'G', red: 'R', blue: 'B', yellow: 'Y' };
const FARBE_VON: Record<string, string> = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };
/** Zeichnung des Bretts → Knoten-Format */
export function zeichnungZuText(s: { orig: string; dest?: string; brush?: string }[]): string[] {
  return s.map((x) => (FARBE_ZU[x.brush ?? 'green'] ?? 'G') + x.orig + (x.dest && x.dest !== x.orig ? x.dest : ''));
}
/** Knoten-Format → Zeichnung fürs Brett */
export function zeichnungVonText(a: string[] | undefined): { orig: string; dest?: string; brush: string }[] {
  return (a ?? []).filter((x) => /^[GRBY][a-h][1-8]([a-h][1-8])?$/.test(x)).map((x) => ({ orig: x.slice(1, 3), ...(x.length > 3 ? { dest: x.slice(3, 5) } : {}), brush: FARBE_VON[x[0]] }));
}
/** [%cal …] [%csl …] im PGN-Kommentar */
const zeichnungPgn = (a: string[] | undefined) => {
  if (!a?.length) return '';
  const cal = a.filter((x) => x.length === 5);
  const csl = a.filter((x) => x.length === 3);
  return [cal.length ? `[%cal ${cal.join(',')}]` : '', csl.length ? `[%csl ${csl.join(',')}]` : ''].filter(Boolean).join(' ');
};
const zeichnungLesen = (kom: string): string[] => {
  const out: string[] = [];
  for (const m of kom.matchAll(/\[%c(?:al|sl)\s+([^\]]+)\]/g)) for (const x of m[1].split(',')) if (/^[GRBY][a-h][1-8]([a-h][1-8])?$/.test(x.trim())) out.push(x.trim());
  return out;
};

/** Partiedaten einer Analyse (Leon 14.12.): werden als PGN-Kopf geschrieben und im Öffnen-Fenster sortiert */
export interface Meta {
  event?: string;
  round?: string;
  site?: string;
  /** JJJJ-MM-TT */
  date?: string;
  white?: string;
  black?: string;
  whiteElo?: string;
  blackElo?: string;
  result?: '1-0' | '0-1' | '1/2-1/2' | '*';
  timeControl?: string;
  /** ECO-Code und Eröffnung (automatisch aus der Lichess-Liste, änderbar) */
  eco?: string;
  opening?: string;
  /** deine Farbe in dieser Partie */
  farbe?: 'white' | 'black';
  /** Schlagwörter, mit Komma getrennt */
  tags?: string;
  /** eigene Notizen, nicht im PGN-Kopf */
  notiz?: string;
}

/** Stellungen (EPD) der Hauptlinie – für die automatische Eröffnung */
export function hauptEpds(N: (Knoten | null)[]): string[] {
  const out: string[] = [];
  let c = N[0];
  while (c && c.k.length && out.length < 40) {
    c = N[c.k[0]];
    if (c) out.push(c.f.split(' ').slice(0, 4).join(' '));
  }
  return out;
}
/** Schlagwörter als Liste */
export const tagListe = (m: Meta | undefined) => (m?.tags ?? '').split(',').map((x) => x.trim()).filter(Boolean);

export interface Tab {
  name: string;
  id: string;
  knoten: (Knoten | null)[];
  akt: number;
  dreh: boolean;
  geaendert: boolean;
  /** zuletzt eingegebene Züge (für Strg+Z) */
  neu?: number[];
  /** Partie-Review: Bewertungen der Hauptlinie */
  review?: import('./review').ReviewDaten;
  /** Erklärungen des Rule-Bots */
  regel?: import('./regelReview').RegelReview;
  meta?: Meta;
  /** Adresse der Partie aus der PGN-Datei */
  quelle?: string;
  /** neue eigene Partie, die gerade von Hand eingegeben wird */
  eingabe?: boolean;
  /** eigene Partie (ID aus der Auswertung): zählt für den Trainingsplan „Partien analysieren“ */
  partie?: string;
}

export interface Saved {
  id: string;
  name: string;
  knoten: Knoten[];
  akt: number;
  dreh: boolean;
  zeit: number;
  /** Dateiname in <Ordner für deine Dateien>/Analyses */
  datei?: string;
  meta?: Meta;
  /** Partie-Review (für PDF und Turnierheft) */
  review?: import('./review').ReviewDaten;
  /** Erklärungen des Rule-Bots */
  regel?: import('./regelReview').RegelReview;
  /** eigene Partie (ID aus der Auswertung) */
  partie?: string;
}

export const START = INITIAL_FEN;

export const newTab = (fen = START): Tab => ({ name: '', id: '', knoten: [{ f: fen, k: [] }], akt: 0, dreh: false, geaendert: false });

/** Vom 25. bis 29.12. blieb beim Löschen die Nummer des Zugs beim Vorgänger stehen: solche Verweise ins Leere entfernen */
export function ohneTote<T extends { knoten: (Knoten | null)[] }>(x: T): T {
  for (const n of x.knoten) if (n?.k.some((c) => !x.knoten[c])) n.k = n.k.filter((c) => x.knoten[c]);
  return x;
}
export async function loadTabs(): Promise<{ tabs: Tab[]; aktiv: number }> {
  const d = await get<{ tabs: Tab[]; aktiv: number }>('an-tabs');
  const tabs = (d?.tabs ?? []).filter((t) => t?.knoten?.length).map(ohneTote);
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
  return ((await get<Saved[]>('analyses')) ?? []).map(ohneTote);
}
/** Vermerk, damit der Abgleich mit einem anderen Gerät die Analyse nicht zurückholt */
export const geloeschtMerken = (id: string) => aendern<AnWeg>(AN_WEG, (a) => ({ ...a, [id]: Date.now() / 1000 }));
/** Speichert und behält Analysen, die ein anderes Fenster oder der Abgleich inzwischen angelegt hat. Gelöschtes vorher mit
 *  geloeschtMerken vermerken, sonst käme es dabei zurück. */
export async function storeSaved(l: Saved[]) {
  const weg = await get<AnWeg>(AN_WEG);
  await aendern<Saved[]>('analyses', (alt) => ohneGeloeschte(analysenZusammen($stateSnapshotSafe(l), alt ?? [])[0], weg));
}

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
export function kompakt(N: (Knoten | null)[], akt: number): { knoten: Knoten[]; akt: number; map: Record<number, number> } {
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
      const x: Knoten = { f: n.f, k: n.k.flatMap((c) => map[c] ?? []) };
      if (n.u) {
        x.u = n.u;
        x.s = n.s;
        x.p = map[n.p!];
      }
      if (n.c) x.c = n.c;
      if (n.d) x.d = 1;
      if (n.a?.length) x.a = [...n.a];
      return x;
    }),
    akt: map[akt] ?? 0,
    map,
  };
}

const kommentar = (c: string | undefined, a?: string[]) => {
  const t = [zeichnungPgn(a), c?.trim().replace(/[{}]/g, '') ?? ''].filter(Boolean).join(' ');
  return t ? ' {' + t + '}' : '';
};

/** PGN mit allen Varianten (für „In Lichess öffnen“ und den Export), Kommentare in {}; regel: Erklärungen des Rule-Bots je Knoten */
export function pgnText(N: (Knoten | null)[], mitKommentar = true, regel: Record<number, string> = {}): string {
  const text = (id: number) => {
    const eigen = mitKommentar ? N[id]!.c?.trim() : '';
    return kommentar([eigen, regel[id] && 'Rule-Bot: ' + regel[id]].filter(Boolean).join(' '), mitKommentar ? N[id]!.a : undefined);
  };
  const zug = (id: number, nr: boolean) => {
    const n = N[id]!;
    const p = N[n.p!]!;
    const w = p.f.split(' ')[1] === 'w';
    const z = +p.f.split(' ')[5];
    return (w ? z + '. ' : nr ? z + '... ' : '') + n.s + text(id);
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
      if (text(h)) nn = true;
      for (const v of k.slice(1)) {
        t.push('(' + zug(v, true) + (N[v]!.k.length ? ' ' + lin(v, !!text(v)) : '') + ')');
        nn = true;
      }
      cur = h;
    }
    return t.join(' ');
  };
  const kopf = N[0]!.f !== START ? '[SetUp "1"]\n[FEN "' + N[0]!.f + '"]\n\n' : '';
  const vorweg = text(0).trim();
  return kopf + ((vorweg ? vorweg + ' ' : '') + lin(0, true) || '*');
}

/** an_pgn: gespeicherte Analyse als PGN mit allen Varianten */
export function anPgn(a: { name: string; knoten: (Knoten | null)[]; zeit?: number; meta?: Meta }, mitKommentar = true, regel?: Record<number, string>): string {
  const N = a.knoten;
  if (!N.length || !N[0]) return '';
  const m = a.meta ?? {};
  const d = new Date((a.zeit || Date.now() / 1000) * 1000);
  const p = (x: number) => String(x).padStart(2, '0');
  const esc = (x: string) => x.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const datum = m.date ? m.date.replace(/-/g, '.') : `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
  const erg = m.result ?? '*';
  const kz: [string, string | undefined][] = [
    ['Event', m.event || a.name],
    ['Site', m.site || 'Horsey Analytics'],
    ['Date', datum],
    ['Round', m.round],
    ['White', m.white],
    ['Black', m.black],
    ['Result', erg],
    ['WhiteElo', m.whiteElo],
    ['BlackElo', m.blackElo],
    ['TimeControl', m.timeControl],
    ['ECO', m.eco],
    ['Opening', m.opening],
    ['Annotator', m.event && a.name !== m.event ? a.name : undefined],
  ];
  let kopf = kz.filter(([, v]) => v?.trim()).map(([k, v]) => `[${k} "${esc(v!.trim())}"]`).join('\n') + '\n';
  if (N[0].f.split(' ').slice(0, 4).join(' ') !== START.split(' ').slice(0, 4).join(' ')) kopf += `[SetUp "1"]\n[FEN "${N[0].f}"]\n`;
  const t = pgnText(N, mitKommentar, regel).replace(/^\[SetUp[^\n]*\n\[FEN[^\n]*\n\n/, '');
  return kopf + '\n' + (t === '*' ? erg : t + ' ' + erg) + '\n';
}

/** Name für eine Analyse aus den Partiedaten (z. B. „Müller – Schmidt, Bezirksliga 2026“) */
export function metaName(m: Meta | undefined): string {
  if (!m) return '';
  const sp = m.white?.trim() && m.black?.trim() ? `${m.white.trim()} – ${m.black.trim()}` : '';
  const ev = [m.event?.trim(), m.round?.trim() ? (m.round.trim().match(/^\d/) ? 'R' + m.round.trim() : m.round.trim()) : ''].filter(Boolean).join(' ');
  return [sp, ev].filter(Boolean).join(', ');
}

const dateiname = (name: string) => (name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^[ .]+|[ .]+$/g, '') || 'Analyse').slice(0, 100) + '.pgn';

async function anOrdner(): Promise<FileSystemDirectoryHandle | null> {
  const h = await hauptOrdner().catch(() => null);
  return h ? h.getDirectoryHandle('Analyses', { create: true }).catch(() => null) : null;
}
async function gibt(o: FileSystemDirectoryHandle, n: string) {
  return o.getFileHandle(n).then(() => true, () => false);
}

/** an_pgn_schreiben: <Ordner für deine Dateien>/Analyses/<Name>.pgn; fremde Dateien werden nie überschrieben */
export async function anPgnSchreiben(a: Saved, alle: Saved[]) {
  try {
    const o = await anOrdner();
    if (!o) return;
    const belegt = new Set(alle.filter((x) => x !== a && x.id !== a.id).map((x) => x.datei));
    let name = dateiname(a.name);
    const stamm = name.slice(0, -4);
    const alt = a.datei;
    for (let i = 2; belegt.has(name) || (name !== alt && (await gibt(o, name))); i++) name = `${stamm} (${i}).pgn`;
    const w = await (await o.getFileHandle(name, { create: true })).createWritable();
    await w.write(anPgn(a));
    await w.close();
    a.datei = name;
    if (alt && alt !== name && (await gibt(o, alt))) await o.removeEntry(alt);
  } catch (ex) {
    console.log('Analyse als PGN speichern:', ex);
  }
}

export async function anPgnLoeschen(a: Saved) {
  try {
    const o = await anOrdner();
    if (o && a.datei && (await gibt(o, a.datei))) await o.removeEntry(a.datei);
  } catch (ex) {
    console.log('Analyse-PGN löschen:', ex);
  }
}

export function lichessUrl(N: (Knoten | null)[]): string {
  if (N[0]!.f !== START && !N[0]!.k.length) return 'https://lichess.org/analysis/' + N[0]!.f.replace(/ /g, '_');
  return 'https://lichess.org/analysis/pgn/' + encodeURIComponent(pgnText(N));
}

export const tabAus = (a: Saved): Tab => ({
  name: a.name,
  id: a.id,
  knoten: JSON.parse(JSON.stringify(a.knoten)),
  akt: a.akt,
  dreh: a.dreh,
  geaendert: false,
  ...(a.meta ? { meta: { ...a.meta } } : {}),
  ...(a.review ? { review: JSON.parse(JSON.stringify(a.review)) } : {}),
  ...(a.regel ? { regel: JSON.parse(JSON.stringify(a.regel)) } : {}),
  ...(a.partie ? { partie: a.partie } : {}),
});
/** Gespeicherte Analyse aus einem anderen Reiter öffnen, auf Wunsch nach einem Halbzug der Hauptlinie. */
export async function openSaved(a: Saved, ply?: number) {
  const { tabs } = await loadTabs();
  let i = tabs.findIndex((t) => t.id === a.id);
  if (i < 0) i = tabs.push(tabAus(a)) - 1;
  if (ply !== undefined) {
    let id = 0;
    for (let n = 0; n < ply && tabs[i].knoten[id]!.k.length; n++) id = tabs[i].knoten[id]!.k[0];
    tabs[i].akt = id;
  }
  await saveTabs(tabs, i);
  location.hash = '#analysis';
}
/** Beginnt die Hauptlinie mit diesen Zügen? */
const hatLinie = (N: (Knoten | null)[], ucis: string[]) => {
  let id = 0;
  for (const u of ucis) {
    id = N[id]?.k[0] ?? -1;
    if (id < 0 || N[id]!.u !== u) return false;
  }
  return true;
};
/**
 * Aus anderen Reitern (Trainer, Partien …): öffnet die Linie in einem neuen Tab des Analysebretts.
 * Ist eine gespeicherte Analyse schon offen, wird nur ihr Tab aktiv.
 */
export async function openInAnalysis(startFen: string, ucis: string[], cursor = ucis.length, name = '', dreh = false, neben: Record<number, string[]> = {}, partie?: string, mehr: Pick<Tab, 'regel' | 'meta'> = {}) {
  const kn = lineKnoten(startFen, ucis, neben);
  // schon gespeicherte eigene Partie: dort weitermachen statt eine zweite Fassung anzulegen (Leon 23.12.)
  if (partie && !Object.keys(neben).length) {
    const zuege = kn.slice(1).map((n) => n.u!);
    const da = (await loadSaved()).filter((a) => a.partie === partie && a.knoten[0]?.f === startFen && hatLinie(a.knoten, zuege)).sort((a, b) => b.zeit - a.zeit)[0];
    if (da) return openSaved(da, cursor);
  }
  const { tabs } = await loadTabs();
  const t: Tab = { ...newTab(startFen), name, knoten: kn, akt: Math.min(cursor, kn.length - 1), dreh, partie, ...mehr };
  const neu = [...tabs, t];
  await saveTabs(neu, neu.length - 1);
  location.hash = '#analysis';
}

/** Einen fertigen Variantenbaum als neuen Analyse-Tab öffnen (Brett neben dem Buch) */
export async function openBaumInAnalysis(N: (Knoten | null)[], akt: number, name: string, dreh: boolean) {
  const { tabs } = await loadTabs();
  const k = kompakt(N, akt);
  await saveTabs([...tabs, { ...newTab(), name, knoten: k.knoten, akt: k.akt, dreh }], tabs.length);
  location.hash = '#analysis';
}

export { makeUci };

/** PGN-Text (eine oder mehrere Partien, mit Varianten) als Analyse-Tabs; ein reiner FEN-Text öffnet die Stellung. */
export function pgnZuTabs(text: string, max = 30): Tab[] {
  const roh = text.trim();
  if (!roh) return [];
  // nur eine FEN eingefügt?
  if (!/[[\]]/.test(roh) && roh.split(/\s+/).length >= 4 && roh.includes('/')) {
    const s = parseFen(roh);
    if (s.isOk && Chess.fromSetup(s.value).isOk) return [newTab(makeFen(s.value))];
  }
  const out: Tab[] = [];
  for (const g of parsePgn(roh)) {
    if (out.length >= max) break;
    const sp = startingPosition(g.headers);
    if (sp.isErr) continue;
    const start = makeFen(sp.value.toSetup());
    const kn: Knoten[] = [{ f: start, k: [] }];
    const lauf = (von: PgnNode<PgnNodeData>, vater: number) => {
      for (const c of von.children) {
        const pos = Chess.fromSetup(parseFen(kn[vater].f).unwrap()).unwrap();
        const m = parseSan(pos, c.data.san);
        if (!m) continue; // ungültiger Zug: Rest dieser Variante weglassen
        const r = playUci(kn[vater].f, makeUci(m));
        if (!r) continue;
        if (kn[vater].k.some((id) => kn[id].u === r.u)) continue;
        const roh = (c.data.comments ?? []).join(' ');
        const kom = roh.replace(/\[%[^\]]*\]/g, '').trim();
        const zei = zeichnungLesen(roh);
        kn.push({ ...r, p: vater, k: [], ...(kom ? { c: kom } : {}), ...(zei.length ? { a: zei } : {}) });
        const id = kn.length - 1;
        kn[vater].k.push(id);
        lauf(c, id);
      }
    };
    lauf(g.moves, 0);
    if (kn.length < 2 && start === START) continue;
    const vorwegRoh = (g.comments ?? []).join(' ');
    const vorweg = vorwegRoh.replace(/\[%[^\]]*\]/g, '').trim();
    if (vorweg) kn[0].c = vorweg;
    const z0 = zeichnungLesen(vorwegRoh);
    if (z0.length) kn[0].a = z0;
    const h = (k: string) => {
      const v = (g.headers.get(k) ?? '').trim();
      return v === '?' || v === '-' ? '' : v;
    };
    const spieler = [h('White'), h('Black')].filter(Boolean);
    const name = (spieler.length === 2 ? `${spieler[0]} – ${spieler[1]}` : h('Event') ? h('Event') : '').slice(0, 120);
    const erg = h('Result');
    const datum = h('Date').replace(/\./g, '-');
    const meta: Meta = {
      event: h('Event') || undefined,
      round: h('Round') || undefined,
      site: h('Site') && !/^https?:/.test(h('Site')) ? h('Site') : undefined,
      date: /^\d{4}-\d\d-\d\d$/.test(datum) ? datum : undefined,
      white: h('White') || undefined,
      black: h('Black') || undefined,
      whiteElo: h('WhiteElo') || undefined,
      blackElo: h('BlackElo') || undefined,
      result: erg === '1-0' || erg === '0-1' || erg === '1/2-1/2' ? erg : undefined,
      timeControl: h('TimeControl') || undefined,
      eco: h('ECO') || undefined,
      opening: h('Opening') || undefined,
    };
    for (const k of Object.keys(meta) as (keyof Meta)[]) if (meta[k] === undefined) delete meta[k];
    const quelle = [h('Link'), h('Site')].find((x) => /^https?:/.test(x));
    // Lichess-Studien schreiben [Orientation "black"]
    out.push({ name, id: '', knoten: kn, akt: 0, dreh: h('Orientation').toLowerCase() === 'black', geaendert: true, ...(quelle ? { quelle } : {}), ...(Object.keys(meta).length ? { meta } : {}) });
  }
  return out;
}
