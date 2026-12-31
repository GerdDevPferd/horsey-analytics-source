// Woodpecker-Methode (Leon 19./20.12.): eine feste Aufgabensammlung immer wieder komplett lösen, jeder Durchgang
// (Zyklus) schneller als der vorige – Ziel jeweils etwa die halbe Zeit. Sammlungen nach Thema und Stufe liegen in
// public/puzzles (aus der Lichess-Puzzle-Datenbank, CC0, scripts/woodpecker_sammlungen.py); eigene lassen sich aus
// einer Lichess-Puzzle-CSV importieren.
import { holen } from './netz';
import { get, set } from './db';

/** [PuzzleId, FEN (vor dem Gegnerzug), Züge UCI (erster = Gegnerzug), Wertung, Themen] */
export type Puzzle = [string, string, string, number, string];
export interface SammlungInfo {
  id: string;
  thema: string;
  stufe: 'leicht' | 'mittel' | 'schwer' | 'eigen';
  n: number;
  von: number;
  bis: number;
  /** eigene Sammlung: Name */
  titel?: string;
}
export interface Zyklus {
  start: number;
  ende?: number;
  /** nächste Aufgabe (Index) */
  pos: number;
  /** aktive Lösezeit in Sekunden */
  sek: number;
  ok: number;
  falsch: number;
  /** falsch gelöste Aufgaben (IDs) */
  fehler: string[];
}
export interface WpDaten {
  stand: Record<string, { zyklen: Zyklus[] }>;
  eigene: Record<string, { titel: string; p: Puzzle[] }>;
  zuletzt?: string;
  zeit: number;
}

const KEY = 'woodpecker';
export const wp = $state<{ d: WpDaten; geladen: boolean; index: SammlungInfo[] }>({
  d: { stand: {}, eigene: {}, zeit: 0 },
  geladen: false,
  index: [],
});

let laden: Promise<void> | null = null;
export function wpLaden(): Promise<void> {
  laden ??= (async () => {
    const [d, idx] = await Promise.all([
      get<WpDaten>(KEY),
      fetch(`${import.meta.env.BASE_URL}puzzles/index.json`)
        .then((r) => (r.ok ? r.json() : { sammlungen: [] }))
        .catch(() => ({ sammlungen: [] })) as Promise<{ sammlungen: SammlungInfo[] }>,
    ]);
    if (d) wp.d = { stand: d.stand ?? {}, eigene: d.eigene ?? {}, zuletzt: d.zuletzt, zeit: d.zeit ?? 0 };
    wp.index = idx.sammlungen;
    wp.geladen = true;
  })();
  return laden;
}

let speichernTimer: ReturnType<typeof setTimeout> | null = null;
export function wpSpeichern(sofort = false) {
  wp.d.zeit = Date.now();
  if (speichernTimer) clearTimeout(speichernTimer);
  const los = () => set(KEY, JSON.parse(JSON.stringify(wp.d))).catch(() => {});
  if (sofort) los();
  else speichernTimer = setTimeout(los, 1500);
}

/** alle Sammlungen: mitgelieferte + eigene */
export function alleSammlungen(): SammlungInfo[] {
  const eigene: SammlungInfo[] = Object.entries(wp.d.eigene).map(([id, s]) => {
    const r = s.p.map((p) => p[3]).filter((x) => x > 0);
    return { id, thema: 'eigen', stufe: 'eigen', n: s.p.length, von: r.length ? Math.min(...r) : 0, bis: r.length ? Math.max(...r) : 0, titel: s.titel };
  });
  return [...wp.index, ...eigene];
}

const cache = new Map<string, Puzzle[]>();
export async function sammlungLaden(id: string): Promise<Puzzle[]> {
  if (wp.d.eigene[id]) return wp.d.eigene[id].p;
  const c = cache.get(id);
  if (c) return c;
  const r = await holen(`${import.meta.env.BASE_URL}puzzles/${id}.json`);
  if (!r.ok) throw new Error(`${r.status}`);
  const p = ((await r.json()) as { p: Puzzle[] }).p;
  cache.set(id, p);
  return p;
}

export function zyklen(id: string): Zyklus[] {
  return wp.d.stand[id]?.zyklen ?? [];
}
export function aktuellerZyklus(id: string, n: number): Zyklus | null {
  const z = zyklen(id);
  const letzter = z[z.length - 1];
  return letzter && !letzter.ende && letzter.pos < n ? letzter : null;
}
export function neuerZyklus(id: string): Zyklus {
  const z: Zyklus = { start: Date.now(), pos: 0, sek: 0, ok: 0, falsch: 0, fehler: [] };
  (wp.d.stand[id] ??= { zyklen: [] }).zyklen.push(z);
  wpSpeichern(true);
  return z;
}
export function fortschrittZuruecksetzen(id: string) {
  delete wp.d.stand[id];
  wpSpeichern(true);
}
export function eigeneLoeschen(id: string) {
  delete wp.d.eigene[id];
  delete wp.d.stand[id];
  wpSpeichern(true);
}

/**
 * Lichess-Puzzle-CSV (PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags),
 * mit oder ohne Kopfzeile. Gibt die Zahl der gelesenen Aufgaben zurück.
 */
export function csvLesen(text: string): Puzzle[] {
  const out: Puzzle[] = [];
  for (const zeile of text.split(/\r?\n/)) {
    const f = zeile.split(',');
    if (f.length < 3 || f[0] === 'PuzzleId') continue;
    const [id, fen, zuege, rating, , , , themen] = f;
    if (!fen?.includes('/') || !zuege?.trim()) continue;
    out.push([id, fen, zuege.trim(), +rating || 0, (themen ?? '').trim()]);
  }
  return out;
}
export function eigeneAnlegen(titel: string, p: Puzzle[]): string {
  const id = 'eigen-' + Math.random().toString(36).slice(2, 9);
  wp.d.eigene[id] = { titel, p };
  wpSpeichern(true);
  return id;
}

export const dauer = (sek: number) => {
  const h = Math.floor(sek / 3600);
  const m = Math.floor((sek % 3600) / 60);
  const s = Math.floor(sek % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
