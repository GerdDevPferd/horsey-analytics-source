// Längere Stockfish-Rechnungen im Hintergrund (eigene Engine, damit Editor/Analyse frei bleiben):
//   rateGames  – Bewertung am Repertoire-Ende für Partien ohne Lichess-Analyse
//   runPrognosis – Prognose „fehlerfreies Repertoire“
import { opt } from './options.svelte';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeFen, parseFen } from 'chessops/fen';
import { Engine } from './engine';
import { cloudBewertung, mitCloud } from './cloud';
import { get, set } from './db';
import { lichess } from './lichess.svelte';
import { run, selectedReps } from './gamesRun.svelte';
import * as G from './games';
import * as LC from './lc';
import * as P from './prognose';
import { t } from './i18n.svelte';
import * as FA from './traps';
import * as KR from './critical';
import * as TK from './tactics';
import type { Card } from './trainer';
import { abwarten, datenbankAbfrage, exploreWarten, peek, NeedsLogin, type ExplorerResult } from './explorer.svelte';
import { parseUci } from 'chessops/util';
import { gereiht } from './prozesse.svelte';
import { log } from './log.svelte';
import { parallel } from './parallel';
import { hat } from './modus.svelte';
import { durchrechnen, KNOTEN, nachrechnenAktiv, sichern } from './nachrechnen.svelte';

export const RATE_MS = 1000; // wie lc_analyse_zeit im alten Programm (1 s je Stellung)
const rateMs = () => Math.max(100, (opt.lc_analyse_zeit || RATE_MS / 1000) * 1000); // Optionen: Partien-Check: Sekunden pro Stellung

class Job {
  busy = $state(false);
  kind = $state<'' | 'rate' | 'prog' | 'weak' | 'traps' | 'critical' | 'tactics' | 'endgames' | 'vorteil' | 'blunder'>('');
  text = $state('');
  #error = $state('');
  abort = false;
  get error() {
    return this.#error;
  }
  /** was nach dem Abbrechen noch schiefgeht, ist nur die Folge davon */
  set error(text: string) {
    if (!text || !this.abort) this.#error = text;
  }
}
export const job = new Job();

let engine: Engine | null = null;
function eng(): Engine {
  engine ??= new Engine();
  return engine;
}

/** Endet sofort: Stockfish wird beendet (der nächste Lauf startet ihn neu), statt auf seine Antwort zu warten. Auf dem
 *  iPhone kam die nach einer Pause im Hintergrund mitunter nie, dann blieb das Prozess-Fenster stehen (Leon 29.12.). */
export function cancel() {
  job.abort = true;
  engine?.destroy(true);
  engine = null;
}

/** Rahmen um jeden Lauf: Was auch passiert (auch beim Speichern am Schluss), danach gilt er als beendet. */
function sauber<A extends unknown[], R>(f: (...a: A) => Promise<R>): (...a: A) => Promise<R | undefined> {
  return async (...a) => {
    job.abort = false;
    try {
      return await f(...a);
    } catch (e) {
      const text = String((e as Error)?.message ?? e);
      if (job.abort) log(`Nach dem Abbrechen: ${text}`);
      else job.error = text;
      return undefined;
    } finally {
      Object.assign(job, { busy: false, kind: '', text: '' });
    }
  };
}

// ------------------------------------------------------------------ Partien bewerten

/** Halbzüge, die dein Stockfish bei dieser Partie noch bewerten muss (wie lokale_analyse(genau="beide") im alten
 *  Programm): nur Partien ohne Lichess-Analyse, die drei Messpunkte, die Stellung 5 Züge nach dem Repertoire-Ende
 *  und bei Niederlagen auf Zeit die Schlussstellung. */
export function openPlies(g: G.GameEntry): number[] {
  if (g.evals?.length) return [];
  const n = LC.plyCount(g);
  const have = g.evals_lokal ?? {};
  const want = new Set<number>();
  if (g.check && g.check.status !== 'nicht_im_rep') {
    for (const mp of LC.MESSPUNKTE) want.add(LC.messPly(g, mp));
    const ende = LC.genauEndPly(g);
    if (ende > LC.messPly(g, 'rep')) want.add(ende);
  }
  // auf Zeit verloren: Wie stand die Partie am Schluss? (Auswertung › Zeit)
  if (g.aufZeit && G.ownResult(g) === 'N') want.add(n);
  return [...want].filter((p) => p > 0 && p <= n && have[p] === undefined).sort((a, b) => a - b);
}

