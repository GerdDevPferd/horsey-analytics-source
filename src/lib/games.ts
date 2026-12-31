// Partien-Check: eigene Partien von Lichess und Chess.com laden, speichern und mit dem Repertoire abgleichen.
// Abgleich wie im alten Programm (pruefe_partie): der Partie folgen, solange jeder Zug im Repertoire steht.
//   ende        – Repertoire zu Ende (oder Partie endete im Repertoire)
//   abweichung  – du hast einen anderen Zug gespielt als im Repertoire
//   neuerung    – der Gegner hat einen Zug gespielt, den dein Repertoire nicht kennt
//   nicht_im_rep – Startstellung nicht im Repertoire (z. B. Farbe ohne Repertoire)
import { holen, NetzFehler } from './netz';
import { schlaf } from './takt.svelte';
import type { Ladestand } from './ladestand';
import type { Meta } from './analysis';
import { opt } from './options.svelte';
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { parsePgn, parseComment, emptyHeaders, type ChildNode, type Node, type PgnNodeData } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { aendern, get } from './db';
import { bestandZusammen } from './zusammen';
import { epd, fromFen } from './stellung';
import { wegDer } from './weg';
import { t } from './i18n.svelte';
import type { LoadedRep } from './repertoires';

export type Color = 'white' | 'black';
export type Status = 'ende' | 'abweichung' | 'neuerung' | 'nicht_im_rep';

export interface CheckResult {
  status: Status;
  /** Halbzüge, die im Repertoire gespielt wurden */
  halbzuege: number;
  gespielt?: string;
  erwartet?: string[];
  epd?: string;
  linie?: string;
}

export interface GameEntry {
  id: string;
  link: string;
  zeit_ms: number;
  farbe: Color;
  gegner: string;
  gegnerElo?: number;
  eigeneElo?: number;
  /** "1-0" | "0-1" | "1/2-1/2" | "*" */
  ergebnis: string;
  tempo: string;
  rated?: boolean;
  /** eigen = selbst hinzugefügt (Turnierpartie, PGN oder von Hand) */
  plattform: 'lichess' | 'chesscom' | 'eigen';
  /** Partiedaten einer selbst hinzugefügten Partie */
  meta?: Meta;
  /** Partiedaten zuletzt geändert (ms), für den Abgleich */
  geaendert?: number;
  /** Konto, mit dem die Partie geladen wurde („li:name“ / „cc:name“, klein); fehlt = erstes Konto der Plattform (alte Daten) */
  konto?: string;
  /** Züge in SAN, durch Leerzeichen getrennt */
  moves: string;
  opening?: string;
  /** Name aus der Lichess-Eröffnungsliste bestimmt (Chess.com-Partien, wie eroeffnung_bestimmen) */
  opTab?: boolean;
  /** Bewertung je Halbzug aus Sicht von Weiß in Centipawns, gekappt auf ±1000 (Matt = ±1000), soweit Lichess analysiert hat.
   *  undefined = noch nicht nachgefragt, null = Lichess hat keine Analyse */
  evals?: (number | null)[] | null;
  /** Halbzug, ab dem laut Lichess das Mittelspiel beginnt (Messpunkt „Ende der Eröffnung“) */
  mittel?: number | null;
  /** eigene Stockfish-Bewertung (Sicht von Weiß, cp) je Halbzug, wo Lichess nicht analysiert hat */
  evals_lokal?: Record<number, number>;
  /** Bedenkzeit wie im PGN-Kopf „TimeControl“ (z. B. "180+2", Fernschach "-") */
  tc?: string;
  /** echte Spieldauer in Sekunden laut Lichess (createdAt bis lastMoveAt) */
  dauer?: number;
  /** Restzeit in ganzen Sekunden nach jedem Halbzug (Auswertung › Zeit).
   *  undefined = noch nicht nachgefragt, null = die Partie hat keine Uhrzeiten */
  uhr?: (number | null)[] | null;
  /** durch Zeitüberschreitung entschieden (Sieg oder Niederlage) */
  aufZeit?: boolean;
  check?: CheckResult;
  neu?: boolean;
  /** Status hat sich beim letzten Lauf geändert: vorheriger Status */
  vorher?: Status;
}

