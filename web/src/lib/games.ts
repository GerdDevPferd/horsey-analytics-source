// Partien-Check: eigene Partien von Lichess und Chess.com laden, speichern und mit dem Repertoire abgleichen.
// Abgleich wie im alten Programm (pruefe_partie): der Partie folgen, solange jeder Zug im Repertoire steht.
//   ende        – Repertoire zu Ende (oder Partie endete im Repertoire)
//   abweichung  – du hast einen anderen Zug gespielt als im Repertoire
//   neuerung    – der Gegner hat einen Zug gespielt, den dein Repertoire nicht kennt
//   nicht_im_rep – Startstellung nicht im Repertoire (z. B. Farbe ohne Repertoire)
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { parsePgn, emptyHeaders, type ChildNode, type Node, type PgnNodeData } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { get, set } from './db';
import { epd } from './trainer';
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
  plattform: 'lichess' | 'chesscom';
  /** Züge in SAN, durch Leerzeichen getrennt */
  moves: string;
  opening?: string;
  /** Bewertung je Halbzug aus Sicht von Weiß in Centipawns (Matt = ±10000), soweit Lichess analysiert hat */
  evals?: (number | null)[];
  /** eigene Stockfish-Bewertung (Sicht von Weiß, cp) je Halbzug, wo Lichess nicht analysiert hat */
  evals_lokal?: Record<number, number>;
  check?: CheckResult;
  neu?: boolean;
}

export interface GamesData {
  partien: Record<string, GameEntry>;
  letzte_partie_ms: number;
  letzte_cc_ms: number;
  zuletzt_geladen?: number;
}

export const FIRST_RUN = 100;

export async function loadGames(): Promise<GamesData> {
  return (await get<GamesData>('games')) ?? { partien: {}, letzte_partie_ms: 0, letzte_cc_ms: 0 };
}

export async function saveGames(d: GamesData) {
  await set('games', d);
}

/** Eigenes Ergebnis: S (Sieg), R (Remis), N (Niederlage) oder '' */
export function ownResult(g: GameEntry): 'S' | 'R' | 'N' | '' {
  if (g.ergebnis === '1/2-1/2') return 'R';
  if (g.ergebnis === '1-0') return g.farbe === 'white' ? 'S' : 'N';
  if (g.ergebnis === '0-1') return g.farbe === 'black' ? 'S' : 'N';
  return '';
}

// ------------------------------------------------------------------ Laden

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
  status: string;
  winner?: Color;
  initialFen?: string;
  players: Record<Color, { user?: { name: string }; rating?: number; aiLevel?: number }>;
  opening?: { eco: string; name: string };
  moves: string;
  analysis?: { eval?: number; mate?: number }[];
}