export function unrated(games: G.GameEntry[]): G.GameEntry[] {
  return games.filter((g) => openPlies(g).length > 0);
}

/** Stockfish bewertet die offenen Stellungen, neue Partien zuerst, dann die neuesten. Abbrechen schadet nicht. */
async function rateGames_() {
  if (job.busy || !run.data) return;
  const todo = unrated(Object.values(run.data.partien)).sort((a, b) => Number(!!b.neu) - Number(!!a.neu) || b.zeit_ms - a.zeit_ms);
  if (!todo.length) return;
  Object.assign(job, { busy: true, kind: 'rate', error: '', abort: false });
  const e = eng();
  const ev = mitCloud((...a) => e.evalOnce(...a));
  await e.whenReady();
  let rest = todo.reduce((a, g) => a + openPlies(g).length, 0);
  try {
    for (let i = 0; i < todo.length && !job.abort; i++) {
      const g = todo[i];
      const plies = openPlies(g);
      job.text = t('pg.rating', { i: i + 1, n: todo.length, min: Math.max(0, Math.round((rest * rateMs()) / 60000)) });
      const pos = Chess.default();
      const sans = g.moves.split(' ').filter(Boolean);
      const lokal = { ...g.evals_lokal };
      for (let ply = 1; ply <= plies[plies.length - 1] && !job.abort; ply++) {
        const m = parseSan(pos, sans[ply - 1]);
        if (!m) break;
        pos.play(m);
        if (!plies.includes(ply)) continue;
        let cp: number;
        if (pos.isCheckmate()) cp = pos.turn === 'white' ? -G.KAPPE : G.KAPPE;
        else if (pos.isEnd()) cp = 0;
        else cp = G.clampCp((await ev(makeFen(pos.toSetup()), rateMs())).cp);
        lokal[ply] = cp;
        rest--;
      }
      g.evals_lokal = { ...g.evals_lokal, ...lokal }; // neues Objekt, siehe bewertungenEintragen
      if (i % 5 === 4) run.version++;
      if (i % 20 === 19) await G.saveGames(run.data);
    }
  } catch (err) {
    job.error = String((err as Error).message ?? err);
  } finally {
    await G.saveGames(run.data);
    run.version++;
    Object.assign(job, { busy: false, kind: '', text: '' });
  }
}

// ------------------------------------------------------------------ Prognose

export const SPEEDS_ALL = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'];
/** Namen wie rb.TEMPI im alten Programm */
export const SPEED_NAMES: Record<string, [string, string]> = {
  ultraBullet: ['UltraBullet', 'UltraBullet'],
  bullet: ['Bullet', 'Bullet'],
  blitz: ['Blitz', 'Blitz'],
  rapid: ['Schnellschach', 'Rapid'],
  classical: ['Klassisch', 'Classical'],
  correspondence: ['Fernschach', 'Correspondence'],
};
export const RATINGS_ALL = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];

export interface ProgFilter {
  speeds: string[];
  ratings: number[];
  /** Zeitraum der Lichess-Statistik als „JJJJ-MM“, leer = alles */
  von?: string;
  bis?: string;
}

/** wie filter_text im alten Programm */
export function filterText(f: ProgFilter, en = false): string {
  let s = `Lichess, ${f.speeds.map((x) => SPEED_NAMES[x]?.[en ? 1 : 0] ?? x).join(', ')}; Elo ${f.ratings.join(', ')}`;
  if (f.von || f.bis) s += en ? `; ${f.von || 'start'} to ${f.bis || 'today'}` : `; ${f.von || 'Anfang'} bis ${f.bis || 'heute'}`;
  return s;
}

/** Lichess-Rapid-Rating für die Voreinstellung (neueste eigene Rapid-Partie) */
export function rapidRating(games: G.GameEntry[]): number | undefined {
  return games.filter((g) => g.plattform === 'lichess' && g.tempo === 'Rapid' && g.eigeneElo).sort((a, b) => b.zeit_ms - a.zeit_ms)[0]?.eigeneElo;
}