export interface RunInfo {
  zeit: number;
  neu: number;
  geprueft?: number;
  geaendert?: number;
}

/** Vermerk über eine gelöschte (weg) oder zurückgeholte Partie */
export interface Grab {
  z: number;
  weg: boolean;
  g?: GameEntry;
}

export interface GamesData {
  geloescht?: Record<string, Grab>;
  partien: Record<string, GameEntry>;
  letzte_partie_ms: number;
  letzte_cc_ms: number;
  zuletzt_geladen?: number;
  /** je Konto („li:name“ / „cc:name“): welcher Zeitraum lückenlos geladen ist */
  staende?: Record<string, Ladestand>;
  /** je weiteres Konto (Profile, Leons Liste 26): letzte geladene Partie */
  letzte_je?: Record<string, number>;
  lauf?: RunInfo;
}

/** wie BEWERTUNG_KAPPE im alten Programm: Matt und Ausreißer auf ±10 Bauern */
export const KAPPE = 1000;
export const clampCp = (cp: number) => Math.max(-KAPPE, Math.min(KAPPE, cp));
export const TEMPO = 'bullet,blitz,rapid,classical,correspondence';

function evalCurve(analysis?: { eval?: number; mate?: number }[]): (number | null)[] | null {
  if (!analysis?.length) return null;
  return analysis.map((a) => (a.eval !== undefined ? clampCp(a.eval) : a.mate !== undefined ? (a.mate > 0 ? KAPPE : -KAPPE) : null));
}

export const FIRST_RUN = 100;

export async function loadGames(): Promise<GamesData> {
  return (await get<GamesData>('games')) ?? { partien: {}, letzte_partie_ms: 0, letzte_cc_ms: 0 };
}

/** Speichert und behält, was ein anderes Fenster oder der Abgleich inzwischen eingetragen hat. Partien, die hier noch
 *  fehlen, kommen in d dazu, anderswo gelöschte fallen weg; vorhandene Objekte bleiben dieselben. */
export async function saveGames(d: GamesData) {
  let neu = d;
  await aendern<GamesData>('games', (alt) => (neu = alt ? (bestandZusammen(d as never, alt as never)[0] as unknown as GamesData) : d));
  if (neu === d) return;
  for (const id of Object.keys(neu.partien)) d.partien[id] ??= neu.partien[id];
  for (const id of Object.keys(d.partien)) if (!neu.partien[id]) delete d.partien[id];
  if (neu.geloescht) d.geloescht = neu.geloescht;
}

/** Bewertungen je Partie und Halbzug eintragen; vorhandene bleiben. Das Objekt wird ersetzt, nicht verändert: Daran
 *  erkennen die Auswertungen, dass eine Partie neu zu rechnen ist. */
export function bewertungenEintragen(d: GamesData, neu: Record<string, Record<number, number>>): GamesData {
  for (const [id, w] of Object.entries(neu)) {
    const g = d.partien[id];
    if (g) g.evals_lokal = { ...w, ...g.evals_lokal };
  }
  return d;
}
/** nur die Bewertungen in den gespeicherten Bestand schreiben, alles andere bleibt, wie es dort steht */
export const bewertungenSpeichern = (neu: Record<string, Record<number, number>>) => aendern<GamesData>('games', (d) => d && bewertungenEintragen(d, neu));

/** Selbst gerechnete Werte wie eine Lichess-Analyse mitgeben: Suchen nach Taktiken, Endspielen und verschenkten Vorteilen
 *  bewerten dann nicht alles noch einmal. Fehlen Werte (außer dem der Schlussstellung), bleibt die Partie, wie sie ist. */
export function mitWerten(g: GameEntry): GameEntry {
  if (g.evals?.length || !g.evals_lokal) return g;
  const n = g.moves.split(' ').filter(Boolean).length;
  const evals: number[] = [];
  for (let ply = 1; ply <= n; ply++) {
    const w = g.evals_lokal[ply];
    if (w !== undefined) evals.push(w);
    else if (ply < n) return g;
  }
  return n > 1 ? { ...g, evals } : g;
}

