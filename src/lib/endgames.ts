// Trainer › Endspiele wie im alten Programm (endspiele_suchen, es_liste, es_lage, es_hinweis, sp_*): Endspiele aus
// deinen Partien, die du laut Bewertung gewonnen (≥ +3) oder remis (≥ −1) hattest und trotzdem schlechter beendet hast;
// gegen Stockfish in voller Stärke nachspielen. Bis 7 Steine fragt das Programm die Lichess-Tablebase.
import { Chess, type Position } from 'chessops/chess';
import { fehlerText } from './netz';
import { epd, fenOf, fromFen } from './stellung';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci, opposite } from 'chessops/util';
import type { Color, NormalMove, Role } from 'chessops/types';
import type { GameEntry } from './games';
import type { EvalResult } from './engine';
import { aendern, get, set } from './db';

export const ES_GEWONNEN = 300;
export const ES_REMIS = -100;
export const ES_REMIS_ZUEGE = 20; // Leon: 20 Züge je Seite ohne Schlagen und Bauernzug = Remis (statt 50)
export const ES_ZEIT = 300; // ms je Engine-Zug
export const ES_HINWEIS_CP = 30;
export const ES_STUFEN = 7;
const MATE = 10000;

export interface EsAufgabe {
  id: string;
  partie: string;
  link: string;
  gegner: string;
  zeit: number;
  tempo: string;
  ergebnis: string;
  farbe: Color;
  fen: string;
  halbzug: number;
  cp: number;
  erwartet: number;
  punkte: number;
  gespielt: string;
  gespielt_uci: string;
  vorher: string[];
  start: string;
  versuche?: number;
  geschafft?: number;
  zuletzt?: number;
  zuletzt_geschafft?: number;
  letztes?: 'ja' | 'nein' | '';
  stufe7?: number;
  stufe?: number;
  ziel_aus?: string;
  /** fremde Partien: Name der Seite, die das Endspiel spielt (statt deinem Namen) */
  ichName?: string;
}

export interface EsData {
  partien: Record<string, number>;
  aufgaben: Record<string, EsAufgabe>;
  geloescht: string[];
  papierkorb?: Record<string, EsAufgabe>;
  zeit?: number | string;
}

export interface Spiel {
  start: string;
  zuege: string[];
  ich: 'w' | 'b';
  ergebnis: string;
  grund: string;
  endspiel: string;
  zeit: number;
  vermerkt?: boolean;
}

export type Ev = (fen: string, movetime: number, moves?: string[], multipv?: number, depth?: number, auchZeit?: boolean) => Promise<EvalResult>;

export { epd };

const voll = (d: EsData = {} as EsData): EsData => {
  d.partien ??= {};
  d.aufgaben ??= {};
  if (!Array.isArray(d.geloescht)) d.geloescht = [];
  return d;
};
export async function loadEndgames(): Promise<EsData> {
  return voll(await get<EsData>('endgames'));
}
/** Ändert den gespeicherten Stand in einem Zug (nicht eine Kopie von vorhin) und gibt ihn zurück */
export async function endspieleAendern(f: (d: EsData) => void): Promise<EsData> {
  let d!: EsData;
  await aendern<EsData>('endgames', (alt) => {
    d = voll(alt);
    f(d);
    return d;
  });
  return d;
}
export const loadSpiel = async () => (await get<Spiel | null>('es-spiel')) ?? null;
export const saveSpiel = (s: Spiel | null) => set('es-spiel', s);

const FIG: Role[] = ['queen', 'rook', 'bishop', 'knight'];
const count = (p: Position, role: Role, c: Color) => p.board.pieces(c, role).size();
const steineOhne = (p: Position) => [...p.board.occupied].filter((sq) => !['king', 'pawn'].includes(p.board.get(sq)!.role)).length;

/** _es_endspiel: höchstens 6 Figuren außer Königen und Bauern */
export const istEndspiel = (p: Position) => steineOhne(p) <= 6;
export const erwartet = (cp: number) => (cp >= ES_GEWONNEN ? 1 : cp >= ES_REMIS ? 0.5 : 0);

