// Ableiten (wie ab_* im alten Programm): aus den Lichess-Partien eines Kontos ein Repertoire bauen – die häufigsten
// eigenen Züge und die häufigsten Antworten der Gegner.
import { holen } from './netz';
import { Chess, type Position } from 'chessops/chess';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { makeFen } from 'chessops/fen';
import { ndjson, chesscomHolen, monatLesen, STROM_MS, STUMM_MAX } from './games';
import { parsePgn, makePgn, ChildNode, type Node, type PgnNodeData } from 'chessops/pgn';
import { get, set } from './db';
import { t } from './i18n.svelte';

export const MAX_GAMES = 100000;
export const TEMPI = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'];

export interface DGame {
  w: boolean; // Konto spielte Weiß
  z: string[]; // UCI, höchstens 60 Halbzüge
  t: number | null; // Sekunden
  e: number | null; // Punkte aus Sicht des Kontos
  // nur für die Spielerseite geladen (details = true):
  /** Gegner */
  g?: string;
  /** Wertung des Kontos und des Gegners */
  r?: number;
  gr?: number;
  /** Bedenkzeit wie TEMPI */
  c?: string;
  /** Kennung bei Lichess bzw. „live/123“ bei Chess.com */
  id?: string;
}
export interface Account {
  name: string;
  zeit: number;
  spiele: DGame[];
  quelle: { anzahl: number; tempi: string[]; von: string; bis: string };
  fertig: boolean;
  /** Herkunft (Leons Liste 27); fehlt = Lichess */
  plattform?: 'lichess' | 'chesscom' | 'pgn';
  /** bei `anzahl` oder durch Abbrechen aufgehört: im Zeitraum gibt es vielleicht noch ältere Partien */
  begrenzt?: boolean;
  /** Monate („2026-03“), die Chess.com auch nach mehreren Versuchen nicht geliefert hat */
  fehlend?: string[];
}

/** Schlüssel eines Kontos in den gespeicherten Listen: Chess.com-Konten mit „cc:“ davor */
export const kontoKey = (a: Pick<Account, 'name' | 'plattform'>) => (a.plattform === 'chesscom' ? 'cc:' : a.plattform === 'pgn' ? 'pgn:' : '') + a.name.toLowerCase();
export interface DSettings {
  anteil: number;
  min: number;
  abdeckung: number;
  tiefe: number;
  gewichtet: boolean;
  halbwert: number;
}
export const DEFAULTS: DSettings = { anteil: 25, min: 3, abdeckung: 80, tiefe: 15, gewichtet: false, halbwert: 12 };

export async function loadAccounts(): Promise<Record<string, Account>> {
  return (await get<Record<string, Account>>('derive')) ?? {};
}
export async function saveAccounts(a: Record<string, Account>) {
  await set('derive', a);
}

const monthMs = (ym: string, end = false): number | null => {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return null;
  const y = +m[1];
  const mo = +m[2] - 1;
  return end ? Date.UTC(y, mo + 1, 1) - 1 : Date.UTC(y, mo, 1);
};