export async function fetchLichess(
  user: string,
  sinceMs: number,
  token: string,
  onGame: (g: GameEntry) => void,
  signal?: AbortSignal,
): Promise<number> {
  const params = new URLSearchParams({ moves: 'true', evals: 'true', opening: 'true', clocks: 'false', pgnInJson: 'false' });
  if (sinceMs) params.set('since', String(sinceMs));
  else params.set('max', String(FIRST_RUN));
  const headers: Record<string, string> = { Accept: 'application/x-ndjson' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${params}`, { headers, signal });
  if (res.status === 404) throw new Error(`Lichess-Benutzer „${user}“ nicht gefunden.`);
  if (res.status === 429) throw new Error('Lichess: zu viele Anfragen. Bitte eine Minute warten.');
  if (!res.ok) throw new Error(`Lichess: Fehler ${res.status}`);
  let n = 0;
  for await (const raw of ndjson(res)) {
    const g = raw as unknown as LichessGame;
    if (g.variant !== 'standard' || g.initialFen) continue;
    const me = user.toLowerCase();
    const farbe: Color | null =
      g.players.white.user?.name.toLowerCase() === me ? 'white' : g.players.black.user?.name.toLowerCase() === me ? 'black' : null;
    if (!farbe) continue;
    const opp = farbe === 'white' ? g.players.black : g.players.white;
    const evals = g.analysis?.map((a) => (a.mate !== undefined ? Math.sign(a.mate) * 10000 : a.eval ?? null));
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
    });
    n++;
  }
  return n;
}

const CC_CLASS: Record<string, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', daily: 'Correspondence' };

export async function fetchChesscom(user: string, sinceMs: number, onGame: (g: GameEntry) => void, signal?: AbortSignal): Promise<number> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}`;
  const res = await fetch(`${base}/games/archives`, { signal });
  if (res.status === 404) throw new Error(`Chess.com-Benutzer „${user}“ nicht gefunden.`);
  if (!res.ok) throw new Error(`Chess.com: Fehler ${res.status}`);
  let archives: string[] = (await res.json()).archives ?? [];
  if (sinceMs) {
    const d = new Date(sinceMs);
    archives = archives.filter((a) => {
      const [y, m] = a.split('/').slice(-2).map(Number);
      return y * 12 + m >= d.getUTCFullYear() * 12 + d.getUTCMonth() + 1;
    });
  }
  const collected: GameEntry[] = [];
  for (const url of archives.reverse()) {
    const r = await fetch(url, { signal });
    if (!r.ok) break;
    const games = ((await r.json()).games ?? []) as Record<string, any>[];
    for (const g of games) {
      if ((g.rules ?? 'chess') !== 'chess' || !CC_CLASS[g.time_class] || !g.pgn) continue;
      if (sinceMs && g.end_time * 1000 <= sinceMs) continue;
      const parsed = parsePgn(g.pgn, emptyHeaders)[0];
      if (!parsed || parsed.headers.has('FEN') && parsed.headers.get('SetUp') === '1') continue;
      const me = user.toLowerCase();
      const farbe: Color | null = g.white?.username?.toLowerCase() === me ? 'white' : g.black?.username?.toLowerCase() === me ? 'black' : null;
      if (!farbe) continue;
      const opp = farbe === 'white' ? g.black : g.white;
      const sans: string[] = [];
      for (const n of parsed.moves.mainline()) sans.push(n.san);
      const eco = parsed.headers.get('ECOUrl')?.split('/').pop()?.replace(/-/g, ' ');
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
        opening: eco ? `${parsed.headers.get('ECO') ?? ''} ${eco}`.trim() : undefined,
      });
    }
    if (!sinceMs && collected.length >= FIRST_RUN) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  const keep = sinceMs ? collected : collected.sort((a, b) => a.zeit_ms - b.zeit_ms).slice(-FIRST_RUN);
  keep.forEach(onGame);
  return keep.length;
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
  const pos = Chess.default();
  if (!rep.has(epd(pos))) return { status: 'nicht_im_rep', halbzuege: 0 };
  const sans = g.moves.split(' ').filter(Boolean);
  const played: string[] = [];
  for (const san of sans) {
    const key = epd(pos);
    const allowed = rep.get(key);
    if (!allowed || allowed.size === 0) return { status: 'ende', halbzuege: played.length, epd: key, linie: played.join(' ') };
    const m = parseSan(pos, san);
    if (!m) break;
    const u = makeUci(normalizeMove(pos, m));
    if (allowed.has(u)) {
      played.push(san);
      pos.play(m);
      continue;
    }
    const erwartet = [...allowed].map((x) => makeSan(pos, parseUci(x)!));
    return {
      status: pos.turn === g.farbe ? 'abweichung' : 'neuerung',
      halbzuege: played.length,
      gespielt: san,
      erwartet: erwartet.sort(),
      epd: key,
      linie: played.join(' '),
    };
  }
  return { status: 'ende', halbzuege: played.length, epd: epd(pos), linie: played.join(' ') };
}

/** Wie oft dieselbe Neuerung/Abweichung/dasselbe Repertoire-Ende bis einschließlich dieser Partie vorkam. */
export function repeatCounts(games: GameEntry[]): Map<string, number> {
  const seen = new Map<string, number>();
  const out = new Map<string, number>();
  for (const g of [...games].sort((a, b) => a.zeit_ms - b.zeit_ms)) {
    const c = g.check;
    if (!c || c.status === 'nicht_im_rep') continue;
    const key = `${g.farbe}|${c.status}|${c.status === 'neuerung' ? `${c.epd}|${c.gespielt}` : c.status === 'abweichung' ? c.epd : c.linie}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    out.set(g.id, n);
  }
  return out;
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

/** lichess_check_<Name>_data.json des alten Programms einlesen. */
export function importOld(d: GamesData, old: { partien?: Record<string, OldEntry>; letzte_partie_ms?: number; letzte_cc_ms?: number }): number {
  let n = 0;
  for (const e of Object.values(old.partien ?? {})) {
    if (!e?.id || !e.pgn || d.partien[e.id]) continue;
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
    };
    n++;
  }
  d.letzte_partie_ms = Math.max(d.letzte_partie_ms, old.letzte_partie_ms ?? 0);
  d.letzte_cc_ms = Math.max(d.letzte_cc_ms, old.letzte_cc_ms ?? 0);
  return n;
}
