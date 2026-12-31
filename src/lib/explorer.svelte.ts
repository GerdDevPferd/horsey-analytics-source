// Lichess-Datenbank (Opening Explorer). Seit 2025 nur mit Lichess-Anmeldung.
import { t } from './i18n.svelte';
import { holen } from './netz';
import { lichess, lichessBereit } from './lichess.svelte';
import { get, set } from './db';
import { schlaf } from './takt.svelte';
import { log } from './log.svelte';
import * as TK from './lichessTakt';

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

// Leon 20.12./22.12.: Alle Datenbank-Abfragen der App (auch Prognose und Musterpartien) laufen nacheinander durch EINE
// Schlange. Wie viele je Minute hinausgehen, regelt lichessTakt.ts; das Brett kommt vor den Läufen im Hintergrund.
const LS_TAKT = 'lichess-takt';
let taktHier = TK.taktNeu();
function takt(): TK.Takt {
  try {
    const v = JSON.parse(localStorage.getItem(LS_TAKT) ?? 'null') as TK.Takt | null;
    if (v && Array.isArray(v.zeiten) && v.grenze > 0) return v;
  } catch { /* dann nur für dieses Fenster */ }
  return taktHier;
}
function taktMerken(t: TK.Takt) {
  taktHier = t;
  try {
    localStorage.setItem(LS_TAKT, JSON.stringify(t));
  } catch { /* egal */ }
}

export interface AbfrageOptionen {
  /** Lauf im Hintergrund: hinter dem, was gerade am Brett gebraucht wird */
  hintergrund?: boolean;
  /** true = nicht mehr gebraucht; die Abfrage endet mit AbortError */
  abbruch?: () => boolean;
}
interface Auftrag {
  o: AbfrageOptionen;
  los: () => Promise<void>;
  weg: () => void;
}
let schlange: Auftrag[] = [];
let pumpt = false;
let unterwegs = 0;
/** Lichess-Abfragen in der Schlange und ob gerade gewartet wird (Generator: Stockfish nutzt die Wartezeit) */
export const lichessStau = () => {
  const jetzt = Date.now();
  return { wartend: schlange.length + unterwegs, pause: TK.warten(takt(), jetzt, false) > 2000 };
};
/** Ist noch mindestens die halbe Minute an Abfragen frei? (Fehlerquoten halten sich zurück) */
export const datenbankFrei = () => {
  const jetzt = Date.now();
  const t = takt();
  return t.pauseBis <= jetzt && t.zeiten.filter((z) => z > jetzt - TK.FENSTER).length < t.grenze / 2;
};
async function pumpe() {
  if (pumpt) return;
  pumpt = true;
  try {
    while (schlange.length) {
      const weg = schlange.filter((a) => a.o.abbruch?.());
      if (weg.length) {
        schlange = schlange.filter((a) => !weg.includes(a));
        for (const a of weg) a.weg();
        continue;
      }
      const a = schlange.find((x) => !x.o.hintergrund) ?? schlange[0];
      const w = TK.warten(takt(), Date.now(), !a.o.hintergrund);
      if (w > 0) {
        // in kleinen Schritten: Abbrechen und eine Abfrage vom Brett sollen nicht warten
        await schlaf(Math.min(w, 250));
        continue;
      }
      schlange = schlange.filter((x) => x !== a);
      unterwegs = 1;
      await a.los();
      unterwegs = 0;
    }
  } finally {
    unterwegs = 0;
    pumpt = false;
  }
}
function inSchlange<T>(f: () => Promise<T>, o: AbfrageOptionen): Promise<T> {
  return new Promise<T>((ok, nein) => {
    schlange.push({ o, los: () => f().then(ok, nein), weg: () => nein(new DOMException('abgebrochen', 'AbortError')) });
    void pumpe();
  });
}

