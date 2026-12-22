// Lichess-Datenbank (Opening Explorer). Seit 2025 nur mit Lichess-Anmeldung.
import { lichess, lichessBereit } from './lichess.svelte';
import { get, set } from './db';
import { schlaf } from './takt.svelte';

export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating?: number;
  /** nur „Meine Partien“: Leistungs-Elo, Ø Gegner-Rating, zuletzt gespielt (ms) */
  perf?: number;
  gegnerSchnitt?: number;
  zuletzt?: number;
}
export interface ExplorerResult {
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  opening?: { eco: string; name: string } | null;
}

export const SPEEDS = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence'] as const;
export const RATINGS = [1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500] as const;

export const explorerFilter = $state({
  db: 'lichess' as 'lichess' | 'masters',
  speeds: ['blitz', 'rapid', 'classical'] as string[],
  ratings: [1600, 1800, 2000, 2200, 2500] as number[],
});

export async function loadExplorerFilter() {
  const f = await get<typeof explorerFilter>('explorer-filter');
  if (f) Object.assign(explorerFilter, f);
}

export function saveExplorerFilter() {
  set('explorer-filter', $state.snapshot(explorerFilter));
}

const cache = new Map<string, ExplorerResult>();

export class NeedsLogin extends Error {}
export class RateLimited extends Error {}

// Antworten bleiben auch über einen Neustart (Vorausschau und Prognose fragen sonst Tausende Stellungen neu ab).
const STORE_DAYS = 180; // Leon 20.12.: Zahlen sollen nicht nach einem Monat wieder fehlen

export type Filter = { db?: 'lichess' | 'masters'; speeds: string[]; ratings: number[]; von?: string; bis?: string };

function urlOf(fen: string, filter?: Filter): string {
  const f: Filter = { db: 'lichess', ...(filter ?? explorerFilter) };
  const params = new URLSearchParams({ variant: 'standard', fen, moves: '20', topGames: '0', recentGames: '0' });
  if (f.db === 'lichess') {
    params.set('speeds', f.speeds.join(','));
    params.set('ratings', f.ratings.join(','));
  }
  // Zeitraum (Statistik-Grundlage des Repertoire-Builders): Lichess nach Monat, Meister nur nach Jahr
  if (f.von) params.set('since', f.db === 'masters' ? f.von.slice(0, 4) : f.von);
  if (f.bis) params.set('until', f.db === 'masters' ? f.bis.slice(0, 4) : f.bis);
  return `https://explorer.lichess.ovh/${f.db}?${params}`;
}

/** Nur aus dem Zwischenspeicher (holt nichts von Lichess). */
export async function peek(fen: string, filter?: Filter): Promise<ExplorerResult | null> {
  const url = urlOf(fen, filter);
  const hit = cache.get(url);
  if (hit) return hit;
  const stored = await get<{ t: number; r: ExplorerResult }>('ex|' + url);
  if (stored && Date.now() - stored.t < STORE_DAYS * 86400000) {
    cache.set(url, stored.r);
    return stored.r;
  }
  return null;
}

// Leon 20.12.: „Lichess bremst immer noch oft“. Alle Datenbank-Abfragen laufen darum nacheinander durch EINE
// Schlange mit Mindestabstand; nach einer Bremse (429) pausieren alle eine Minute und fragen danach
// 10 Minuten lang langsamer (Lichess: bei 429 eine volle Minute warten).
let kette: Promise<unknown> = Promise.resolve();
let letzte = 0;
let pauseBis = 0;
let langsamBis = 0;
const ABSTAND_MS = 150;
const ABSTAND_LANGSAM_MS = 1000;
let wartend = 0;
/** Lichess-Abfragen in der Schlange und ob Lichess gerade gebremst hat (Generator: Stockfish nutzt die Wartezeit) */
export const lichessStau = () => ({ wartend, pause: pauseBis > Date.now() });
function inSchlange<T>(f: () => Promise<T>): Promise<T> {
  wartend++;
  const p = kette.then(async () => {
    const jetzt = Date.now();
    const abstand = jetzt < langsamBis ? ABSTAND_LANGSAM_MS : ABSTAND_MS;
    const frei = Math.max(pauseBis, letzte + abstand);
    if (frei > jetzt) await schlaf(frei - jetzt);
    letzte = Date.now();
    return f();
  });
  kette = p.catch(() => {}).finally(() => wartend--);
  return p;
}
/** Lichess hat gebremst: alle Abfragen warten. */
function gebremst() {
  pauseBis = Date.now() + 60000;
  langsamBis = Date.now() + 10 * 60000;
}