/** Partien laden; onProgress(n) laufend, onSave(account) alle 500 Partien (Abbrechen behält das Geladene). */
export async function fetchAccount(
  name: string,
  q: Account['quelle'],
  token: string,
  signal: AbortSignal,
  /** spiele: was bisher da ist (neueste zuerst) */
  onProgress: (n: number, spiele: DGame[]) => void,
  onSave: (a: Account) => Promise<void>,
  details = false,
): Promise<Account> {
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(name)) throw new Error('name');
  const params = new URLSearchParams({ max: String(Math.min(MAX_GAMES, q.anzahl)), moves: 'true', clocks: 'false', evals: 'false', opening: 'false', pgnInJson: 'false' });
  if (q.tempi.length) params.set('perfType', q.tempi.join(','));
  const since = monthMs(q.von);
  const until = monthMs(q.bis, true);
  if (since !== null) params.set('since', String(since));
  if (until !== null) params.set('until', String(until));
  const headers: Record<string, string> = { Accept: 'application/x-ndjson' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await holen(`https://lichess.org/api/games/user/${encodeURIComponent(name)}?${params}`, { headers, signal }, 'Lichess', STROM_MS);
  if (res.status === 404) throw new Error('notfound');
  if (!res.ok) throw new Error(t(res.status === 429 ? 'gm.liZuViele' : 'gm.antwortFehler', { p: 'Lichess', n: res.status }));
  const acc: Account = { name, zeit: Date.now(), spiele: [], quelle: q, fertig: false };
  const me = name.toLowerCase();
  let read = 0;
  try {
    for await (const raw of ndjson(res)) {
      read++;
      const g = raw as { id: string; speed?: string; variant: string; initialFen?: string; players: Record<'white' | 'black', { user?: { name: string }; rating?: number; aiLevel?: number }>; moves: string; winner?: string; status: string; createdAt: number };
      if (read % 50 === 0) onProgress(read, acc.spiele);
      if (read % 500 === 0) await onSave(acc);
      if (g.variant !== 'standard' || g.initialFen) continue;
      const w = g.players.white.user?.name.toLowerCase() === me;
      if (!w && g.players.black.user?.name.toLowerCase() !== me) continue;
      const pos = Chess.default();
      const z: string[] = [];
      for (const san of g.moves.split(' ').filter(Boolean).slice(0, 60)) {
        const m = parseSan(pos, san);
        if (!m) break;
        z.push(makeUci(m));
        pos.play(m);
      }
      if (!z.length) continue;
      // wie der Result-Tag: Sieger 1/0, sonst bei beendeten Partien remis
      const r = g.winner === 'white' ? 1 : g.winner === 'black' ? 0 : ['created', 'started', 'aborted', 'noStart', 'unknownFinish'].includes(g.status) ? null : 0.5;
      const er = g.players[w ? 'black' : 'white'];
      const mehr = details ? { g: er.user?.name ?? (er.aiLevel ? `Stockfish ${er.aiLevel}` : ''), r: g.players[w ? 'white' : 'black'].rating, gr: er.rating, c: g.speed, id: g.id } : {};
      acc.spiele.push({ w, z, t: Math.round(g.createdAt / 1000), e: r === null ? null : w ? r : 1 - r, ...mehr });
    }
    acc.fertig = true;
  } catch (e) {
    if ((e as Error).name !== 'AbortError') throw e;
  }
  acc.begrenzt = !acc.fertig || read >= Math.min(MAX_GAMES, q.anzahl);
  onProgress(read, acc.spiele);
  return acc;
}

/** Dasselbe für Chess.com (öffentliche Monatsarchive, ohne Anmeldung): neueste Monate zuerst, bis `anzahl` erreicht ist.
 *  Tempi wie bei Lichess benannt: bullet, blitz, rapid; „correspondence“ = Chess.com „daily“. */
