// Eigene Datenbanken (Leon 19.12., Punkt 19): PGN-Dateien als benannte Datenbanken mit Labels,
// wählbar als Zugquelle neben Lichess / Meine Partien / Maia / Musterpartien. Alles bleibt auf dem Gerät
// (zu groß für den Drive-Abgleich: Schlüssel mit „edb“ sind dort ausgenommen).
import { Chess } from 'chessops/chess';
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { PgnParser, startingPosition, type Game, type PgnNodeData } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { get, set, del } from './db';
import type { ExplorerResult } from './explorer.svelte';

export const MAX_PLY = 40;
export const MAX_PARTIEN = 200_000;
const LISTE = 'edb-liste';
const DATEN = (id: string) => `edb|${id}`;

export interface DbMeta {
  id: string;
  name: string;
  labels: string[];
  n: number;
  zeit: number;
}

/** eine Partie kompakt: Weiß, Schwarz, Elo W, Elo S, Ergebnis (1, ½ = 2, 0 = 3, sonst 0), Datum, Ereignis, Züge (SAN, Leerzeichen) */
export type Partie = [string, string, number, number, number, string, string, string];

export const edb = $state({ liste: [] as DbMeta[], geladen: false });

export async function laden() {
  if (edb.geladen) return;
  edb.liste = (await get<DbMeta[]>(LISTE)) ?? [];
  edb.geladen = true;
}
async function listeSpeichern() {
  await set(LISTE, JSON.parse(JSON.stringify(edb.liste)));
}

/** Auswahl als Text: „db:<id>“ oder „lb:<label>“ (alle Datenbanken mit diesem Label) */
export function alleLabels(): string[] {
  return [...new Set(edb.liste.flatMap((d) => d.labels))].sort((a, b) => a.localeCompare(b));
}
export function idsDerAuswahl(a: string): string[] {
  if (a.startsWith('db:')) return edb.liste.some((d) => d.id === a.slice(3)) ? [a.slice(3)] : [];
  if (a.startsWith('lb:')) return edb.liste.filter((d) => d.labels.includes(a.slice(3))).map((d) => d.id);
  return [];
}

const ergebnisCode = (r: string | undefined) => (r === '1-0' ? 1 : r === '1/2-1/2' ? 2 : r === '0-1' ? 3 : 0);