/** es_material: „KTL+3 gegen KT+2“ */
export function material(fen: string, en: boolean): string {
  const b = fromFen(fen);
  const z: Record<string, string> = en ? { queen: 'Q', rook: 'R', bishop: 'B', knight: 'N' } : { queen: 'D', rook: 'T', bishop: 'L', knight: 'S' };
  const teile = (['white', 'black'] as Color[]).map((c) => {
    let s = '';
    for (const r of FIG) s += z[r].repeat(count(b, r, c));
    const bauern = count(b, 'pawn', c);
    return 'K' + s + (bauern ? `+${bauern}` : '');
  });
  return `${teile[0]} ${en ? 'vs' : 'gegen'} ${teile[1]}`;
}

const NAMEN = {
  de: { queen: ['Dame', 'Damen'], rook: ['Turm', 'Türme'], bishop: ['Läufer', 'Läufer'], knight: ['Springer', 'Springer'], bauern: 'Bauern', koenig: 'König', gegen: 'gegen', bauernend: 'Bauernendspiel' },
  en: { queen: ['Queen', 'Queens'], rook: ['Rook', 'Rooks'], bishop: ['Bishop', 'Bishops'], knight: ['Knight', 'Knights'], bauern: 'Pawns', koenig: 'King', gegen: 'vs', bauernend: 'Pawn endgame' },
} as const;

/** es_art: „Turm gegen Turm“, „Turm + Läufer gegen Bauern“, „Bauernendspiel“ (aus deiner Sicht) */
export function art(fen: string, weiss: boolean, en: boolean): string {
  const W = NAMEN[en ? 'en' : 'de'];
  const b = fromFen(fen);
  const seite = (c: Color) => {
    const teile: string[] = [];
    for (const r of FIG) {
      const n = count(b, r, c);
      const nm = W[r as 'queen'];
      if (n) teile.push(n === 1 ? nm[0] : `${n} ${nm[1]}`);
    }
    if (teile.length) return teile.join(' + ');
    return count(b, 'pawn', c) ? W.bauern : W.koenig;
  };
  const ich = seite(weiss ? 'white' : 'black');
  const er = seite(weiss ? 'black' : 'white');
  if (ich === W.bauern && er === W.bauern) return W.bauernend;
  return `${ich} ${W.gegen} ${er}`;
}

