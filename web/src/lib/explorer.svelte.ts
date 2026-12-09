// Lichess-Datenbank (Opening Explorer). Seit 2025 nur mit Lichess-Anmeldung.
import { lichess } from './lichess.svelte';
import { get, set } from './db';

export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating?: number;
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
const STORE_DAYS = 30;

type Filter = { db?: 'lichess' | 'masters'; speeds: string[]; ratings: number[] };

function urlOf(fen: string, filter?: Filter): string {
  const f = { db: 'lichess' as 'lichess' | 'masters', ...(filter ?? explorerFilter) };
  const params = new URLSearchParams({ variant: 'standard', fen, moves: '20', topGames: '0', recentGames: '0' });
  if (f.db === 'lichess') {
    params.set('speeds', f.speeds.join(','));
    params.set('ratings', f.ratings.join(','));
  }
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

export async function explore(fen: string, filter?: Filter): Promise<ExplorerResult> {
  const url = urlOf(fen, filter);
  const known = await peek(fen, filter);
  if (known) return known;
  if (!lichess.token) throw new NeedsLogin();
  const res = await fetch(url, { headers: { Authorization: `Bearer ${lichess.token}` } });
  if (res.status === 401) throw new NeedsLogin();
  if (res.status === 429) throw new RateLimited('Lichess: zu viele Anfragen, bitte kurz warten');
  if (!res.ok) throw new Error(`Lichess: ${res.status}`);
  const data = (await res.json()) as ExplorerResult;
  cache.set(url, data);
  set('ex|' + url, { t: Date.now(), r: data });
  return data;
}