/** Eine Abfrage an explorer.lichess.ovh (mit Anmeldung, in der Schlange). vorher: Treffer aus dem Zwischenspeicher */
export async function datenbankAbfrage<T>(url: string, o: AbfrageOptionen = {}, vorher?: () => Promise<T | null>): Promise<T> {
  if (!lichess.token) await Promise.race([lichessBereit, new Promise((r) => setTimeout(r, 5000))]);
  if (!lichess.token) throw new NeedsLogin();
  return inSchlange(async () => {
    // in der Schlange noch einmal nachsehen: eine andere Stelle kann dieselbe Stellung inzwischen geholt haben
    const da = await vorher?.();
    if (da) return da;
    taktMerken(TK.gefragt(takt(), Date.now()));
    const res = await TK.einzeln(() => fetch(url, { headers: { Authorization: `Bearer ${lichess.token}` }, signal: AbortSignal.timeout(20000) }));
    if (res.status === 401) throw new NeedsLogin();
    if (res.status === 429) {
      taktMerken(TK.gebremst(takt(), Date.now()));
      log(`Lichess-Datenbank: zu viele Anfragen, eine Minute Pause, danach höchstens ${takt().grenze} je Minute`);
      throw new RateLimited('Lichess: zu viele Anfragen, bitte kurz warten');
    }
    if (!res.ok) throw new Error(t('gm.antwortFehler', { p: 'Lichess', n: res.status }));
    return (await res.json()) as T;
  }, o);
}

export async function explore(fen: string, filter?: Filter, o: AbfrageOptionen = {}): Promise<ExplorerResult> {
  const url = urlOf(fen, filter);
  const known = await peek(fen, filter);
  if (known) return known;
  const data = await datenbankAbfrage<ExplorerResult>(url, o, () => peek(fen, filter));
  if (!cache.has(url)) {
    cache.set(url, data);
    set('ex|' + url, { t: Date.now(), r: data });
  }
  return data;
}

/** Endet beim Abbrechen gleich, auch wenn die Antwort noch aussteht (oder nie kommt) */
function bisAbbruch<T>(p: Promise<T>, abbruch: () => boolean): Promise<T> {
  return new Promise<T>((ok, nein) => {
    const iv = setInterval(() => abbruch() && nein(new DOMException('abgebrochen', 'AbortError')), 200);
    void p.then(ok, nein).finally(() => clearInterval(iv));
  });
}

/** Für Läufe im Hintergrund: wartet eine Bremse von Lichess ab und fragt dann weiter. null = abgebrochen */
export async function abwarten<T>(f: (o: AbfrageOptionen) => Promise<T>, abbruch: () => boolean, bremse?: (an: boolean) => void): Promise<T | null> {
  let zeitlimit = 0;
  while (!abbruch()) {
    try {
      return await bisAbbruch(f({ hintergrund: true, abbruch }), abbruch);
    } catch (e) {
      if ((e as Error)?.name === 'AbortError' && abbruch()) return null;
      if ((e as Error)?.name === 'TimeoutError' && ++zeitlimit < 3) continue;
      if (!(e instanceof RateLimited)) throw e;
      bremse?.(true);
      while (takt().pauseBis > Date.now() && !abbruch()) await schlaf(500);
      bremse?.(false);
    }
  }
  return null;
}
export const exploreWarten = (fen: string, filter: Filter | undefined, abbruch: () => boolean, bremse?: (an: boolean) => void) =>
  abwarten((o) => explore(fen, filter, o), abbruch, bremse);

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
  const params = new URLSearchParams({ fen, moves: '0', topGames: '15' });
  const d = await datenbankAbfrage<{ topGames?: { id: string; uci: string; winner: string | null; white: { name: string; rating?: number }; black: { name: string; rating?: number }; year?: number }[] }>(`https://explorer.lichess.ovh/masters?${params}`);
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
  const res = await holen(`https://explorer.lichess.ovh/masters/pgn/${encodeURIComponent(id)}`, { headers: lichess.token ? { Authorization: `Bearer ${lichess.token}` } : {} }, 'Lichess');
  if (!res.ok) throw new Error(t('gm.antwortFehler', { p: 'Lichess', n: res.status }));
  const pgn = await res.text();
  const h = (k: string) => pgn.match(new RegExp(`\\[${k} "([^"]*)"\\]`))?.[1] ?? '?';
  return { pgn, name: `${h('White')} – ${h('Black')}, ${h('Date').slice(0, 4)}` };
}