/** Voreinstellung wie im alten Programm: Blitz + Schnellschach, deine Rapid-Gruppe und die Nachbarn. */
export function defaultFilter(games: G.GameEntry[]): ProgFilter {
  const rapid = rapidRating(games);
  let ratings = RATINGS_ALL;
  if (rapid) {
    const i = Math.max(...RATINGS_ALL.map((e, k) => (rapid >= e ? k : 0)));
    ratings = RATINGS_ALL.slice(Math.max(0, i - 1), i + 2);
  }
  return { speeds: ['blitz', 'rapid'], ratings, von: '', bis: '' };
}

export async function loadFilter(games: G.GameEntry[]): Promise<ProgFilter> {
  return (await get<ProgFilter>('prog-filter')) ?? defaultFilter(games);
}
export async function saveFilter(f: ProgFilter) {
  await set('prog-filter', f);
}
const filterKey = (f: ProgFilter) => f.speeds.join(',') + '|' + f.ratings.join(',') + (f.von || f.bis ? `|${f.von ?? ''}|${f.bis ?? ''}` : '');
/** Statistik-Grundlage eines Laufs in der jetzigen Sprache, gelesen aus seinem filterKey */
export function keyText(key: string, en = false): string {
  const [speeds, ratings, von, bis] = key.split('|');
  return filterText({ speeds: speeds.split(','), ratings: ratings.split(',').map(Number), von, bis }, en);
}

export async function loadProg(): Promise<P.ProgData | null> {
  return (await get<P.ProgData>('prognose')) ?? null;
}

async function fetchStat(fen: string, f: ProgFilter, abbruch: () => boolean): Promise<P.Stat | null> {
  const params = new URLSearchParams({ variant: 'standard', fen, moves: '30', topGames: '0', recentGames: '0', speeds: f.speeds.join(','), ratings: f.ratings.join(',') });
  if (f.von) params.set('since', f.von);
  if (f.bis) params.set('until', f.bis);
  type Antwort = { white: number; draws: number; black: number; moves: { uci: string; white: number; draws: number; black: number }[] };
  try {
    const d = await abwarten((o) => datenbankAbfrage<Antwort>(`https://explorer.lichess.ovh/lichess?${params}`, o), abbruch, (an) => an && (job.text = t('pg.wait')));
    if (!d) throw new P.Aborted();
    return { summe: d.white + d.draws + d.black, zuege: d.moves.map((m) => [m.uci, m.white, m.draws, m.black]) };
  } catch (e) {
    throw e instanceof NeedsLogin ? new Error(t('pg.needLogin')) : e;
  }
}

async function runPrognosis_(filter: ProgFilter, quelle: 'db' | 'sf' = 'db'): Promise<P.ProgData | null> {
  if (job.busy || !run.data || !run.index) return null;
  if (!lichess.token) {
    job.error = t('pg.needLogin');
    return null;
  }
  Object.assign(job, { busy: true, kind: 'prog', error: '', abort: false, text: t('pg.prep') });
  const key = filterKey(filter);
  let data = await loadProg();
  if (!data || data.version !== P.VERSION) data = P.emptyData(key);
  if (data.filterKey !== key) Object.assign(data, { filterKey: key, stats: {} });
  const e = eng();
  const ev = mitCloud((...a) => e.evalOnce(...a));
  await e.whenReady();
  const store = (d: P.ProgData) => set('prognose', d);
  try {
    // nur der Zeitraum aus der Kopfleiste (wie im alten Programm)
    const games = Object.values(run.data.partien).filter((g) => LC.imZeitraum(g, run.lc.von, run.lc.bis));
    data.mit_db = quelle === 'db';
    data.reps = selectedReps().map((r) => r.name);
    await P.compute(games, run.index, data, {
      mitDb: quelle === 'db',
      evalOnce: ev,
      fetchStat: (fen, abbruch) => fetchStat(fen, filter, abbruch),
      progress: (phase, sf, req) => (job.text = t('pg.progress', { phase, sf, req })),
      aborted: () => job.abort,
      save: store,
    });
    await store(data);
    return data;
  } catch (err) {
    await store(data); // schon bewertete Stellungen behalten; „Neu berechnen“ macht dort weiter
    if (!(err instanceof P.Aborted)) job.error = String((err as Error).message ?? err);
    return data;
  } finally {
    Object.assign(job, { busy: false, kind: '', text: '' });
  }
}

// ------------------------------------------------------------------ Schwache Stellungen

import * as WK from './weak';
import type { LoadedRep } from './repertoires';