export async function explore(fen: string, filter?: Filter): Promise<ExplorerResult> {
  const url = urlOf(fen, filter);
  const known = await peek(fen, filter);
  if (known) return known;
  if (!lichess.token) await Promise.race([lichessBereit, new Promise((r) => setTimeout(r, 5000))]);
  if (!lichess.token) throw new NeedsLogin();
  // in der Schlange noch einmal nachsehen: eine andere Stelle kann dieselbe Stellung inzwischen geholt haben
  const res = await inSchlange(async () => ((await peek(fen, filter)) ? null : fetch(url, { headers: { Authorization: `Bearer ${lichess.token}` } })));
  if (!res) return (await peek(fen, filter))!;
  if (res.status === 401) throw new NeedsLogin();
  if (res.status === 429) {
    gebremst();
    throw new RateLimited('Lichess: zu viele Anfragen, bitte kurz warten');
  }
  if (!res.ok) throw new Error(`Lichess: ${res.status}`);
  const data = (await res.json()) as ExplorerResult;
  cache.set(url, data);
  set('ex|' + url, { t: Date.now(), r: data });
  return data;
}

// ---- Musterpartien (wie ed_muster im alten Programm): die bekanntesten Meisterpartien durch die Stellung
export interface MasterGame {
  id: string;
  zug: string;
  w: string;
  we: number | '';
  b: string;
  be: number | '';
  jahr: number | '';
  erg: string;
}
const masterCache = new Map<string, MasterGame[]>();

export async function masterGames(fen: string, sanOf: (uci: string) => string): Promise<MasterGame[]> {
  const key = fen.split(' ').slice(0, 4).join(' ');
  const hit = masterCache.get(key);
  if (hit) return hit;
  if (!lichess.token) throw new NeedsLogin();
  const params = new URLSearchParams({ fen, moves: '0', topGames: '15' });
  const res = await fetch(`https://explorer.lichess.ovh/masters?${params}`, { headers: { Authorization: `Bearer ${lichess.token}` } });
  if (res.status === 401) throw new NeedsLogin();
  if (!res.ok) throw new Error(`Lichess-Meisterdatenbank: HTTP ${res.status}`);
  const d = (await res.json()) as { topGames?: { id: string; uci: string; winner: string | null; white: { name: string; rating?: number }; black: { name: string; rating?: number }; year?: number }[] };
  const out: MasterGame[] = (d.topGames ?? []).map((g): MasterGame => ({
    id: g.id,
    zug: (() => { try { return sanOf(g.uci); } catch { return ''; } })(),
    w: g.white?.name ?? '?',
    we: g.white?.rating ?? ('' as const),
    b: g.black?.name ?? '?',
    be: g.black?.rating ?? ('' as const),
    jahr: g.year ?? ('' as const),
    erg: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½',
  }));
  masterCache.set(key, out);
  return out;
}

/** Züge einer Meisterpartie (UCI) und ihr Name „Weiß – Schwarz, Jahr“. */
export async function masterPgn(id: string): Promise<{ pgn: string; name: string }> {
  const res = await fetch(`https://explorer.lichess.ovh/masters/pgn/${encodeURIComponent(id)}`, { headers: lichess.token ? { Authorization: `Bearer ${lichess.token}` } : {} });
  if (!res.ok) throw new Error(`Partie nicht geladen (HTTP ${res.status})`);
  const pgn = await res.text();
  const h = (k: string) => pgn.match(new RegExp(`\\[${k} "([^"]*)"\\]`))?.[1] ?? '?';
  return { pgn, name: `${h('White')} – ${h('Black')}, ${h('Date').slice(0, 4)}` };
}