/** es_art_kurz: „TTS gegen TSBBB“ fürs Filter-Menü */
export function artKurz(fen: string, weiss: boolean, en: boolean): string {
  const b = fromFen(fen);
  const z: Record<string, string> = en ? { queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' } : { queen: 'D', rook: 'T', bishop: 'L', knight: 'S', pawn: 'B' };
  const ichF: Color = weiss ? 'white' : 'black';
  const erF = opposite(ichF);
  const bi = count(b, 'pawn', ichF);
  const be = count(b, 'pawn', erF);
  const mitBauern = (bi === 0) !== (be === 0) || bi + be <= 4;
  const seite = (c: Color) => {
    let t = FIG.map((r) => z[r].repeat(count(b, r, c))).join('');
    if (mitBauern) t += z.pawn.repeat(count(b, 'pawn', c));
    return t || 'K';
  };
  const ich = seite(ichF);
  const er = seite(erF);
  if (!mitBauern && ich === 'K' && er === 'K') return en ? 'Pawn endgame' : 'Bauernendspiel';
  return `${ich} ${en ? 'vs' : 'gegen'} ${er}`;
}

/** Python round(x, 2): exakter Binärwert, echte Gleichstände (nur bei exakt darstellbaren Werten) zur geraden Zahl */
const rund2 = (x: number) => {
  const y = x * 100;
  if (Number.isInteger(x * 8) && Math.abs(y - Math.floor(y) - 0.5) < 1e-12) {
    const f = Math.floor(y);
    return (f % 2 === 0 ? f : f + 1) / 100;
  }
  return Number(x.toFixed(2));
};

/** es_schwierigkeit */
export function schwierigkeit(a: EsAufgabe): number {
  const b = fromFen(a.fen);
  let figuren = 0;
  for (const r of FIG) figuren += count(b, r, 'white') + count(b, r, 'black');
  const bauern = count(b, 'pawn', 'white') + count(b, 'pawn', 'black');
  let wert = 1.3 * figuren + 0.8 * bauern + (a.erwartet === 1 ? 1 : 0);
  const v = a.versuche ?? 0;
  if (v) wert += 2.5 * (1 - (a.geschafft ?? 0) / v) - 0.8;
  return rund2(wert);
}

export function stufeEigen(a: EsAufgabe): number | null {
  if (a.stufe7 !== undefined && a.stufe7 !== null) return a.stufe7;
  if (a.stufe !== undefined && a.stufe !== null) return ({ 0: 1, 1: 3, 2: 5 } as Record<number, number>)[a.stufe] ?? 3;
  return null;
}
export const stufeAuto = (wert: number) => [3, 4.5, 6, 7.5, 9, 11].filter((g) => wert >= g).length;

export interface EsZeile {
  id: string;
  zeit: number;
  weiss: string;
  schwarz: string;
  tempo: string;
  farbe: Color;
  soll: string;
  ist: string;
  material: string;
  cp: number;
  versuche: number;
  geschafft: number;
  letztes: string;
  gespielt: string;
  link: string;
  partie: string;
  halbzug: number;
  ichName?: string;
  fen: string;
  art: string;
  kurz: string;
  steine: number;
  schwer: number;
  stufe: number;
  eigen: boolean;
  ziel: number;
}

/** es_liste (neueste zuerst) */
export function liste(d: EsData, ich: string, en: boolean): EsZeile[] {
  return Object.values(d.aufgaben)
    .sort((a, b) => (b.zeit || 0) - (a.zeit || 0))
    .map((a) => {
      const soll = ({ 1: en ? 'win' : 'Gewinn', 0.5: en ? 'draw' : 'Remis' } as Record<number, string>)[a.erwartet] ?? '';
      const ist = ({ 1: en ? 'win' : 'Gewinn', 0.5: en ? 'draw' : 'Remis', 0: en ? 'loss' : 'Verlust' } as Record<number, string>)[a.punkte] ?? '';
      const g = a.gegner || '?';
      const weiss = a.farbe === 'white';
      const sw = schwierigkeit(a);
      const ei = stufeEigen(a);
      return {
        id: a.id,
        zeit: a.zeit || 0,
        weiss: weiss ? (a.ichName || ich) : g,
        schwarz: weiss ? g : (a.ichName || ich),
        tempo: a.tempo ?? '',
        farbe: a.farbe,
        soll,
        ist,
        material: material(a.fen, en),
        cp: a.cp,
        versuche: a.versuche ?? 0,
        geschafft: a.geschafft ?? 0,
        letztes: a.letztes ?? '',
        gespielt: a.gespielt ?? '',
        link: a.link ?? '',
        partie: a.partie,
        halbzug: a.halbzug,
        ichName: a.ichName,
        fen: a.fen,
        art: art(a.fen, weiss, en),
        kurz: artKurz(a.fen, weiss, en),
        steine: fromFen(a.fen).board.occupied.size(),
        schwer: sw,
        stufe: ei ?? stufeAuto(sw),
        eigen: ei !== null,
        ziel: a.erwartet,
      };
    });
}

export function loeschen(d: EsData, id: string, rueckgaengig = false) {
  if (rueckgaengig) {
    d.geloescht = d.geloescht.filter((x) => x !== id);
    const a = d.papierkorb?.[id];
    if (a) {
      delete d.papierkorb![id];
      d.aufgaben[id] = a;
    }
  } else {
    if (!d.geloescht.includes(id)) d.geloescht.push(id);
    const a = d.aufgaben[id];
    if (a) {
      delete d.aufgaben[id];
      (d.papierkorb ??= {})[id] = a;
    }
  }
}

export function stufeSetzen(d: EsData, id: string, stufe: number) {
  const a = d.aufgaben[id];
  if (!a) return;
  a.stufe7 = Math.max(0, Math.min(ES_STUFEN - 1, Math.trunc(stufe)));
  delete a.stufe;
}

/** Alte repertoire_endgames.json übernehmen (Aufgaben samt Versuchen, Gelöschte, geprüfte Partien). */
export function importOld(d: EsData, old: Partial<EsData>): number {
  let n = 0;
  for (const [k, v] of Object.entries(old.partien ?? {})) if (!(k in d.partien)) d.partien[k] = v;
  for (const k of old.geloescht ?? []) if (!d.geloescht.includes(k)) d.geloescht.push(k);
  for (const [k, a] of Object.entries(old.aufgaben ?? {})) {
    if (k in d.aufgaben || d.geloescht.includes(k)) continue;
    try {
      fromFen(a.fen);
    } catch {
      continue;
    }
    d.aufgaben[k] = a;
    n++;
  }
  for (const [k, a] of Object.entries(old.papierkorb ?? {})) if (!(k in (d.papierkorb ??= {}))) d.papierkorb![k] = a;
  if (!d.zeit && old.zeit) d.zeit = old.zeit;
  return n;
}

// ------------------------------------------------------------------ Suche
export interface SearchDeps {
  ev: Ev;
  aborted: () => boolean;
  progress: (x: { i: number; n: number; neu: number }) => void;
  save: (d: EsData) => Promise<void>;
}

const FORTSCHRITT = ['versuche', 'geschafft', 'zuletzt', 'zuletzt_geschafft', 'letztes'] as const;

/** Fortschritt beim Üben nicht überschreiben (die Liste kann sich während der Suche ändern). */
export function zusammenfuehren(d: EsData, alt: EsData) {
  for (const a of Object.values(alt.aufgaben))
    if (d.aufgaben[a.id]) for (const k of FORTSCHRITT) if (k in a) (d.aufgaben[a.id] as unknown as Record<string, unknown>)[k] = a[k];
  for (const k of Object.keys(alt.aufgaben)) {
    const a = alt.aufgaben[k];
    if (d.aufgaben[k] && (a.stufe7 !== undefined || a.stufe !== undefined)) Object.assign(d.aufgaben[k], { stufe7: a.stufe7, stufe: a.stufe });
  }
  d.geloescht = alt.geloescht;
  d.papierkorb = alt.papierkorb;
  d.partien = { ...alt.partien, ...d.partien };
  for (const [k, a] of Object.entries(alt.aufgaben)) d.aufgaben[k] ??= a;
}

/** endspiele_suchen: verschenkte Endspiele (neueste Partie zuerst; Geprüftes wird übersprungen). */
export async function search(games: GameEntry[], d: EsData, deps: SearchDeps): Promise<number> {
  let neu = 0;
  const offen: [GameEntry, boolean, number][] = [];
  for (const e of games) {
    if (!e.id || e.id in d.partien) continue;
    const ichWeiss = e.farbe === 'white';
    let punkte = ({ '1-0': 1, '0-1': 0, '1/2-1/2': 0.5 } as Record<string, number>)[e.ergebnis];
    if (punkte === undefined) continue;
    if (!ichWeiss) punkte = 1 - punkte;
    if (punkte >= 1) {
      d.partien[e.id] = 0; // gewonnen: nichts verschenkt
      continue;
    }
    offen.push([e, ichWeiss, punkte]);
  }
  offen.sort((x, y) => (y[0].zeit_ms || 0) - (x[0].zeit_ms || 0));
  for (let i = 0; i < offen.length; i++) {
    if (deps.aborted()) break;
    const [e, ichWeiss, punkte] = offen[i];
    deps.progress({ i: i + 1, n: offen.length, neu });
    const zuege: string[] = [];
    const b = Chess.default();
    const startFen = fenOf(b);
    {
      const p = Chess.default();
      let ok = true;
      for (const s of e.moves.split(' ').filter(Boolean)) {
        const m = parseSan(p, s);
        if (!m) {
          ok = false;
          break;
        }
        zuege.push(makeUci(m));
        p.play(m);
      }
      if (!ok && !zuege.length) {
        d.partien[e.id] = 0;
        continue;
      }
    }
    let start: number | null = null;
    for (let ply = 0; ply < zuege.length; ply++) {
      if (istEndspiel(b)) {
        start = ply;
        break;
      }
      b.play(parseUci(zuege[ply])!);
    }
    if (start === null && istEndspiel(b)) start = zuege.length;
    if (start === null || start >= zuege.length) {
      d.partien[e.id] = 0;
      continue;
    }
    // _tk_kurve: Bewertungen vor jedem Halbzug aus der Lichess-Analyse
    const n = zuege.length;
    const kurve = e.evals && e.evals.length >= n - 1 ? [20, ...e.evals.slice(0, n)] : null;
    const ich: Color = ichWeiss ? 'white' : 'black';
    const kandidaten: [number, number, string, string][] = [];
    for (let ply = start; ply < n; ply++) {
      if (b.turn === ich) {
        let w: number | null | undefined;
        if (kurve) w = ply < kurve.length ? kurve[ply] : null;
        else w = (await deps.ev(fenOf(b), 150, undefined, 1, 14, true)).cp; // Limit(depth=14, time=0.15)
        if (w !== null && w !== undefined) kandidaten.push([ply, ich === 'white' ? w : -w, fenOf(b), zuege[ply]]);
      }
      b.play(parseUci(zuege[ply])!);
      if (deps.aborted()) break;
    }
    if (deps.aborted()) break;
    if (kandidaten.length) {
      const bestes = Math.max(...kandidaten.map((k) => erwartet(k[1])));
      if (bestes > punkte) {
        const [ply, w, fen, gespielt] = kandidaten.filter((k) => erwartet(k[1]) === bestes).at(-1)!;
        const eid = `${e.id}:${ply}`;
        if (!d.geloescht.includes(eid)) {
          const gb = fromFen(fen);
          d.aufgaben[eid] = {
            id: eid,
            partie: e.id,
            link: e.link ?? '',
            gegner: e.gegner ?? '',
            zeit: e.zeit_ms || 0,
            tempo: e.tempo ?? '',
            ergebnis: e.ergebnis ?? '',
            farbe: ichWeiss ? 'white' : 'black',
            fen,
            halbzug: ply,
            cp: w,
            erwartet: bestes,
            punkte,
            gespielt: makeSan(gb, parseUci(gespielt)!),
            gespielt_uci: gespielt,
            vorher: zuege.slice(0, ply),
            start: startFen,
          };
          neu++;
        }
      }
    }
    d.partien[e.id] = Math.floor(Date.now() / 1000);
    if (i % 10 === 9) await deps.save(d);
  }
  return neu;
}

// ------------------------------------------------------------------ Stand (Tablebase / Stockfish)
export interface Lage {
  lage?: 'gewinn' | 'remis' | 'verlust';
  quelle?: 'ende' | 'tablebase' | 'stockfish';
  dtm?: number | null;
  wert?: string;
  fehler?: string;
}
const LAGE_CACHE = new Map<string, Lage>();

const TB_URL = 'https://tablebase.lichess.ovh/standard?fen=';
export async function tbHolen(fen: string): Promise<{ category?: string; dtm?: number | null; moves?: { uci: string; category?: string }[] } | null> {
  try {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(TB_URL + encodeURIComponent(fen), { signal: ctl.signal });
    clearTimeout(tm);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/** es_lage_sf: wahrscheinlichstes Ergebnis laut WDL, ohne WDL ±1,0 */
export function lageSf(l: { cp: number; wdl?: [number, number, number] }, weiss: boolean): 'gewinn' | 'remis' | 'verlust' {
  if (l.wdl) {
    const [g, r, v] = weiss ? l.wdl : [l.wdl[2], l.wdl[1], l.wdl[0]];
    return g > r && g >= v ? 'gewinn' : v > r && v > g ? 'verlust' : 'remis';
  }
  const cp = weiss ? l.cp : -l.cp;
  return cp >= 100 ? 'gewinn' : cp <= -100 ? 'verlust' : 'remis';
}

/** Matt/Patt/zu wenig Material/Wiederholung/50 Züge (outcome(claim_draw=True) in python-chess) */
export function ausgang(b: Position, hist: string[]): { winner?: Color; grund: string } | null {
  if (b.isCheckmate()) return { winner: opposite(b.turn), grund: 'matt' };
  if (b.isInsufficientMaterial()) return { grund: 'material' };
  if (b.isStalemate()) return { grund: 'patt' };
  if (b.halfmoves >= 150) return { grund: '50' };
  const zahl = (k: string) => hist.filter((x) => x === k).length;
  const jetzt = epd(b);
  if (zahl(jetzt) >= 5) return { grund: 'wiederholung' };
  // Anspruch: 50 Züge oder dreifache Wiederholung (auch durch einen Zug)
  if (b.halfmoves >= 100) return { grund: '50' };
  const ziehbar: NormalMove[] = [];
  for (const [from, ds] of b.allDests()) for (const to of ds) ziehbar.push({ from, to });
  if (b.halfmoves >= 99)
    for (const m of ziehbar) {
      const p = b.board.get(m.from)!;
      if (p.role !== 'pawn' && !b.board.occupied.has(m.to)) return { grund: '50' };
    }
  if (zahl(jetzt) >= 3) return { grund: 'wiederholung' };
  for (const m of ziehbar) {
    const x = b.clone();
    x.play(m);
    if (zahl(epd(x)) >= 2) return { grund: 'wiederholung' };
  }
  return null;
}

/** es_lage: Gewinn, Remis oder Verlust für dich? Bis 7 Steine Tablebase, sonst Stockfish (0,5 s). */
export async function lage(fen: string, ich: 'w' | 'b', ev: Ev, hist?: string[]): Promise<Lage> {
  let b: Position;
  try {
    b = fromFen(fen);
  } catch {
    return { fehler: 'FEN' };
  }
  const weiss = ich !== 'b';
  const key = epd(b) + '|' + weiss;
  // Das Ende der Partie hängt auch vom Verlauf ab (Wiederholung, 50 Züge), gemerkt wird nur, was für die Stellung selbst gilt
  const o = ausgang(b, hist ?? [epd(b)]);
  if (o) return { lage: !o.winner ? 'remis' : (o.winner === 'white') === weiss ? 'gewinn' : 'verlust', quelle: 'ende' };
  const c = LAGE_CACHE.get(key);
  if (c) return c;
  let erg: Lage | null = null;
  if (b.board.occupied.size() <= 7) {
    const d = await tbHolen(fen);
    const kat = d?.category ?? '';
    if (kat && kat !== 'unknown') {
      let seite = ({ win: 1, 'maybe-win': 1, loss: -1, 'maybe-loss': -1 } as Record<string, number>)[kat] ?? 0; // cursed/blessed = Remis
      if ((b.turn === 'white') !== weiss) seite = -seite;
      erg = { lage: seite === 1 ? 'gewinn' : seite === -1 ? 'verlust' : 'remis', quelle: 'tablebase', dtm: d?.dtm ?? null };
    }
  }
  if (!erg) {
    try {
      const r = await ev(fen, 500);
      const l = r.lines[0] ?? { cp: r.cp };
      const cp = weiss ? r.cp : -r.cp;
      const mate = l.mate !== undefined ? (weiss ? l.mate : -l.mate) : undefined;
      erg = {
        lage: lageSf(l, weiss),
        quelle: 'stockfish',
        wert: mate !== undefined ? `#${mate}` : `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1)}`.replace('.', ','),
      };
    } catch (ex) {
      return { fehler: fehlerText(ex) };
    }
  }
  LAGE_CACHE.set(key, erg);
  return erg;
}

/** es_tb_zuege: bis 7 Steine alle Züge, die laut Tablebase das beste Ergebnis halten (höchstens 6) */
export async function tbZuege(fen: string): Promise<string[] | null> {
  const d = await tbHolen(fen);
  const zuege = (d?.moves ?? []).filter((z) => z.uci && z.category && z.category !== 'unknown');
  if (!zuege.length) return null;
  const rang: Record<string, number> = { loss: 0, 'maybe-loss': 1, 'blessed-loss': 2, draw: 3, 'cursed-win': 4, 'maybe-win': 5, win: 6 };
  const r = (z: { category?: string }) => rang[z.category!] ?? 9;
  const best = Math.min(...zuege.map(r));
  const gruppe = ({ 0: [0, 1], 1: [0, 1], 2: [2, 3, 4], 3: [2, 3, 4], 4: [2, 3, 4] } as Record<number, number[]>)[best] ?? [best];
  const b = fromFen(fen);
  // Tablebase schreibt Rochade als e1g1; Repertoire-/Brett-Züge sind chessops (König schlägt Turm) – Endspiele haben selten Rochaderecht
  return zuege.filter((z) => gruppe.includes(r(z))).slice(0, 6).map((z) => tbZugUci(b, z.uci!));
}

/** Tablebase-Zug (Rochade als e1g1) in chessops-Schreibweise (König schlägt Turm) */
export function tbZugUci(b: Position, uci: string): string {
  const m = parseUci(uci) as NormalMove | undefined;
  if (!m) return uci;
  const p = b.board.get(m.from);
  if (p?.role === 'king' && Math.abs((m.from & 7) - (m.to & 7)) === 2) {
    const rook = (m.to & 7) === 6 ? m.from - (m.from & 7) + 7 : m.from - (m.from & 7);
    return makeUci({ from: m.from, to: rook });
  }
  return uci;
}

// ------------------------------------------------------------------ Partie gegen Stockfish
export function brett(s: Spiel, bis = s.zuege.length): { b: Position; hist: string[] } {
  const b = fromFen(s.start);
  const hist = [epd(b)];
  for (const u of s.zuege.slice(0, bis)) {
    b.play(parseUci(u)!);
    hist.push(epd(b));
  }
  return { b, hist };
}

/** es_sicher_gewonnen: Gegner nur noch König, du Dame oder Turm, und er kann sie nicht schlagen */
export function sicherGewonnen(b: Position, hist: string[], ich: 'w' | 'b'): boolean {
  const ichF: Color = ich !== 'b' ? 'white' : 'black';
  const erF = opposite(ichF);
  const schwer = (x: Position) => x.board.pieces(ichF, 'queen').nonEmpty() || x.board.pieces(ichF, 'rook').nonEmpty();
  if (b.board[erF].size() !== 1 || !schwer(b) || ausgang(b, hist)) return false;
  if (b.turn === ichF) return true;
  for (const [from, ds] of b.allDests())
    for (const to of ds) {
      const x = b.clone();
      x.play({ from, to });
      if (!schwer(x)) return false;
    }
  return true;
}

/** _es_remis_fenster: 20 Züge ohne Schlagen/Bauernzug sind nur Remis, wenn die Lage dabei „remis“ blieb */
async function remisFenster(s: Spiel, ev: Ev, neuMax = 4): Promise<boolean> {
  let bekannt = 0;
  for (let k = 0; k <= 2 * ES_REMIS_ZUEGE; k++) {
    const { b, hist } = brett(s, s.zuege.length - k);
    const e = epd(b);
    let l = (LAGE_CACHE.get(e + '|true') ?? LAGE_CACHE.get(e + '|false'))?.lage;
    if (l === undefined && neuMax > 0) {
      neuMax--;
      l = (await lage(fenOf(b), 'w', ev, hist)).lage;
    }
    if (l !== undefined) {
      if (l !== 'remis') return false;
      bekannt++;
    }
  }
  return bekannt >= ES_REMIS_ZUEGE;
}

/** _sp_ende */
export async function ende(s: Spiel, ev: Ev): Promise<[string, string] | null> {
  const { b, hist } = brett(s);
  const o = ausgang(b, hist);
  if (!o) {
    if (Math.min(b.halfmoves, s.zuege.length) >= 2 * ES_REMIS_ZUEGE && (await remisFenster(s, ev))) return ['1/2-1/2', '20'];
    return null;
  }
  return [o.winner === 'white' ? '1-0' : o.winner === 'black' ? '0-1' : '1/2-1/2', o.grund];
}

export interface Stand {
  fen: string;
  start: string;
  zuege: string[];
  sans: string[];
  ich: 'w' | 'b';
  ergebnis: string;
  grund: string;
  endspiel: string;
  dranIch: boolean;
  letzter: string;
  schach: boolean;
  ziel?: number;
  pos: Position;
}

/** sp_stand: Ende erkennen und vermerken */
export async function stand(s: Spiel, d: EsData, ev: Ev): Promise<Stand> {
  const { b, hist } = brett(s);
  if (!s.ergebnis) {
    const e = await ende(s, ev);
    if (e) [s.ergebnis, s.grund] = e;
    else if (sicherGewonnen(b, hist, s.ich)) [s.ergebnis, s.grund] = [s.ich === 'w' ? '1-0' : '0-1', 'koenig_allein'];
  }
  const dranIch = (b.turn === 'white') === (s.ich === 'w') && !s.ergebnis;
  const sans: string[] = [];
  const bb = fromFen(s.start);
  for (const u of s.zuege) {
    const m = parseUci(u)!;
    sans.push(makeSan(bb, m));
    bb.play(m);
  }
  return {
    fen: fenOf(b),
    start: s.start,
    zuege: s.zuege,
    sans,
    ich: s.ich,
    ergebnis: s.ergebnis,
    grund: s.grund,
    endspiel: s.endspiel,
    dranIch,
    letzter: s.zuege.at(-1) ?? '',
    schach: b.isCheck(),
    ziel: d.aufgaben[s.endspiel]?.erwartet,
    pos: b,
  };
}

/** _sp_abschluss: Ergebnis vermerken, sobald die Partie zu Ende ist. true = Daten geändert */
export function abschluss(s: Spiel, d: EsData): boolean {
  if (!s.endspiel || !s.ergebnis || s.vermerkt) return false;
  s.vermerkt = true;
  const a = d.aufgaben[s.endspiel];
  if (!a) return false;
  let punkte = ({ '1-0': 1, '0-1': 0 } as Record<string, number>)[s.ergebnis] ?? 0.5;
  if (s.ich === 'b') punkte = 1 - punkte;
  const geschafft = punkte >= (a.erwartet ?? 1);
  a.versuche = (a.versuche ?? 0) + 1;
  const jetzt = Date.now() / 1000;
  if (geschafft) {
    a.geschafft = (a.geschafft ?? 0) + 1;
    a.zuletzt_geschafft = jetzt;
  }
  a.zuletzt = jetzt;
  a.letztes = geschafft ? 'ja' : 'nein';
  return true;
}

/** sp_neu: neue Partie; Ziel nach demselben Maß wie die Anzeige „Stand“ */
export async function neu(d: EsData, id: string, ev: Ev): Promise<Spiel | null> {
  const a = d.aufgaben[id];
  if (!a) return null;
  const s: Spiel = { start: a.fen, zuege: [], ich: a.farbe === 'white' ? 'w' : 'b', ergebnis: '', grund: '', endspiel: id, zeit: Date.now() / 1000 };
  const l = (await lage(a.fen, s.ich, ev)).lage;
  const ziel = l === 'gewinn' ? 1 : l === 'remis' ? 0.5 : undefined;
  if (ziel !== undefined && ziel !== a.erwartet) {
    a.erwartet = ziel;
    a.ziel_aus = l;
  }
  return s;
}

/** sp_zurueck: letzten eigenen Zug (und die Antwort der Engine) zurücknehmen */
export function zurueck(s: Spiel) {
  if (!s.zuege.length || s.vermerkt) return;
  s.ergebnis = '';
  s.grund = '';
  const weissAnfang = fromFen(s.start).turn === 'white';
  while (s.zuege.length) {
    s.zuege.pop();
    const weissDran = s.zuege.length % 2 === 0 ? weissAnfang : !weissAnfang;
    if (weissDran === (s.ich === 'w')) break;
  }
}

/** es_hinweis: Züge, die das Ergebnis halten (Tablebase bis 7 Steine, sonst Stockfish MultiPV 5, 0,8 s) */
export async function hinweis(fen: string, ich: 'w' | 'b', ev: Ev): Promise<{ von: string[]; zuege: string[] } | { fehler: string }> {
  const b = fromFen(fen);
  const weiss = ich === 'w';
  let zuege = b.board.occupied.size() <= 7 ? await tbZuege(fen) : null;
  if (!zuege) {
    let r: EvalResult;
    try {
      r = await ev(fen, 800, undefined, 5);
    } catch (ex) {
      return { fehler: fehlerText(ex) };
    }
    const lines = r.lines;
    if (!lines.length) return { fehler: 'Kein Zug.' };
    const bester = lines[0];
    const l0 = lageSf(bester, weiss);
    const pov = (cp: number) => (weiss ? cp : -cp) * (Math.abs(cp) >= MATE - 1000 ? 10 : 1); // Matt wie mate_score=100000
    const cp0 = pov(bester.cp);
    zuege = lines.filter((l) => l === bester || (lageSf(l, weiss) === l0 && cp0 - pov(l.cp) <= ES_HINWEIS_CP)).map((l) => l.u);
  }
  const von: string[] = [];
  for (const u of zuege) if (!von.includes(u.slice(0, 2))) von.push(u.slice(0, 2));
  return { von, zuege };
}