async function runWeak_(reps: LoadedRep[], onSaved: (d: WK.WeakData) => void) {
  if (job.busy) return;
  Object.assign(job, { busy: true, kind: 'weak', error: '', abort: false });
  const d = await WK.loadWeak();
  const list = WK.todo(WK.basis(reps), d);
  const e = eng();
  const ev = mitCloud((...a) => e.evalOnce(...a));
  await e.whenReady();
  let saved = Date.now();
  try {
    for (let i = 0; i < list.length && !job.abort; i++) {
      const x = list[i];
      job.text = t('wk.progress', { i: i + 1, n: list.length });
      const pos = Chess.fromSetup(parseFen(x.fen).unwrap()).unwrap();
      if (pos.isEnd()) {
        const o = pos.outcome();
        if (x.kind === 'e') d.enden[x.epd] = o?.winner === 'white' ? 1000 : o?.winner === 'black' ? -1000 : 0;
        continue;
      }
      if (x.kind === 'e') {
        d.enden[x.epd] = (await ev(x.fen, WK.SL_MS)).cp;
      } else {
        // nur, wenn Lichess auch deine Züge bewertet hat: sonst verglichen sich Werte verschiedener Tiefe
        const fertig = await cloudBewertung(x.fen, 5);
        const r = fertig && x.moves!.every((u) => u in fertig.byMove) ? fertig : await e.evalOnce(x.fen, WK.SL_MS, undefined, 3);
        if (!r.best) continue;
        const rep: Record<string, number> = { ...r.byMove };
        const missing = x.moves!.filter((u) => !(u in rep));
        if (missing.length) Object.assign(rep, (await e.evalOnce(x.fen, WK.SL_MS, missing)).byMove);
        d.zuege[x.epd] = { best: [r.best, r.byMove[r.best] ?? r.cp], rep: Object.fromEntries(x.moves!.filter((u) => u in rep).map((u) => [u, rep[u]])) };
      }
      if (Date.now() - saved > 30000) {
        saved = Date.now();
        await WK.saveWeak(d);
        onSaved({ ...d });
      }
    }
    d.zeit = Date.now();
  } catch (err) {
    job.error = String((err as Error).message ?? err);
  } finally {
    await WK.saveWeak(d);
    onSaved({ ...d });
    Object.assign(job, { busy: false, kind: '', text: '' });
  }
}

// ------------------------------------------------------------------ Fallen

/** Datenbank-Züge des Gegners in jeder Gegner-Stellung holen, häufige mit Stockfish prüfen (wie fa_suchen). */
async function runTraps_(reps: LoadedRep[], filterSig: string, onSaved: (d: FA.TrapData) => void) {
  if (job.busy) return;
  if (!lichess.token) {
    job.error = t('fa.needLogin');
    return;
  }
  Object.assign(job, { busy: true, kind: 'traps', error: '', abort: false });
  let d = await FA.loadTraps();
  if (d.filter !== filterSig) d = { filter: filterSig, stellungen: {} };
  const list = FA.todo(FA.oppPositions(reps), d);
  const e = eng();
  const ev = mitCloud((...a) => e.evalOnce(...a));
  await e.whenReady();
  let saved = Date.now();
  let fertig = 0;
  try {
    // Stockfish und Datenbank gleichzeitig (Leon 22.12.)
    await parallel(list, 5, () => job.abort, async (x) => {
      job.text = t('fa.progress', { i: ++fertig, n: list.length });
      const pos = Chess.fromSetup(parseFen(x.fen).unwrap()).unwrap();
      if (pos.isEnd()) {
        d.stellungen[x.epd] = { n: 0, zuege: {} };
        return;
      }
      const st = await exploreWarten(x.fen, undefined, () => job.abort, (an) => an && (job.text = t('pg.wait')));
      if (!st) return;
      const sum = st.white + st.draws + st.black;
      const entry: FA.TrapData['stellungen'][string] = { n: sum, zuege: {} };
      const oppWhite = pos.turn === 'white';
      const kand = sum >= FA.FA_MIN_GAMES ? st.moves.filter((m) => {
        const n = m.white + m.draws + m.black;
        const mv = parseUci(m.uci);
        return n / sum >= FA.FA_MIN_SHARE && mv && pos.isLegal(mv);
      }) : [];
      if (kand.length) {
        const best = await e.evalOnce(x.fen, FA.FA_MS);
        if (best.best) {
          const cpBest = best.byMove[best.best] ?? best.cp;
          entry.best = [best.best, cpBest];
          const vals = (await e.evalOnce(x.fen, FA.FA_MS, kand.map((m) => m.uci))).byMove;
          for (const m of kand) {
            const cp = vals[m.uci];
            if (cp === undefined) continue;
            const loss = P.winChance(cpBest, oppWhite) - P.winChance(cp, oppWhite);
            if (loss < FA.FA_MIN_LOSS) continue;
            const nb = pos.clone();
            nb.play(parseUci(m.uci)!);
            let strafe = '';
            if (!nb.isEnd()) strafe = (await ev(makeFen(nb.toSetup()), FA.FA_MS)).best ?? '';
            const n = m.white + m.draws + m.black;
            const mine = (oppWhite ? m.black : m.white) + m.draws / 2;
            entry.zuege[m.uci] = { n, anteil: n / sum, cp, verlust: loss, punkte: mine / n, strafe };
          }
        }
      }
      d.stellungen[x.epd] = entry;
      if (Date.now() - saved > 30000) {
        saved = Date.now();
        await FA.saveTraps(d);
        onSaved({ ...d });
      }
    });
    d.zeit = Date.now();
  } catch (err) {
    job.error = err instanceof NeedsLogin ? t('fa.needLogin') : String((err as Error).message ?? err);
  } finally {
    await FA.saveTraps(d);
    onSaved({ ...d });
    Object.assign(job, { busy: false, kind: '', text: '' });
  }
}