export async function fetchAccountChesscom(
  name: string,
  q: Account['quelle'],
  signal: AbortSignal,
  /** spiele: was bisher da ist (neueste zuerst) */
  onProgress: (n: number, spiele: DGame[]) => void,
  onSave: (a: Account) => Promise<void>,
  details = false,
): Promise<Account> {
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(name)) throw new Error('name');
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(name.toLowerCase())}`;
  const res = await chesscomHolen(`${base}/games/archives`, signal);
  if (res.status === 404) throw new Error('notfound');
  if (!res.ok) throw new Error(t('gm.antwortFehler', { p: 'Chess.com', n: res.status }));
  const since = monthMs(q.von);
  const until = monthMs(q.bis, true);
  const archive: string[] = ((await res.json()).archives ?? []).filter((u: string) => {
    const [y, m] = u.split('/').slice(-2).map(Number);
    const t = Date.UTC(y, m - 1, 1);
    return (since === null || Date.UTC(y, m, 1) > since) && (until === null || t <= until);
  });
  const KLASSE: Record<string, string> = { bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', daily: 'correspondence' };
  const acc: Account = { name, zeit: Date.now(), spiele: [], quelle: q, fertig: false, plattform: 'chesscom' };
  const me = name.toLowerCase();
  const max = Math.min(MAX_GAMES, q.anzahl);
  const fehlend: string[] = [];
  let stumm = 0;
  try {
    for (const url of archive.reverse()) {
      if (acc.spiele.length >= max) break;
      let r: Response | null = null;
      if (stumm >= STUMM_MAX) {
        fehlend.push(url.split('/').slice(-2).join('-'));
        continue;
      }
      try {
        // fehlt schon ein Monat, bei den übrigen nicht jedes Mal lange warten
        r = await chesscomHolen(url, signal, fehlend.length ? [2000] : undefined);
        stumm = 0;
      } catch (e) {
        if ((e as Error).name === 'AbortError') throw e;
        stumm++;
      }
      if (r?.status === 404 || r?.status === 410) continue; // diesen Monat gibt es dort nicht (mehr)
      if (!r?.ok) {
        fehlend.push(url.split('/').slice(-2).join('-'));
        continue;
      }
      const j = await monatLesen(r);
      if (!j) {
        fehlend.push(url.split('/').slice(-2).join('-'));
        continue;
      }
      const games = ((j.games ?? []) as Record<string, any>[]).sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0));
      for (const g of games) {
        if (acc.spiele.length >= max) break;
        if ((g.rules ?? 'chess') !== 'chess' || !g.pgn || !KLASSE[g.time_class]) continue;
        if (q.tempi.length && !q.tempi.includes(KLASSE[g.time_class])) continue;
        const t = (g.end_time ?? 0) * 1000;
        if ((since !== null && t < since) || (until !== null && t > until)) continue;
        const w = g.white?.username?.toLowerCase() === me;
        if (!w && g.black?.username?.toLowerCase() !== me) continue;
        const parsed = parsePgn(g.pgn)[0];
        if (!parsed || parsed.headers.get('SetUp') === '1') continue;
        const pos = Chess.default();
        const z: string[] = [];
        for (const n of parsed.moves.mainline()) {
          if (z.length >= 60) break;
          const m = parseSan(pos, n.san);
          if (!m) break;
          z.push(makeUci(m));
          pos.play(m);
        }
        if (!z.length) continue;
        const eig = w ? g.white?.result : g.black?.result;
        const remis = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
        const e = eig === 'win' ? 1 : remis.includes(eig) ? 0.5 : 0;
        const [ich, er] = w ? [g.white, g.black] : [g.black, g.white];
        const mehr = details ? { g: er?.username ?? '', r: ich?.rating, gr: er?.rating, c: KLASSE[g.time_class], id: /(?:live|daily)\/\d+/.exec(g.url ?? '')?.[0] } : {};
        acc.spiele.push({ w, z, t: Math.round(t / 1000), e, ...mehr });
      }
      onProgress(acc.spiele.length, acc.spiele);
      await onSave(acc);
    }
    acc.fertig = true;
  } catch (e) {
    if ((e as Error).name !== 'AbortError') throw e;
  }
  // gar nichts bekommen: das ist ein Fehler, nicht „keine Partien“
  if (fehlend.length && !acc.spiele.length) throw new Error(`Chess.com: ${fehlend.join(', ')}`);
  if (fehlend.length) acc.fehlend = fehlend.sort();
  acc.begrenzt = !acc.fertig || acc.spiele.length >= max;
  return acc;
}

/** Rundung wie Python round() (bei .5 zur geraden Zahl). */
export const rund = (x: number) => {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r;
};

export interface DNode {
  u: string;
  san: string;
  n: number;
  a: number; // Anteil
  p: number | null; // Punkte
  eigen: boolean;
  kinder: DNode[];
}

export function tree(spiele: DGame[], white: boolean, s: DSettings): { n: number; kinder: DNode[] } {
  const aMin = s.anteil / 100;
  const nMin = Math.max(1, s.min);
  const cover = s.abdeckung / 100;
  const maxPly = 2 * Math.max(1, s.tiefe);
  const now = Date.now() / 1000;
  const hw = Math.max(1, s.halbwert) * 30.44 * 86400;
  const gew = (g: DGame) => (s.gewichtet && g.t ? 0.5 ** (Math.max(0, now - g.t) / hw) : 1);
  const own = spiele.filter((g) => g.w === white).map((g) => [g, gew(g)] as const);

  const node = (gs: (readonly [DGame, number])[], i: number, pos: Position): DNode[] => {
    if (gs.length < nMin || i >= maxPly) return [];
    const groups = new Map<string, (readonly [DGame, number])[]>();
    for (const x of gs) if (x[0].z.length > i) (groups.get(x[0].z[i]) ?? groups.set(x[0].z[i], []).get(x[0].z[i])!).push(x);
    const wsum = (l: (readonly [DGame, number])[]) => l.reduce((a, [, w]) => a + w, 0);
    const total = [...groups.values()].reduce((a, l) => a + wsum(l), 0);
    if (total <= 0) return [];
    const rows = [...groups.entries()].sort((a, b) => wsum(b[1]) - wsum(a[1]) || b[1].length - a[1].length);
    let pick: typeof rows;
    const mine = (i % 2 === 0) === white;
    if (mine) {
      pick = rows.filter(([, l]) => l.length >= nMin && wsum(l) / total >= aMin);
      if (!pick.length && rows.length && rows[0][1].length >= nMin) pick = [rows[0]];
    } else {
      pick = [];
      let covered = 0;
      for (const r of rows) {
        if (covered >= cover - 1e-9 || r[1].length < nMin) break;
        pick.push(r);
        covered += wsum(r[1]) / total;
      }
    }
    const out: DNode[] = [];
    for (const [u, l] of pick) {
      const m = parseUci(u);
      if (!m || !pos.isLegal(m)) continue;
      const san = makeSan(pos, m);
      const withRes = l.filter(([g]) => g.e !== null);
      const wr = wsum(withRes);
      const nb = pos.clone();
      nb.play(m);
      out.push({ u, san, n: l.length, a: wsum(l) / total, p: withRes.length && wr > 0 ? withRes.reduce((a, [g, w]) => a + g.e! * w, 0) / wr : null, eigen: mine, kinder: node(l, i + 1, nb) });
    }
    return out;
  };
  return { n: own.length, kinder: node(own, 0, Chess.default()) };
}

export interface DLine {
  weg: DNode[];
  n: number;
  w: number;
  p: number | null;
}
export function lines(t: { kinder: DNode[] }): DLine[] {
  const out: DLine[] = [];
  const run = (k: { kinder: DNode[] }, weg: DNode[], w: number) => {
    for (const c of k.kinder) {
      const w2 = w * (c.eigen ? 1 : c.a);
      if (c.kinder.length) run(c, [...weg, c], w2);
      else out.push({ weg: [...weg, c], n: c.n, w: w2, p: c.p });
    }
  };
  run(t, [], 1);
  return out.sort((a, b) => b.w - a.w);
}

export function pgn(acc: Account, white: boolean, s: DSettings, en: boolean, kommentare = true): string {
  const t = tree(acc.spiele, white, s);
  const date = new Date().toLocaleDateString('de-DE');
  const head = [
    `[Event "${acc.name} ${white ? (en ? 'White' : 'Weiß') : en ? 'Black' : 'Schwarz'} (${en ? 'derived' : 'abgeleitet'} ${date})"]`,
    `[White "${white ? acc.name : '?'}"]`,
    `[Black "${white ? '?' : acc.name}"]`,
    `[Result "*"]`,
    `[Orientation "${white ? 'white' : 'black'}"]`,
  ].join('\n');
  const text = (c: DNode) => `${c.n} ${en ? 'games' : 'Partien'}, ${rund(c.a * 100)} %${c.p !== null ? `, ${en ? 'score' : 'Punkte'} ${rund(c.p * 100)} %` : ''}`;
  const g = parsePgn(`${head}\n\n*`)[0];
  const add = (parent: Node<PgnNodeData>, kids: DNode[]) => {
    for (const c of kids) {
      const n = new ChildNode<PgnNodeData>({ san: c.san, comments: kommentare ? [text(c)] : [] });
      parent.children.push(n);
      add(n, c.kinder);
    }
  };
  add(g.moves, t.kinder);
  return makePgn(g);
}

export const sansOfLine = (l: DLine) => l.weg.map((x) => x.san);

/** Stellungen, in denen du am Zug bist (zaehle in ab_html) */
export function stellungenAmZug(t: { kinder: DNode[] }): number {
  const set_ = new Set<string>();
  const lauf = (k: { kinder: DNode[] }, pos: Position) => {
    for (const c of k.kinder) {
      if (c.eigen) set_.add(makeFen(pos.toSetup()).split(' ').slice(0, 4).join(' '));
      const m = parseUci(c.u);
      if (!m) continue;
      const nb = pos.clone();
      nb.play(m);
      lauf(c, nb);
    }
  };
  lauf(t, Chess.default());
  return set_.size;
}

/** _proz_text: 2 Nachkommastellen unter 1 %, 1 unter 10 % */
export function prozText(x: number, en = false): string {
  const p = x * 100;
  const t = p >= 10 ? p.toFixed(0) : p >= 1 ? p.toFixed(1) : p.toFixed(2);
  return (en ? t : t.replace('.', ',')) + ' %';
}

/** Spieler einer PGN-Datei mit Partienzahl, häufigste zuerst (Gegner aus einer PGN, Openingtree, Leon 13.12.) */
export function pgnSpieler(text: string): [string, number][] {
  const n = new Map<string, number>();
  for (const g of parsePgn(text)) {
    for (const k of ['White', 'Black']) {
      const v = (g.headers.get(k) ?? '').trim();
      if (v && v !== '?') n.set(v, (n.get(v) ?? 0) + 1);
    }
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1]);
}

/** Zugbaum eines Spielers aus einer PGN-Datei; ohne Name: der Spieler mit den meisten Partien. */
export function accountAusPgn(text: string, name?: string): Account {
  const spieler = pgnSpieler(text);
  const wer = (name?.trim() || spieler[0]?.[0] || '').trim();
  const acc: Account = { name: wer, zeit: Date.now(), spiele: [], quelle: { anzahl: 0, tempi: [], von: '', bis: '' }, fertig: true, plattform: 'pgn' };
  if (!wer) return acc;
  const me = wer.toLowerCase();
  for (const g of parsePgn(text)) {
    if (g.headers.get('FEN') || (g.headers.get('Variant') ?? 'Standard').toLowerCase() !== 'standard') continue;
    const weiss = (g.headers.get('White') ?? '').trim().toLowerCase() === me;
    if (!weiss && (g.headers.get('Black') ?? '').trim().toLowerCase() !== me) continue;
    const pos = Chess.default();
    const z: string[] = [];
    for (const node of g.moves.mainline()) {
      if (z.length >= 60) break;
      const m = parseSan(pos, node.san);
      if (!m) break;
      z.push(makeUci(m));
      pos.play(m);
    }
    if (!z.length) continue;
    const res = g.headers.get('Result') ?? '*';
    const r = res === '1-0' ? 1 : res === '0-1' ? 0 : res === '1/2-1/2' ? 0.5 : null;
    const dm = /^(\d{4})\.(\d{2})\.(\d{2})/.exec(g.headers.get('UTCDate') ?? g.headers.get('Date') ?? '');
    const ts = dm ? Date.UTC(+dm[1], +dm[2] - 1, +dm[3]) / 1000 : null;
    const zahl = (k: string) => +(g.headers.get(k) ?? '') || undefined;
    acc.spiele.push({
      w: weiss, z, t: ts && Number.isFinite(ts) ? ts : null, e: r === null ? null : weiss ? r : 1 - r,
      g: (g.headers.get(weiss ? 'Black' : 'White') ?? '').replace(/^\?$/, ''), r: zahl(weiss ? 'WhiteElo' : 'BlackElo'), gr: zahl(weiss ? 'BlackElo' : 'WhiteElo'),
    });
  }
  acc.quelle.anzahl = acc.spiele.length;
  return acc;
}