/** Eigenes Ergebnis: S (Sieg), R (Remis), N (Niederlage) oder '' */
export function ownResult(g: GameEntry): 'S' | 'R' | 'N' | '' {
  if (g.ergebnis === '1/2-1/2') return 'R';
  if (g.ergebnis === '1-0') return g.farbe === 'white' ? 'S' : 'N';
  if (g.ergebnis === '0-1') return g.farbe === 'black' ? 'S' : 'N';
  return '';
}

// ------------------------------------------------------------------ Laden

/** So lange darf Lichess beim Verschicken von Partien stumm sein (sucht erst, schickt dann stückweise) */
export const STROM_MS = 45_000;

/** Bleibt Chess.com so viele Monate hintereinander ganz stumm, die übrigen nicht mehr fragen */
export const STUMM_MAX = 3;

/** Monatsarchiv von Chess.com; null = beim Laden abgerissen */
export async function monatLesen(r: Response): Promise<{ games?: unknown[] } | null> {
  try {
    return await r.json();
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    console.warn(`Chess.com: ${(e as Error).message}`);
    return null;
  }
}

export async function* ndjson(res: Response): AsyncGenerator<Record<string, unknown>> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line) yield JSON.parse(line);
    }
    if (done) break;
  }
  if (buf.trim()) yield JSON.parse(buf);
}

const SPEED: Record<string, string> = {
  ultraBullet: 'UltraBullet',
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Correspondence',
};

interface LichessGame {
  id: string;
  rated: boolean;
  variant: string;
  speed: string;
  createdAt: number;
  lastMoveAt?: number;
  clock?: { initial: number; increment: number };
  status: string;
  winner?: Color;
  initialFen?: string;
  players: Record<Color, { user?: { name: string }; rating?: number; aiLevel?: number }>;
  opening?: { eco: string; name: string };
  moves: string;
  analysis?: { eval?: number; mate?: number }[];
  division?: { middle?: number; end?: number };
  /** Restzeit in Hundertstelsekunden nach jedem Halbzug */
  clocks?: number[];
}

/** Bedenkzeit, Uhrzeiten und echte Spieldauer aus einer Lichess-Partie (wie zusatzdaten_nachladen im alten Programm) */
function extras(g: LichessGame): Pick<GameEntry, 'tc' | 'dauer' | 'uhr' | 'aufZeit'> {
  return {
    tc: g.clock ? `${g.clock.initial}+${g.clock.increment}` : '-',
    uhr: g.clocks?.length ? g.clocks.map((c) => Math.round(c / 100)) : null,
    aufZeit: g.status === 'outoftime' && !!g.winner,
    ...(g.createdAt && g.lastMoveAt ? { dauer: Math.max(0, (g.lastMoveAt - g.createdAt) / 1000) } : {}),
  };
}