// ------------------------------------------------------------------ Kritische Stellungen

async function runCritical_(cards: Card[], onSaved: (d: KR.CriticalData) => void) {
  if (job.busy) return;
  Object.assign(job, { busy: true, kind: 'critical', error: '', abort: false });
  const d = await KR.loadCritical();
  // Datenbank-Anteil: nur für Stellungen, in denen dein Zug klar vorn liegt (wenige) – mit Anmeldung von Lichess, sonst aus dem Zwischenspeicher
  const stat = async (fen: string): Promise<ExplorerResult | null> => {
    if (!lichess.token) return peek(fen);
    try {
      return await exploreWarten(fen, undefined, () => job.abort, (an) => an && (job.text = t('pg.wait')));
    } catch (err) {
      if (err instanceof NeedsLogin) return peek(fen);
      throw err;
    }
  };
  const list = cards.filter((c) => !(KR.sig(c) in d.geprueft)).sort((a, b) => a.weg.length - b.weg.length);
  const e = eng();
  await e.whenReady();
  let saved = Date.now();
  try {
    let fertig = 0;
    await parallel(list, 5, () => job.abort, async (c) => {
      job.text = t('kr.progress', { i: ++fertig, n: list.length });
      const erg = await KR.check(c, { evalOnce: (...a) => e.evalOnce(...a), stat });
      if (job.abort) return; // ohne Datenbank-Antwort nicht als geprüft merken
      d.geprueft[KR.sig(c)] = erg;
      if (Date.now() - saved > 30000) {
        saved = Date.now();
        await KR.saveCritical(d);
        onSaved({ ...d });
      }
    });
    if (!job.abort) d.zeit = Date.now();
  } catch (err) {
    job.error = String((err as Error).message ?? err);
  } finally {
    await KR.saveCritical(d);
    onSaved({ ...d });
    Object.assign(job, { busy: false, kind: '', text: '' });
  }
}

// ------------------------------------------------------------------ Fertige Bewertungen nutzen (Leon 28.12.)

/** Eigene Partien, wo möglich mit den schon gerechneten Werten */
async function eigenePartien(nur?: G.GameEntry[]): Promise<G.GameEntry[]> {
  await sichern(); // was der Hintergrund gerechnet, aber noch nicht gespeichert hat
  const alle = (await G.loadGames()).partien;
  return (nur ?? Object.values(alle)).map((g) => G.mitWerten(alle[g.id] ?? g));
}
/** Partie ohne Werte jetzt ganz durchrechnen, wie es sonst der Hintergrund täte. merken() schreibt sie für alle Auswertungen fest. */
function bewerter(e: Engine) {
  let neu: Record<string, Record<number, number>> = {};
  return {
    async bewerten(g: G.GameEntry): Promise<G.GameEntry> {
      const w = await durchrechnen(g, async (fen) => (job.abort ? null : (await e.evalKnoten(fen, KNOTEN)).cp));
      if (!w) return g;
      neu[g.id] = w;
      return G.mitWerten({ ...g, evals_lokal: { ...w, ...g.evals_lokal } });
    },
    async merken() {
      const w = neu;
      if (!Object.keys(w).length) return;
      neu = {};
      if (run.data) G.bewertungenEintragen(run.data, w);
      run.version++;
      await G.bewertungenSpeichern(w);
    },
  };
}