function partieAus(g: Game<PgnNodeData>): Partie | null {
  const h = g.headers;
  // nur Partien aus der Grundstellung (Statistik je Stellung ab Zug 1)
  const fen = h.get('FEN');
  if (fen && !fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w')) return null;
  const pos = startingPosition(h);
  if (pos.isErr) return null;
  const p = pos.value;
  const sans: string[] = [];
  for (const n of g.moves.mainline()) {
    const m = parseSan(p, n.san);
    if (!m) break;
    sans.push(makeSan(p, m));
    p.play(m);
  }
  if (!sans.length) return null;
  const zahl = (s: string | undefined) => (s && /^\d+$/.test(s) ? +s : 0);
  return [h.get('White') ?? '?', h.get('Black') ?? '?', zahl(h.get('WhiteElo')), zahl(h.get('BlackElo')), ergebnisCode(h.get('Result')), h.get('Date') ?? '', h.get('Event') ?? '', sans.join(' ')];
}

/** PGN-Dateien einlesen (gestreamt); fortschritt(n) wird zwischendurch gerufen. */
export async function pgnEinlesen(dateien: File[], fortschritt?: (n: number) => void): Promise<Partie[]> {
  const out: Partie[] = [];
  const parser = new PgnParser((g, err) => {
    if (err || out.length >= MAX_PARTIEN) return;
    const p = partieAus(g);
    if (p) out.push(p);
  });
  for (const f of dateien) {
    const reader = f.stream().pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parser.parse(value, { stream: true });
      fortschritt?.(out.length);
      if (out.length >= MAX_PARTIEN) break;
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  parser.parse('');
  return out;
}

export async function anlegen(name: string, partien: Partie[], labels: string[] = []): Promise<DbMeta> {
  await laden();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await set(DATEN(id), partien);
  const m: DbMeta = { id, name, labels, n: partien.length, zeit: Date.now() };
  edb.liste = [...edb.liste, m];
  await listeSpeichern();
  return m;
}

export async function hinzufuegen(id: string, partien: Partie[]) {
  const alt = (await get<Partie[]>(DATEN(id))) ?? [];
  const neu = alt.concat(partien).slice(0, MAX_PARTIEN);
  await set(DATEN(id), neu);
  edb.liste = edb.liste.map((d) => (d.id === id ? { ...d, n: neu.length, zeit: Date.now() } : d));
  cache.delete(id);
  await listeSpeichern();
}

export async function aendern(id: string, teil: Partial<Pick<DbMeta, 'name' | 'labels'>>) {
  edb.liste = edb.liste.map((d) => (d.id === id ? { ...d, ...teil } : d));
  await listeSpeichern();
}

export async function loeschen(id: string) {
  await del(DATEN(id));
  cache.delete(id);
  edb.liste = edb.liste.filter((d) => d.id !== id);
  await listeSpeichern();
}

export async function alsPgn(id: string): Promise<string> {
  const ps = (await get<Partie[]>(DATEN(id))) ?? [];
  const erg = ['*', '1-0', '1/2-1/2', '0-1'];
  return ps
    .map(([w, b, we, be, r, d, ev, mv]) => {
      const h = [`[Event "${ev}"]`, `[Date "${d}"]`, `[White "${w}"]`, `[Black "${b}"]`, `[Result "${erg[r]}"]`];
      if (we) h.push(`[WhiteElo "${we}"]`);
      if (be) h.push(`[BlackElo "${be}"]`);
      const z = mv.split(' ').map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ');
      return `${h.join('\n')}\n\n${z} ${erg[r]}\n`;
    })
    .join('\n');
}

// ------------------------------------------------------------------ Index je Datenbank (im Speicher)

/** je Stellung (EPD) je Zug: [n, 1-0, ½, 0-1, san, Partien-Nummern (bis 30)] */
type Eintrag = [number, number, number, number, string, number[]];
interface Index {
  partien: Partie[];
  pos: Map<string, Map<string, Eintrag>>;
}
const cache = new Map<string, Promise<Index>>();
const epdVon = (p: Position) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');

async function indexVon(id: string): Promise<Index> {
  let c = cache.get(id);
  if (!c) {
    c = (async () => {
      const partien = (await get<Partie[]>(DATEN(id))) ?? [];
      const pos = new Map<string, Map<string, Eintrag>>();
      for (let i = 0; i < partien.length; i++) {
        const [, , , , r, , , mv] = partien[i];
        const p = Chess.default();
        let ply = 0;
        for (const tok of mv.split(' ')) {
          if (ply >= MAX_PLY) break;
          const m = parseSan(p, tok);
          if (!m) break;
          const k = epdVon(p);
          let z = pos.get(k);
          if (!z) pos.set(k, (z = new Map()));
          const u = makeUci(m);
          let e = z.get(u);
          if (!e) z.set(u, (e = [0, 0, 0, 0, tok, []]));
          e[0]++;
          if (r) e[r as 1 | 2 | 3]++;
          if (e[5].length < 30) e[5].push(i);
          p.play(m);
          ply++;
        }
        if (i % 2000 === 1999) await new Promise((res) => setTimeout(res, 0));
      }
      return { partien, pos };
    })();
    cache.set(id, c);
  }
  return c;
}

export interface DbPartie {
  db: string;
  nr: number;
  weiss: string;
  schwarz: string;
  we: number;
  be: number;
  ergebnis: string;
  datum: string;
  ereignis: string;
  zuege: string[];
}

/** Züge und Partien der Auswahl an dieser Stellung, im Format der Lichess-Datenbank. */
export async function zuegeAn(pos: Position, auswahl: string): Promise<(ExplorerResult & { partien: DbPartie[] }) | null> {
  await laden();
  const ids = idsDerAuswahl(auswahl);
  if (!ids.length) return null;
  const k = epdVon(pos);
  const sum = new Map<string, { san: string; white: number; draws: number; black: number; n: number }>();
  const partien: DbPartie[] = [];
  const erg = ['*', '1-0', '½-½', '0-1'];
  for (const id of ids) {
    const ix = await indexVon(id);
    const z = ix.pos.get(k);
    if (!z) continue;
    for (const [u, [n, w, d, b, san, nrn]] of z) {
      const s = sum.get(u) ?? { san, white: 0, draws: 0, black: 0, n: 0 };
      s.white += w;
      s.draws += d;
      s.black += b;
      s.n += n;
      sum.set(u, s);
      for (const nr of nrn) {
        if (partien.length >= 60) break;
        const [we_, sc, wel, bel, r, dat, ev, mv] = ix.partien[nr];
        partien.push({ db: id, nr, weiss: we_, schwarz: sc, we: wel, be: bel, ergebnis: erg[r], datum: dat, ereignis: ev, zuege: mv.split(' ') });
      }
    }
  }
  const moves = [...sum.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .map(([uci, s]) => ({ uci, san: s.san, white: s.white, draws: s.draws, black: s.black }));
  const t = (key: 'white' | 'draws' | 'black') => moves.reduce((a, m) => a + m[key], 0);
  // neueste zuerst, höchstens 15 Partien zeigen
  partien.sort((a, b) => b.datum.localeCompare(a.datum));
  return { white: t('white'), draws: t('draws'), black: t('black'), moves, partien: partien.slice(0, 15) } as ExplorerResult & { partien: DbPartie[] };
}

/** UCI-Züge einer Partie (für „im Analysebrett öffnen“) */
export function ucisVon(sans: string[]): string[] {
  const p = Chess.default();
  const out: string[] = [];
  for (const s of sans) {
    const m = parseSan(p, s);
    if (!m) break;
    out.push(makeUci(m));
    p.play(m);
  }
  return out;
}

/** alle Partien einer Datenbank (für die Stellungssuche) */
export async function partienVon(id: string): Promise<Partie[]> {
  return (await get<Partie[]>(DATEN(id))) ?? [];
}