/** Bedenkzeit, Uhrzeiten und Spieldauer für gespeicherte Lichess-Partien nachholen, bis 300 je Anfrage. */
export async function fetchExtras(games: GameEntry[], token: string, onProgress?: (done: number, total: number) => void, signal?: AbortSignal) {
  for (let i = 0; i < games.length; i += 300) {
    const part = games.slice(i, i + 300);
    const headers: Record<string, string> = { Accept: 'application/x-ndjson', 'Content-Type': 'text/plain' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await holen('https://lichess.org/api/games/export/_ids?moves=false&tags=false&clocks=true', { method: 'POST', headers, body: part.map((g) => g.id).join(','), signal }, 'Lichess', STROM_MS);
    if (!res.ok) break;
    const byId = new Map(part.map((g) => [g.id, g]));
    for await (const raw of ndjson(res)) {
      const j = raw as unknown as LichessGame;
      const g = byId.get(j.id);
      if (g) Object.assign(g, extras(j));
    }
    for (const g of part) {
      g.tc ??= '-';
      if (g.uhr === undefined) g.uhr = null; // nicht endlos neu anfragen
    }
    onProgress?.(Math.min(i + 300, games.length), games.length);
  }
}

export async function fetchLichess(
  user: string,
  sinceMs: number,
  token: string,
  onGame: (g: GameEntry) => void,
  signal?: AbortSignal,
  untilMs?: number,
): Promise<number> {
  const params = new URLSearchParams({ moves: 'true', evals: 'true', opening: 'true', division: 'true', clocks: 'true', pgnInJson: 'false', perfType: opt.lc_tempo || TEMPO });
  if (opt.lc_nur_gewertet) params.set('rated', 'true');
  if (sinceMs) params.set('since', String(sinceMs));
  else params.set('max', String(FIRST_RUN));
  if (untilMs) params.set('until', String(untilMs));
  const headers: Record<string, string> = { Accept: 'application/x-ndjson' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await holen(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${params}`, { headers, signal }, 'Lichess', STROM_MS);
  if (res.status === 404) throw new Error(t('ei.nichtGefunden', { name: user, p: 'Lichess' }));
  if (res.status === 429) throw new Error(t('gm.liZuViele'));
  if (!res.ok) throw new Error(t('gm.antwortFehler', { p: 'Lichess', n: res.status }));
  let n = 0;
  for await (const raw of ndjson(res)) {
    const g = raw as unknown as LichessGame;
    if (g.variant !== 'standard' || g.initialFen) continue;
    const me = user.toLowerCase();
    const farbe: Color | null =
      g.players.white.user?.name.toLowerCase() === me ? 'white' : g.players.black.user?.name.toLowerCase() === me ? 'black' : null;
    if (!farbe) continue;
    const opp = farbe === 'white' ? g.players.black : g.players.white;
    const evals = evalCurve(g.analysis);
    onGame({
      id: g.id,
      link: `https://lichess.org/${g.id}`,
      zeit_ms: g.createdAt,
      farbe,
      gegner: opp.user?.name ?? (opp.aiLevel ? `Stockfish ${opp.aiLevel}` : '?'),
      gegnerElo: opp.rating,
      eigeneElo: g.players[farbe].rating,
      ergebnis: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : ['draw', 'stalemate'].includes(g.status) ? '1/2-1/2' : g.status === 'started' ? '*' : '1/2-1/2',
      tempo: SPEED[g.speed] ?? g.speed,
      rated: g.rated,
      plattform: 'lichess',
      moves: g.moves,
      opening: g.opening ? `${g.opening.eco} ${g.opening.name}` : undefined,
      evals,
      mittel: g.division?.middle ?? null,
      ...extras(g),
    });
    n++;
  }
  return n;
}

const CC_CLASS: Record<string, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', daily: 'Correspondence' };

/** Pausen vor den Wiederholungen, wenn Chess.com nicht antwortet (429, 5xx, Verbindung weg) */
const CC_PAUSEN = [2000, 5000, 15000];

/** Chess.com antwortet manchmal mit 429 (zu viele Anfragen) oder bricht ab: nach einer Pause wiederholen.
 *  Liefert die letzte Antwort; ohne Antwort wirft es. */
export async function chesscomHolen(url: string, signal?: AbortSignal, pausen: number[] = CC_PAUSEN): Promise<Response> {
  for (let versuch = 0; ; versuch++) {
    let r: Response | null = null;
    let grund = '';
    try {
      r = await holen(url, { signal }, 'Chess.com');
      if (r.status !== 429 && r.status < 500) return r;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      grund = (e as Error).message;
      if (e instanceof NetzFehler && e.zeit) versuch = pausen.length; // schon lange genug gewartet
    }
    // ganz ohne Netz hilft kein Warten
    if (versuch >= pausen.length || (!r && globalThis.navigator?.onLine === false)) {
      if (r) return r;
      console.warn(`Chess.com: ${url}: ${grund}`);
      throw new Error(t('gm.ccWeg'));
    }
    console.warn(`Chess.com: ${r ? 'Fehler ' + r.status : grund}, neuer Versuch in ${pausen[versuch] / 1000} s`);
    await schlaf(pausen[versuch]);
    signal?.throwIfAborted();
  }
}