// ------------------------------------------------------------------ Taktik (taktik_suchen)

/** Taktik-Aufgaben aus deinen Partien (neueste zuerst; Geprüftes wird übersprungen). */
/** fremde: Partien aus einer PGN-Datei (Leons Liste 22) statt der eigenen */
async function runTactics_(onSaved: (d: TK.TacticsData) => void, fremde?: G.GameEntry[], nur?: G.GameEntry[]) {
  if (job.busy) return;
  Object.assign(job, { busy: true, kind: 'tactics', text: t('tk.vorb'), error: '', abort: false });
  const d = await TK.loadTactics();
  const e = eng();
  const b = bewerter(e);
  const sichern = async () => {
    await b.merken();
    d.zeit = Date.now();
    await TK.taktikAendern((g) => {
      TK.zusammenfuehren(d, g);
      Object.assign(g, d);
    });
    onSaved({ ...d });
  };
  try {
    const partien = fremde ?? (await eigenePartien(nur));
    if (!partien.length) throw new Error(t('tk.keinePartien'));
    await e.whenReady();
    await TK.search(partien, d, {
      ev: (...a) => e.evalOnce(...a),
      bewerten: fremde ? undefined : b.bewerten,
      aborted: () => job.abort,
      progress: ({ i, n, neu }) => (job.text = t('tk.fortschritt', { i, n, neu })),
      save: sichern,
    }, !!fremde);
  } catch (err) {
    job.error = String((err as Error).message ?? err);
  } finally {
    await sichern();
    Object.assign(job, { busy: false, kind: '', text: '' });
  }
}

// ---------------------------------------------------------------- Endspiele (endspiele_suchen)
import * as ES from './endgames';

async function runEndgames_(onSaved: (d: ES.EsData) => void, fremde?: G.GameEntry[]) {
  if (job.busy) return;
  Object.assign(job, { busy: true, kind: 'endgames', text: t('es.vorb'), error: '', abort: false });
  const d = await ES.loadEndgames();
  const e = eng();
  const sichern = async (x: ES.EsData, fertig: boolean) => {
    await ES.endspieleAendern((g) => {
      ES.zusammenfuehren(x, g);
      if (fertig) {
        for (const k of x.geloescht) delete x.aufgaben[k];
        x.zeit = Date.now();
      }
      Object.assign(g, x);
    });
    onSaved({ ...x });
  };
  try {
    const partien = fremde ?? (await eigenePartien());
    if (!partien.length) throw new Error(t('tk.keinePartien'));
    // fremde Partien: Name der Seite, aus deren Sicht das Endspiel verschenkt wurde
    const namen = new Map((fremde ?? []).map((p) => [p.id, (p as G.GameEntry & { ichName?: string }).ichName ?? '']));
    await e.whenReady();
    await ES.search(partien, d, {
      ev: (...a) => e.evalOnce(...a),
      aborted: () => job.abort,
      progress: ({ i, n, neu }) => (job.text = t('es.fortschritt', { i, n, neu })),
      save: (x) => {
        for (const a of Object.values(x.aufgaben)) if (namen.has(a.partie) && !a.ichName) a.ichName = namen.get(a.partie);
        return sichern(x, false);
      },
    });
    for (const a of Object.values(d.aufgaben)) if (namen.has(a.partie) && !a.ichName) a.ichName = namen.get(a.partie);
  } catch (err) {
    job.error = String((err as Error).message ?? err);
  } finally {
    await sichern(d, true);
    Object.assign(job, { busy: false, kind: '', text: '' });
  }
}

// ---------------------------------------------------------------- Vorteil verwerten (Leon 25.12.)
import * as VT from './vorteil';