/** Restzeiten aus den [%clk …] einer Chess.com-Partie */
function ccUhr(pgn: string): (number | null)[] | null {
  const spiel = parsePgn(pgn, emptyHeaders)[0];
  const out: (number | null)[] = [];
  for (const n of spiel?.moves.mainline() ?? []) {
    const c = n.comments?.map((k) => parseComment(k).clock).find((x) => x !== undefined);
    out.push(c === undefined ? null : Math.round(c));
  }
  return out.some((x) => x !== null) ? out : null;
}
const ccExtras = (g: Record<string, any>): Pick<GameEntry, 'uhr' | 'aufZeit'> => ({
  uhr: ccUhr(g.pgn),
  aufZeit: [g.white, g.black].some((s) => s?.result === 'timeout') && [g.white, g.black].some((s) => s?.result === 'win'),
});

/** Uhrzeiten für schon geladene Chess.com-Partien nachholen: nur die Monate, in denen welche fehlen.
 *  Antwortet Chess.com nicht, bleibt der Monat für den nächsten Lauf offen. */
export async function fetchChesscomUhren(user: string, games: GameEntry[], onProgress?: (done: number, total: number) => void, signal?: AbortSignal) {
  const offen = new Map(games.map((g) => [g.id, g]));
  // die Monate enden bei Chess.com nicht genau nach UTC: am Rand beide fragen
  const monat = (ms: number) => new Date(ms).toISOString().slice(0, 7).replace('-', '/');
  const monate = new Set(games.flatMap((g) => [-1, 0, 1].map((h) => monat(g.zeit_ms + h * 12 * 3600e3))));
  const gesamt = games.length;
  for (const m of [...monate].sort().reverse()) {
    const imMonat = [...offen.values()].filter((g) => [-1, 0, 1].some((h) => monat(g.zeit_ms + h * 12 * 3600e3) === m));
    if (!imMonat.length) continue;
    const r = await chesscomHolen(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/${m}`, signal);
    if (r.status === 404 || r.status === 410) continue;
    if (!r.ok) return;
    const j = await monatLesen(r);
    if (!j) return;
    for (const g of (j.games ?? []) as Record<string, any>[]) {
      const da = offen.get(`cc-${String(g.url).split('/').pop()}`);
      if (!da || !g.pgn) continue;
      Object.assign(da, ccExtras(g));
      offen.delete(da.id);
    }
    onProgress?.(gesamt - offen.size, gesamt);
    await schlaf(300);
  }
  for (const g of offen.values()) g.uhr = null; // dort nicht (mehr) zu finden
}

/** Monate („2026-03“), die Chess.com auch nach mehreren Versuchen nicht geliefert hat; der Rest ist übergeben */
export class ChesscomLuecke extends Error {
  constructor(public monate: string[]) {
    super(`Chess.com: ${monate.join(', ')}`);
  }
}

export async function fetchChesscom(user: string, sinceMs: number, onGame: (g: GameEntry) => void, signal?: AbortSignal, untilMs = Infinity): Promise<number> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}`;
  const res = await chesscomHolen(`${base}/games/archives`, signal);
  if (res.status === 404) throw new Error(t('ei.nichtGefunden', { name: user, p: 'Chess.com' }));
  if (!res.ok) throw new Error(t('gm.antwortFehler', { p: 'Chess.com', n: res.status }));
  let archives: string[] = (await res.json()).archives ?? [];
  if (sinceMs) {
    const d = new Date(sinceMs - 12 * 3600e3); // die Monate enden bei Chess.com nicht genau nach UTC
    archives = archives.filter((a) => {
      const [y, m] = a.split('/').slice(-2).map(Number);
      return y * 12 + m >= d.getUTCFullYear() * 12 + d.getUTCMonth() + 1 && Date.UTC(y, m - 1, 1) - 12 * 3600e3 <= untilMs;
    });
  }
  const collected: GameEntry[] = [];
  const luecken: string[] = [];
  let stumm = 0;
  console.info(`Chess.com: ${archives.length} Monatsarchive für ${user}${sinceMs ? ' seit ' + new Date(sinceMs).toLocaleDateString() : ''}`);
  for (const url of archives.reverse()) {
    let r: Response | null = null;
    if (stumm >= STUMM_MAX) {
      luecken.push(url.split('/').slice(-2).join('-'));
      continue;
    }
    try {
      // fehlt schon ein Monat, bei den übrigen nicht jedes Mal lange warten
      r = await chesscomHolen(url, signal, luecken.length ? [2000] : undefined);
      stumm = 0;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      stumm++;
    }
    if (r?.status === 404 || r?.status === 410) continue; // diesen Monat gibt es dort nicht (mehr)
    if (!r?.ok) {
      luecken.push(url.split('/').slice(-2).join('-'));
      continue;
    }
    const j = await monatLesen(r);
    if (!j) {
      luecken.push(url.split('/').slice(-2).join('-'));
      continue;
    }
    const games = (j.games ?? []) as Record<string, any>[];
    for (const g of games) {
      if ((g.rules ?? 'chess') !== 'chess' || !CC_CLASS[g.time_class] || !g.pgn) continue;
      // Optionen › Zeitformate (wie lade_chesscom: Chess.com-Klasse muss in der Liste stehen)
      if (opt.lc_tempo && !opt.lc_tempo.toLowerCase().includes(CC_CLASS[g.time_class].toLowerCase())) continue;
      if ((sinceMs && g.end_time * 1000 <= sinceMs) || g.end_time * 1000 > untilMs) continue;
      const parsed = parsePgn(g.pgn, emptyHeaders)[0];
      if (!parsed || parsed.headers.has('FEN') && parsed.headers.get('SetUp') === '1') continue;
      const me = user.toLowerCase();
      const farbe: Color | null = g.white?.username?.toLowerCase() === me ? 'white' : g.black?.username?.toLowerCase() === me ? 'black' : null;
      if (!farbe) continue;
      const opp = farbe === 'white' ? g.black : g.white;
      const sans: string[] = [];
      for (const n of parsed.moves.mainline()) sans.push(n.san);
      const id = String(g.url).split('/').pop();
      collected.push({
        id: `cc-${id}`,
        link: g.url,
        zeit_ms: (g.end_time ?? 0) * 1000,
        farbe,
        gegner: opp?.username ?? '?',
        gegnerElo: opp?.rating,
        eigeneElo: g[farbe]?.rating,
        ergebnis: parsed.headers.get('Result') ?? '*',
        tempo: CC_CLASS[g.time_class],
        rated: !!g.rated,
        plattform: 'chesscom',
        moves: sans.join(' '),
        tc: parsed.headers.get('TimeControl') ?? '-',
        ...ccExtras(g),
      });
    }
    if (!sinceMs && collected.length >= FIRST_RUN) break;
    await schlaf(300);
  }
  const keep = sinceMs ? collected : collected.sort((a, b) => a.zeit_ms - b.zeit_ms).slice(-FIRST_RUN);
  keep.forEach(onGame);
  console.info(`Chess.com: ${keep.length} Partien geladen`);
  if (luecken.length) throw new ChesscomLuecke(luecken.sort());
  return keep.length;
}

/** Lichess-Analysen (Bewertungskurve + Beginn des Mittelspiels) für gespeicherte Partien nachholen,
 *  bis 300 Partien je Anfrage (wie lade_bewertungen im alten Programm). Liefert die Zahl der analysierten Partien. */
export async function fetchEvals(games: GameEntry[], token: string, onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<number> {
  let found = 0;
  for (let i = 0; i < games.length; i += 300) {
    const part = games.slice(i, i + 300);
    const params = new URLSearchParams({ moves: 'false', tags: 'false', evals: 'true', division: 'true', clocks: 'false', opening: 'false' });
    const headers: Record<string, string> = { Accept: 'application/x-ndjson', 'Content-Type': 'text/plain' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await holen(`https://lichess.org/api/games/export/_ids?${params}`, { method: 'POST', headers, body: part.map((g) => g.id).join(','), signal }, 'Lichess', STROM_MS);
    if (!res.ok) break; // Rest beim nächsten Lauf
    const byId = new Map(part.map((g) => [g.id, g]));
    for await (const raw of ndjson(res)) {
      const j = raw as unknown as LichessGame;
      const g = byId.get(j.id);
      if (!g) continue;
      g.evals = evalCurve(j.analysis);
      if (g.evals) found++;
      g.mittel = j.division?.middle ?? null;
    }
    for (const g of part) if (g.evals === undefined) g.evals = null; // nicht endlos neu anfragen
    onProgress?.(Math.min(i + 300, games.length), games.length);
  }
  return found;
}

// ------------------------------------------------------------------ Abgleich

export type RepIndex = Record<Color, Map<string, Set<string>>>;

/** Stellung → erlaubte Folgezüge (beide Seiten, alle Kapitel und Varianten), je Farbe. */
export function buildIndex(reps: LoadedRep[]): RepIndex {
  const idx: RepIndex = { white: new Map(), black: new Map() };
  for (const r of reps) {
    const map = idx[r.color];
    for (const g of r.games) {
      if (g.headers.get('FEN')) continue;
      const start: Position = Chess.default();
      const stack: [Node<PgnNodeData>, Position][] = [[g.moves, start]];
      while (stack.length) {
        const [n, pos] = stack.pop()!;
        const key = epd(pos);
        let s = map.get(key);
        if (!s) map.set(key, (s = new Set()));
        for (const c of n.children as ChildNode<PgnNodeData>[]) {
          const m = parseSan(pos, c.data.san);
          if (!m) continue;
          s.add(makeUci(normalizeMove(pos, m)));
          const np = pos.clone();
          np.play(m);
          stack.push([c, np]);
        }
      }
    }
  }
  return idx;
}

export function checkGame(g: GameEntry, idx: RepIndex): CheckResult {
  const rep = idx[g.farbe];
  let w = wegDer(g, 0);
  if (!rep.has(w.epds[0])) return { status: 'nicht_im_rep', halbzuege: 0 };
  for (let ply = 0; ; ply++) {
    const key = w.epds[ply];
    const linie = () => w.sans.slice(0, ply).join(' ');
    const allowed = rep.get(key);
    if (!allowed?.size) return { status: 'ende', halbzuege: ply, epd: key, linie: linie() };
    w = wegDer(g, ply + 1);
    if (w.ucis.length <= ply) return { status: 'ende', halbzuege: ply, epd: key, linie: linie() };
    if (allowed.has(w.ucis[ply])) continue;
    return {
      status: (ply % 2 ? 'black' : 'white') === g.farbe ? 'abweichung' : 'neuerung',
      halbzuege: ply,
      gespielt: w.sans[ply],
      erwartet: [...erwartetSan(key, allowed)],
      epd: key,
      linie: linie(),
    };
  }
}
// Viele Partien verlassen das Repertoire an derselben Stelle: die Züge dort nur einmal ausschreiben
const sanMerker = new WeakMap<Set<string>, string[]>();
function erwartetSan(key: string, allowed: Set<string>): string[] {
  let l = sanMerker.get(allowed);
  if (!l || l.length !== allowed.size) {
    const pos = fromFen(key);
    sanMerker.set(allowed, (l = [...allowed].map((x) => makeSan(pos, parseUci(x)!)).sort()));
  }
  return l;
}

/** Link zur Stelle in der Partie (Lichess: #Halbzug). */
export function linkAt(g: GameEntry, ply: number): string {
  if (g.plattform !== 'lichess') return g.link;
  return `${g.link}${g.farbe === 'black' ? '/black' : ''}#${ply}`;
}

// ------------------------------------------------------------------ Übernahme aus dem alten Programm

interface OldEntry {
  id: string;
  link?: string;
  zeit_ms?: number;
  farbe?: string;
  gegner?: string;
  ergebnis?: string;
  tempo?: string;
  pgn?: string;
  plattform?: string;
  eroeffnung?: string;
  [k: string]: unknown;
}

function oldLocal(v: unknown): Record<number, number> | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const out: Record<number, number> = {};
  for (const [k, x] of Object.entries(v as Record<string, number>)) if (typeof x === 'number') out[Number(k)] = clampCp(x);
  return Object.keys(out).length ? out : undefined;
}

/** lichess_check_<Name>_data.json des alten Programms einlesen. */
export function importOld(d: GamesData, old: { partien?: Record<string, OldEntry>; letzte_partie_ms?: number; letzte_cc_ms?: number }): number {
  let n = 0;
  // letzter Lauf des alten Programms: dessen Partien gelten als „neu“ (Startseite „Seit dem letzten Abgleich“)
  const lauf = Object.values(old.partien ?? {}).reduce((m, e) => (String(e?.neu_in_lauf ?? '') > m ? String(e.neu_in_lauf) : m), '');
  for (const e of Object.values(old.partien ?? {})) {
    if (!e?.id || !e.pgn) continue;
    const have = d.partien[e.id];
    if (have) {
      // schon übernommen: fehlende Bewertungen aus der alten Datei ergänzen
      if (have.evals === undefined && e.evals !== undefined) have.evals = (e.evals as (number | null)[] | null) ?? null;
      if (have.mittel === undefined && e.mittelspiel_ply !== undefined) have.mittel = (e.mittelspiel_ply as number | null) ?? null;
      const lok = oldLocal(e.evals_lokal);
      if (lok) have.evals_lokal = { ...lok, ...have.evals_lokal };
      if (have.tc === undefined && /\[TimeControl "/.test(e.pgn)) have.tc = /\[TimeControl "([^"]*)"/.exec(e.pgn)![1];
      continue;
    }
    const parsed = parsePgn(e.pgn, emptyHeaders)[0];
    if (!parsed) continue;
    const sans: string[] = [];
    for (const node of parsed.moves.mainline()) sans.push(node.san);
    const h = parsed.headers;
    const farbe: Color = e.farbe === 'Schwarz' || e.farbe === 'black' ? 'black' : 'white';
    const elo = (k: string) => (h.get(k) && /^\d+$/.test(h.get(k)!) ? Number(h.get(k)) : undefined);
    d.partien[e.id] = {
      id: e.id,
      link: e.link ?? '',
      zeit_ms: e.zeit_ms ?? 0,
      farbe,
      gegner: e.gegner ?? '?',
      gegnerElo: elo(farbe === 'white' ? 'BlackElo' : 'WhiteElo'),
      eigeneElo: elo(farbe === 'white' ? 'WhiteElo' : 'BlackElo'),
      ergebnis: e.ergebnis ?? h.get('Result') ?? '*',
      tempo: (e.tempo ?? '').replace(/^Casual /, ''),
      rated: !String(h.get('Event') ?? '').startsWith('Casual'),
      plattform: e.plattform === 'chesscom' ? 'chesscom' : 'lichess',
      moves: sans.join(' '),
      opening: h.get('Opening') ? `${h.get('ECO') ?? ''} ${h.get('Opening')}`.trim() : (e.eroeffnung as string | undefined),
      evals: e.evals === undefined ? undefined : ((e.evals as (number | null)[] | null) ?? null),
      mittel: e.mittelspiel_ply === undefined ? undefined : ((e.mittelspiel_ply as number | null) ?? null),
      evals_lokal: oldLocal(e.evals_lokal),
      tc: h.get('TimeControl'),
      neu: !d.lauf && !!lauf && e.neu_in_lauf === lauf,
    };
    n++;
  }
  d.letzte_partie_ms = Math.max(d.letzte_partie_ms, old.letzte_partie_ms ?? 0);
  d.letzte_cc_ms = Math.max(d.letzte_cc_ms, old.letzte_cc_ms ?? 0);
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/.exec(lauf);
  if (!d.lauf && m) d.lauf = { zeit: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime(), neu: n };
  return n;
}