async function runVorteil_(onSaved: (d: VT.VorteilDaten) => void) {
  if (job.busy) return;
  Object.assign(job, { busy: true, kind: 'vorteil', text: t('es.vorb'), error: '', abort: false });
  const d = await VT.laden();
  const e = eng();
  const sichern = async (x: VT.VorteilDaten) => {
    await VT.vorteilAendern((g) => {
      VT.zusammenfuehren(x, g);
      return x;
    });
    onSaved({ ...x });
  };
  try {
    const partien = await eigenePartien();
    if (!partien.length) throw new Error(t('tk.keinePartien'));
    await e.whenReady();
    await VT.suchen(partien, d, {
      ev: (...a) => e.evalOnce(...a),
      aborted: () => job.abort,
      progress: (x) => (job.text = t('vv.fortschritt', x)),
      save: sichern,
    });
    d.zeit = Date.now();
  } catch (err) {
    job.error = String((err as Error).message ?? err);
  } finally {
    await sichern(d);
    Object.assign(job, { busy: false, kind: '', text: '' });
  }
}

// ---------------------------------------------------------------- Blunder/Besserer Zug vorrechnen (Leon 20.12.)
import * as BL from './blunder';
import { menschlichWennDa } from './verlockend';

/** Partien der letzten 60 Tage: Ältere rechnet der Trainer erst, wenn sie drankommen */
const letztePartien = async () => {
  const seit = Date.now() - 60 * 86400000;
  return Object.values((await G.loadGames()).partien).filter((g) => (g.zeit_ms || 0) >= seit);
};

/** Nach dem Partien-Check: für die neuesten Fehler den besten Zug und die Bewertungen schon einmal rechnen. */
async function runBlunderVor_(max = 30) {
  if (job.busy) return;
  const faelle = BL.faelleSuchen(await letztePartien(), 10);
  if (!faelle.length) return;
  Object.assign(job, { busy: true, kind: 'blunder', text: '', error: '', abort: false });
  const e = eng();
  try {
    await e.whenReady();
    await BL.neuesteVorbereiten(faelle, (...a) => e.evalOnce(...a), menschlichWennDa, max, () => job.abort, (i, n) => (job.text = t('bl.vorN', { i, n })));
  } catch (err) {
    job.error = String((err as Error).message ?? err);
  } finally {
    Object.assign(job, { busy: false, kind: '', text: '' });
  }
}

/** Nach dem Partien-Check, auch dem beim Start: Bewertungen, Taktik-Aufgaben aus neuen Partien, Blunder vorrechnen (Leon 20.12.).
 *  Leon 25.12.: ohne neue Partien rechnet danach nichts. Was ein Abbruch übrig ließ, kommt mit den nächsten neuen Partien dran. */
export async function nachPartienCheck(neu: number) {
  // Leon 28.12.: Rechnet der Hintergrund ohnehin jede Stellung, sind die einzelnen Messpunkte doppelte Arbeit
  if (!nachrechnenAktiv()) await rateGames();
  if (!neu || !hat('lernen', 'vorbereiten')) return;
  const neue = await letztePartien();
  if (neue.length) await runTactics(() => {}, undefined, neue);
  await runBlunderVor();
}

// Leon 20.12.: alle Läufe reihen sich in die gemeinsame Warteschlange ein (lib/prozesse.svelte.ts)
// Merk-Schlüssel (Leon 21.12.): so lassen sich nicht fertig gewordene Läufe beim nächsten Start wieder aufnehmen (fortsetzen.ts)
export const rateGames = gereiht(() => t('pr.rate'), sauber(rateGames_), () => ({ key: 'rate' }));
export const runPrognosis = gereiht(() => t('pr.prog'), sauber(runPrognosis_), (...a) => ({ key: 'prog', args: [a[0], a[1]] }));
export const runWeak = gereiht(() => t('pr.weak'), sauber(runWeak_), () => ({ key: 'weak' }));
export const runTraps = gereiht(() => t('pr.traps'), sauber(runTraps_), (...a) => ({ key: 'traps', args: [a[1]] }));
export const runCritical = gereiht(() => t('pr.critical'), sauber(runCritical_), () => ({ key: 'critical' }));
export const runTactics = gereiht(() => t('pr.tactics'), sauber(runTactics_), (...a) => (a[1] || a[2] ? null : { key: 'tactics' }));
export const runEndgames = gereiht(() => t('pr.endgames'), sauber(runEndgames_), (...a) => (a[1] ? null : { key: 'endgames' }));
export const runVorteil = gereiht(() => t('pr.vorteil'), sauber(runVorteil_), () => ({ key: 'vorteil' }));
export const runBlunderVor = gereiht(() => t('pr.blunder'), sauber(runBlunderVor_), (...a) => ({ key: 'blunder', args: [a[0] ?? 30] }));
