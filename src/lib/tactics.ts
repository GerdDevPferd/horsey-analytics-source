// Taktik aus deinen Partien (wie taktik_suchen im alten Programm, eigene Umsetzung ähnlich dem Lichess-Puzzle-
// Generator): Stellen suchen, an denen die Gewinnchance des Spielers am Zug nach einem Fehler des Gegners stark steigt;
// dann muss jeder Zug der Lösung der einzige gute sein, sonst endet die Lösung. Motive werden erkannt.
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { fromFen } from './stellung';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci, opposite, squareFile, squareRank } from 'chessops/util';
import { attacks } from 'chessops/attacks';
import type { Color, NormalMove, Role } from 'chessops/types';
import type { GameEntry } from './games';
import { faelligAm, type CardState } from './trainer';
import { aendern, get, set } from './db';
import { gewinnchance } from './lc';

export const TK_MS = 1000; // Stockfish je geprüfter Stellung
export const TK_CURVE_MS = 150; // Schnellbewertung je Halbzug, wenn Lichess die Partie nicht analysiert hat
const SPRUNG = 30; // Gewinnchance steigt durch den Gegnerzug um mindestens so viele Prozentpunkte
const EINZIG = 35; // bester Zug mindestens so viele Prozentpunkte besser als der zweitbeste
const MIN_CP = 200;
const MAX_ZUEGE = 6;
const MATE = 10000;
const MATE_TH = MATE - 1000;
const KURZES_MATT = MATE - 5; // Matt-Aufgaben höchstens bis Matt in 5, längere Matts zählen wie jeder andere Gewinn
const GLEICH = 20; // so viele Prozentpunkte darf ein anderer Zug beim Lösen schlechter sein, ohne als Fehler zu zählen
export const ARTEN = ['verpasst', 'gefunden', 'gegner', 'fremd'] as const;
export type Art = (typeof ARTEN)[number];
export type Stufe = 'streng' | 'mittel' | 'locker';
const WERT: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

export interface Aufgabe {
  id: string;
  partie: string;
  link: string;
  gegner: string;
  zeit: number;
  tempo: string;
  farbe: 'white' | 'black'; // Seite, die die Aufgabe löst
  art: Art;
  gegner_fand: boolean | null;
  gespielt: string;
  gespielt_uci: string;
  fen0: string; // vor dem letzten Gegnerzug
  letzter: string;
  fen: string;
  loesung: string[];
  loesung_san: string[];
  matt: boolean;
  wert: number | null;
  wert0: number;
  halbzug: number;
  motive: string[];
  /** Lösung nachträglich gekürzt, weil danach mehrere Züge gewinnen (bleibt auch bei „Streng“ sichtbar) */
  gekuerzt?: boolean;
  /** letzter Zug zeigt nur noch den Gewinn nach einem Abtausch, dort gewinnen oft mehrere */
  schluss?: boolean;
  /** das Ende der Lösung ist auf einen offenen Abtausch geprüft */
  endeGeprueft?: boolean;
  /** fremde Partien und importierte Rätsel (Art „fremd“): Namen beider Seiten */
  weiss?: string;
  schwarz?: string;
  rating?: number;
}
export interface TacticsData {
  partien: Record<string, number>;
  aufgaben: Record<string, Aufgabe>;
  geloescht: Record<string, Aufgabe | number>;
  zeit?: number | string;
}
export interface TkSettings {
  stufe: Stufe;
  arten: Art[];
  blunder: boolean;
}
export const TK_DEFAULTS: TkSettings = { stufe: 'streng', arten: [...ARTEN], blunder: true };

const voll = (d: TacticsData = {} as TacticsData): TacticsData => {
  d.partien ??= {};
  d.aufgaben ??= {};
  d.geloescht ??= {};
  return d;
};
export async function loadTactics(): Promise<TacticsData> {
  return voll(await get<TacticsData>('tactics'));
}
/** Ändert den gespeicherten Stand in einem Zug (nicht eine Kopie von vorhin) und gibt ihn zurück */
export async function taktikAendern(f: (d: TacticsData) => void): Promise<TacticsData> {
  let d!: TacticsData;
  await aendern<TacticsData>('tactics', (alt) => {
    d = voll(alt);
    f(d);
    return d;
  });
  return d;
}
/** Während der Suche kann gelöscht, zurückgeholt, importiert oder gekürzt worden sein: Das Gespeicherte hat Vorrang. */
export function zusammenfuehren(d: TacticsData, gespeichert: TacticsData) {
  d.geloescht = { ...gespeichert.geloescht };
  d.partien = { ...gespeichert.partien, ...d.partien };
  Object.assign(d.aufgaben, gespeichert.aufgaben);
  for (const id of Object.keys(d.geloescht)) delete d.aufgaben[id];
}

const wc = (cp: number) => gewinnchance(cp, 2000);
const legalCount = (pos: Position) => {
  let n = 0;
  for (const [, d] of pos.allDests()) n += d.size();
  return n;
};
const isCapture = (pos: Position, m: NormalMove) => {
  const t = pos.board.get(m.to);
  return (!!t && t.color !== pos.turn) || (pos.board.get(m.from)?.role === 'pawn' && m.to === pos.epSquare);
};
export function material(pos: Position, color: Color): number {
  let s = 0;
  for (const sq of pos.board.occupied) {
    const p = pos.board.get(sq)!;
    s += WERT[p.role] * (p.color === color ? 1 : -1);
  }
  return s;
}

export type Eval = (fen: string, ms: number, moves?: string[], multipv?: number, depth?: number, auchZeit?: boolean) => Promise<{ cp: number; best: string | null; byMove: Record<string, number> }>;
interface Line {
  u: string;
  v: number; // aus Sicht der Seite am Zug
}
async function analyse(ev: Eval, pos: Position, ms: number, multipv = 2): Promise<Line[]> {
  const r = await ev(makeFen(pos.toSetup()), ms, undefined, Math.max(1, Math.min(multipv, legalCount(pos))));
  const s = pos.turn === 'white' ? 1 : -1;
  return Object.entries(r.byMove)
    .map(([u, cp]) => ({ u, v: cp * s }))
    .sort((a, b) => b.v - a.v);
}
function einzig(lines: Line[], pos: Position, matt: boolean): boolean {
  if (!lines.length) return false;
  if (legalCount(pos) === 1) return true;
  if (lines.length < 2) return false;
  const [b, z] = [lines[0].v, lines[1].v];
  // Nur ein kurzes Matt geht vor anderen Gewinnzügen. Sonst wäre im Endspiel ein Zug „der einzige“, bloß weil Stockfish
  // dort schon ein Matt in 19 sieht und beim gleich guten zweiten noch +8 (Leon 30.12.)
  if (b >= KURZES_MATT) return z >= MATE_TH ? b - z >= 3 : matt || wc(b) - wc(z) >= EINZIG;
  return wc(b) - wc(z) >= EINZIG;
}

/** Der Gegner schlägt gleich zurück (auf demselben Feld oder eine Figur), und Material ist dann noch kaum gewonnen: Die Lösung darf hier nicht enden. */
function nochOffen(start: Position, vorAntwort: Position, letzter: string, antwort: NormalMove): boolean {
  if (!isCapture(vorAntwort, antwort)) return false;
  const beute = vorAntwort.board.get(antwort.to);
  if (antwort.to !== (parseUci(letzter) as NormalMove).to && WERT[beute?.role ?? 'pawn'] < 3) return false;
  const nach = vorAntwort.clone();
  nach.play(antwort);
  return material(nach, start.turn) - material(start, start.turn) < 2;
}
/** Antwort des Gegners und ein Zug, der den Gewinn zeigt (Leon 30.12.: Txe3 Kxe3 f4+); leer, wenn nichts offen ist */
async function schlusszug(ev: Eval, start: Position, ende: Position, letzter: string, ms: number): Promise<string[]> {
  if (ende.isEnd()) return [];
  let kannSchlagen = false;
  for (const [from, ziele] of ende.allDests()) for (const to of ziele) kannSchlagen ||= isCapture(ende, { from, to });
  if (!kannSchlagen) return [];
  const [ant] = await analyse(ev, ende, ms / 2, 1);
  if (!ant || !nochOffen(start, ende, letzter, parseUci(ant.u) as NormalMove)) return [];
  const b = ende.clone();
  b.play(parseUci(ant.u)!);
  if (b.isEnd()) return [];
  const [zug] = await analyse(ev, b, ms);
  return zug && zug.v >= MIN_CP ? [ant.u, zug.u] : [];
}

async function loesung(ev: Eval, start: Position, ms: number, matt: boolean): Promise<[string[], number | null, boolean?]> {
  const bb = start.clone();
  const loes: string[] = [];
  let wert: number | null = null;
  while (!bb.isEnd()) {
    const lines = await analyse(ev, bb, ms);
    if (!lines.length) break;
    const w = lines[0].v;
    if (matt) {
      if (w < MATE_TH) return [[], null];
      if (loes.length && w < MATE - 1 && !einzig(lines, bb, true)) return [[], null];
    } else if (w < MIN_CP || !einzig(lines, bb, false)) break;
    if (Math.floor(loes.length / 2) + 1 > (matt ? 10 : MAX_ZUEGE)) {
      if (matt) return [[], null];
      break;
    }
    loes.push(lines[0].u);
    wert = w;
    bb.play(parseUci(lines[0].u)!);
    if (bb.isEnd()) break;
    const ant = await analyse(ev, bb, ms / 2, 1);
    if (!ant.length) break;
    loes.push(ant[0].u);
    bb.play(parseUci(ant[0].u)!);
  }
  if (loes.length && loes.length % 2 === 0) loes.pop();
  const end = start.clone();
  for (const u of loes) end.play(parseUci(u)!);
  if (matt && !end.isCheckmate()) return [[], null];
  const mehr = matt || !loes.length ? [] : await schlusszug(ev, start, end, loes[loes.length - 1], ms);
  return [[...loes, ...mehr], wert, mehr.length > 0];
}

function pinned(pos: Position, color: Color) {
  const p = pos.clone();
  p.turn = color;
  return p.ctx().blockers.intersect(pos.board[color]);
}

/** Motive der Lösung (vereinfachte Erkennung, wie _tk_motive). */
export function motive(start: Position, loes: string[], farbe: Color, matt: boolean, wert: number | null): string[] {
  const m = new Set<string>();
  const eigene = (loes.length + 1) >> 1;
  const gegner = opposite(farbe);
  if (matt) {
    m.add('matt');
    m.add(`matt${Math.min(eigene, 4)}`);
  }
  m.add(eigene <= 2 ? 'kurz' : 'lang');
  if (!matt) m.add(wert !== null && wert >= 600 ? 'vernichtend' : 'vorteil');
  const bb = start.clone();
  const startMat = material(bb, farbe);
  let tiefste = startMat;
  loes.forEach((u, i) => {
    const zug = parseUci(u) as NormalMove;
    if (i % 2 === 0) {
      const vorherPins = pinned(bb, gegner);
      if (i === 0 && loes.length === 1 && isCapture(bb, zug)) {
        const ziel = bb.board.get(zug.to);
        if (ziel && WERT[ziel.role] >= 3 && bb.kingAttackers(zug.to, gegner, bb.board.occupied).isEmpty()) m.add('haengend');
      }
      if (zug.promotion) m.add('umwandlung');
      const figur = bb.board.get(zug.from);
      // python-chess: Rochade e1g1 → Zielfeld des Königs (chessops schreibt König schlägt Turm)
      const rochade = figur?.role === 'king' && bb.board.get(zug.to)?.color === farbe;
      const to = rochade ? (squareFile(zug.to) > squareFile(zug.from) ? zug.from + 2 : zug.from - 2) : zug.to;
      bb.play(zug);
      const checkers = bb.ctx().checkers;
      if (checkers.size() >= 2) m.add('doppelschach');
      else if (checkers.nonEmpty() && !checkers.has(to)) m.add('abzug');
      // bb.attacks(zug.to_square): Angriffe der Figur, die jetzt auf dem Zielfeld steht; verglichen wird mit der gezogenen Figur
      const moved = bb.board.get(to);
      if (figur && !bb.isCheckmate()) {
        let ziele = 0;
        for (const sq of moved ? attacks(moved, to, bb.board.occupied) : []) {
          const p = bb.board.get(sq);
          if (p && p.color === gegner && p.role !== 'pawn') {
            if (p.role === 'king' || WERT[p.role] > WERT[figur.role] || bb.kingAttackers(sq, gegner, bb.board.occupied).isEmpty()) ziele++;
          }
        }
        if (ziele >= 2 && (bb.kingAttackers(to, gegner, bb.board.occupied).isEmpty() || figur.role === 'knight' || figur.role === 'pawn')) m.add('gabel');
      }
      if (figur && moved && ['bishop', 'rook', 'queen'].includes(figur.role)) {
        const pins = pinned(bb, gegner);
        for (const sq of pins) {
          const p = bb.board.get(sq)!;
          if (p.role !== 'king' && p.role !== 'pawn' && !vorherPins.has(sq) && attacks(moved, to, bb.board.occupied).has(sq)) m.add('fesselung');
        }
        for (const sq of attacks(moved, to, bb.board.occupied)) {
          const p = bb.board.get(sq);
          if (!p || p.color !== gegner || !['king', 'queen', 'rook'].includes(p.role)) continue;
          const dr = Math.sign(squareRank(sq) - squareRank(to));
          const df = Math.sign(squareFile(sq) - squareFile(to));
          let r = squareRank(sq) + dr;
          let f = squareFile(sq) + df;
          while (r >= 0 && r < 8 && f >= 0 && f < 8) {
            const q = bb.board.get(r * 8 + f);
            if (q) {
              if (q.color === gegner && q.role !== 'pawn' && WERT[q.role] < Math.max(WERT[p.role], p.role === 'king' ? 10 : 0)) m.add('spiess');
              break;
            }
            r += dr;
            f += df;
          }
        }
      }
    } else {
      bb.play(zug);
      tiefste = Math.min(tiefste, material(bb, farbe));
    }
  });
  if (tiefste <= startMat - 2) m.add('opfer');
  if (bb.isCheckmate()) {
    const k = bb.board.kingOf(bb.turn);
    if (k !== undefined && (squareRank(k) === 0 || squareRank(k) === 7)) {
      const vor = squareRank(k) === 0 ? 1 : -1;
      const feld: number[] = [];
      for (let f = Math.max(0, squareFile(k) - 1); f <= Math.min(7, squareFile(k) + 1); f++) feld.push((squareRank(k) + vor) * 8 + f);
      const own = (s: number) => bb.board.get(s)?.color === bb.turn;
      if (feld.every((s) => own(s) || bb.kingAttackers(s, farbe, bb.board.occupied).nonEmpty()) && feld.some(own)) m.add('grundreihe');
    }
  }
  return [...m].sort();
}

export interface SearchDeps {
  ev: Eval;
  aborted: () => boolean;
  progress: (text: { i: number; n: number; neu: number }) => void;
  save: (d: TacticsData) => Promise<void>;
  /** Partie mit fertigen Bewertungen, sonst jetzt gerechnet und für alle anderen Auswertungen gemerkt */
  bewerten?: (g: GameEntry) => Promise<GameEntry>;
}

/** Aufgaben aus allen noch nicht geprüften Partien suchen (neueste zuerst). */
export async function search(games: GameEntry[], d: TacticsData, deps: SearchDeps, fremd = false): Promise<number> {
  const offen = games.filter((g) => g.id && !(g.id in d.partien)).sort((a, b) => b.zeit_ms - a.zeit_ms);
  let neu = 0;
  for (let gi = 0; gi < offen.length && !deps.aborted(); gi++) {
    const g = offen[gi];
    deps.progress({ i: gi + 1, n: offen.length, neu });
    const zuege: string[] = [];
    const pos0 = Chess.default();
    for (const s of g.moves.split(' ').filter(Boolean)) {
      const m = parseSan(pos0, s);
      if (!m) break;
      zuege.push(makeUci(m));
      pos0.play(m);
    }
    if (zuege.length < 8) {
      d.partien[g.id] = 0;
      continue;
    }
    const ich: Color = g.farbe;
    // Bewertung vor jedem Halbzug (Sicht Weiß)
    let werte: (number | null)[];
    const evals = (g.evals?.length ? g : ((await deps.bewerten?.(g)) ?? g)).evals;
    if (deps.aborted()) break;
    if (evals && evals.length >= zuege.length - 1) {
      werte = zuege.map((_, p) => (p === 0 ? 20 : (evals[p - 1] ?? null)));
    } else {
      werte = [];
      const b = Chess.default();
      for (const u of zuege) {
        if (deps.aborted()) break;
        werte.push((await deps.ev(makeFen(b.toSetup()), TK_CURVE_MS, undefined, 1, 11, true)).cp); // Limit(depth=11, time=0.15)
        b.play(parseUci(u)!);
      }
      if (deps.aborted()) break;
    }
    const gesperrt: Record<Color, number> = { white: -1, black: -1 };
    const letzte: Record<Color, [number, string] | null> = { white: null, black: null };
    const b = Chess.default();
    let prev: Position | null = null;
    for (let ply = 0; ply < zuege.length && !deps.aborted(); ply++) {
      const farbe = b.turn;
      const gespielt = zuege[ply];
      const wj = werte[ply];
      const wv = werte[ply - 1];
      if (ply >= 2 && ply > gesperrt[farbe] && wj !== null && wj !== undefined && wv !== null && wv !== undefined && prev) {
        const jetzt = farbe === 'white' ? wj : -wj;
        const vorher = farbe === 'white' ? wv : -wv;
        if (jetzt >= MIN_CP - 50 && wc(jetzt) - wc(vorher) >= SPRUNG - 10 && (vorher <= 350 || jetzt >= MATE_TH) && legalCount(b) >= 2) {
          const pid = `${g.id}:${ply}`;
          const lines = await analyse(deps.ev, b, TK_MS);
          let ok = lines.length > 0 && einzig(lines, b, lines[0].v >= KURZES_MATT);
          let w0 = 0;
          let bester = '';
          const letzter = zuege[ply - 1];
          if (ok) {
            bester = lines[0].u;
            w0 = lines[0].v;
            ok = w0 >= MIN_CP;
            const bm = parseUci(bester) as NormalMove;
            const lm = parseUci(letzter) as NormalMove;
            if (ok && isCapture(b, bm) && bm.to === lm.to && isCapture(prev, lm)) ok = false; // bloßes Zurückschlagen
            if (ok && w0 < KURZES_MATT) {
              const vi = await analyse(deps.ev, prev, TK_MS / 2, 1);
              if (vi.length) {
                const vw = -vi[0].v;
                ok = vw <= 300 && wc(w0) - wc(vw) >= SPRUNG;
              }
            }
            if (ok && letzte[farbe] && letzte[farbe]![0] === ply - 2 && letzte[farbe]![1] === bester) {
              ok = false; // dieselbe Taktik einen Zug später noch einmal
              letzte[farbe] = [ply, bester];
            }
          }
          if (ok) {
            const matt = w0 >= KURZES_MATT;
            const [loes, wert, schluss] = await loesung(deps.ev, b, TK_MS, matt);
            if (loes.length) {
              let gefunden = gespielt === loes[0];
              if (matt && !gefunden) {
                const x = b.clone();
                x.play(parseUci(gespielt)!);
                gefunden = x.isCheckmate();
              }
              const art: Art = fremd ? 'fremd' : farbe === ich ? (gefunden ? 'gefunden' : 'verpasst') : 'gegner';
              const sans: string[] = [];
              const bb = b.clone();
              for (const u of loes) {
                const mv = parseUci(u)!;
                sans.push(makeSan(bb, mv));
                bb.play(mv);
              }
              letzte[farbe] = [ply, loes[0]];
              if (!(pid in d.geloescht)) {
                d.aufgaben[pid] = {
                  id: pid,
                  partie: g.id,
                  link: g.link,
                  gegner: g.gegner,
                  zeit: g.zeit_ms,
                  tempo: g.tempo,
                  farbe,
                  art,
                  gegner_fand: art === 'gegner' ? gefunden : null,
                  gespielt: makeSan(b, parseUci(gespielt)!),
                  gespielt_uci: gespielt,
                  fen0: makeFen(prev.toSetup()),
                  letzter,
                  fen: makeFen(b.toSetup()),
                  loesung: loes,
                  loesung_san: sans,
                  matt,
                  wert,
                  wert0: w0,
                  halbzug: ply,
                  motive: motive(b, loes, farbe, matt, wert),
                  endeGeprueft: true,
                  ...(schluss ? { schluss } : {}),
                  ...(fremd ? { weiss: g.gegner.split(' – ')[0], schwarz: g.gegner.split(' – ')[1] ?? '?' } : {}),
                };
                neu++;
              }
              if (gefunden) gesperrt[farbe] = ply + loes.length - 1;
            }
          }
        }
      }
      prev = b.clone();
      b.play(parseUci(gespielt)!);
    }
    if (deps.aborted()) break;
    d.partien[g.id] = Math.floor(Date.now() / 1000);
    if (gi % 10 === 9) await deps.save(d);
  }
  return neu;
}

/** Anderer Zug als in der Lösung: „gleich“ = zählt als gelöst, „gewinnt“ = gewinnt klar, aber gesucht ist ein Matt */
export type Urteil = 'gleich' | 'gewinnt' | 'falsch';
export async function andererZug(ev: Eval, a: Aufgabe, fen: string, loesungszug: string, zug: string): Promise<Urteil> {
  const { byMove } = await ev(fen, TK_MS, [loesungszug, zug]);
  if (!(loesungszug in byMove) || !(zug in byMove)) return 'falsch';
  const s = a.farbe === 'white' ? 1 : -1;
  const [l, z] = [byMove[loesungszug] * s, byMove[zug] * s];
  if (z < MIN_CP || wc(l) - wc(z) > GLEICH) return 'falsch';
  // Ist das Matt noch weit weg, zählt es wie jeder andere Gewinn
  return !a.matt || l < KURZES_MATT || (z >= MATE_TH && l - z < 3) ? 'gleich' : 'gewinnt';
}

/** Mehrere Züge gewinnen ab Halbzug `schritt` der Lösung: Sie endet dann schon beim eigenen Zug davor. Hat der Gegner
 *  dort gerade zurückgeschlagen, bleibt dieser eine Zug noch dabei, denn erst er zeigt den Gewinn. */
export function kuerzen(a: Aufgabe, schritt: number): Aufgabe {
  if (a.matt || a.partie === 'import' || schritt < 2 || schritt >= a.loesung.length) return a;
  const start = fromFen(a.fen);
  const b = start.clone();
  for (const u of a.loesung.slice(0, schritt - 1)) b.play(parseUci(u)!);
  const offen = nochOffen(start, b, a.loesung[schritt - 2], parseUci(a.loesung[schritt - 1]) as NormalMove);
  const n = offen ? schritt + 1 : schritt - 1;
  if (n === a.loesung.length) return a;
  const { schluss: _, ...rest } = a;
  const loesung = a.loesung.slice(0, n);
  return { ...rest, loesung, loesung_san: a.loesung_san.slice(0, n), motive: motive(start, loesung, a.farbe, false, a.wert ?? a.wert0), gekuerzt: true, ...(offen ? { schluss: true } : {}) };
}
export async function ersetzen(a: Aufgabe, neu: Aufgabe): Promise<Aufgabe> {
  if (neu === a) return a;
  await taktikAendern((d) => {
    if (a.id in d.aufgaben) d.aufgaben[a.id] = neu;
  });
  return neu;
}
export const kuerzenUndSpeichern = (a: Aufgabe, schritt: number) => ersetzen(a, kuerzen(a, schritt));

/** Aufgaben von vor dem 30.12. enden manchmal mitten im Abtausch. Einmal je Aufgabe prüfen und den Schlusszug ergänzen. */
export const endeOffen = (a: Aufgabe) => !a.endeGeprueft && !a.matt && a.partie !== 'import';
export async function endeErgaenzen(ev: Eval, a: Aufgabe): Promise<Aufgabe> {
  if (!endeOffen(a)) return a;
  const start = fromFen(a.fen);
  const b = start.clone();
  for (const u of a.loesung) b.play(parseUci(u)!);
  const mehr = await schlusszug(ev, start, b, a.loesung[a.loesung.length - 1], TK_MS);
  const neu: Aufgabe = { ...a, endeGeprueft: true };
  if (mehr.length) {
    neu.loesung = [...a.loesung, ...mehr];
    neu.loesung_san = sans(neu);
    neu.motive = motive(start, neu.loesung, a.farbe, false, a.wert ?? a.wert0);
    neu.schluss = true;
  }
  return neu;
}

/** Klarer Blunder: Matt in 1 oder Gewinn einer gedeckten Figur mit einem Zug (mind. 3 Bauern). */
export function isBlunder(a: Aufgabe): boolean {
  if (a.loesung.length !== 1 && !(a.schluss && a.loesung.length === 3)) return false;
  if (a.matt) return true;
  const b = fromFen(a.fen);
  const m = parseUci(a.loesung[0]) as NormalMove;
  if (!m || !isCapture(b, m) || (a.wert0 ?? a.wert ?? 0) < 300) return false;
  return b.kingAttackers(m.to, opposite(b.turn), b.board.occupied).nonEmpty();
}

/** Aufgaben nach der Strenge (gespeichert wird alles, gefiltert beim Üben). */
export function visible(d: TacticsData, s: TkSettings): Aufgabe[] {
  const all = Object.values(d.aufgaben);
  if (s.stufe === 'locker') return all;
  const out: Aufgabe[] = [];
  for (const a of all) {
    if (a.partie === 'import') {
      out.push(a); // importierte Rätsel sind schon ausgewählt
      continue;
    }
    const eigene = (a.loesung.length + 1) >> 1;
    if (s.blunder && isBlunder(a)) {
      out.push(a);
      continue;
    }
    if (!a.matt && eigene < 2 && !a.gekuerzt) continue;
    if (s.stufe === 'streng' && a.matt && eigene === 1) continue;
    let b: Position;
    try {
      b = fromFen(a.fen);
    } catch {
      continue;
    }
    const mat = material(b, b.turn);
    if (mat > 0) continue;
    const w0 = a.wert0 ?? a.wert ?? 0;
    if (!a.matt && w0 < 400 && mat > -1) continue;
    out.push(a);
  }
  if (s.stufe !== 'streng') return out;
  const first = new Map<string, Aufgabe>();
  for (const a of out) {
    const f = first.get(a.partie);
    if (!f || a.halbzug < f.halbzug) first.set(a.partie, a);
  }
  return [...first.values()];
}

/** Zug in chessops-Schreibweise (Rochade = König schlägt Turm), auch für alte Aufgaben mit e1g1. */
export function norm(fen: string, u: string): string {
  const m = parseUci(u);
  return m ? makeUci(normalizeMove(fromFen(fen), m)) : u;
}

/** Alte repertoire_tactics.json übernehmen (Aufgaben, Gelöschte, geprüfte Partien). */
export function importOld(d: TacticsData, old: Partial<TacticsData>): number {
  let n = 0;
  for (const [k, v] of Object.entries(old.partien ?? {})) if (!(k in d.partien)) d.partien[k] = v;
  for (const [k, v] of Object.entries(old.geloescht ?? {})) d.geloescht[k] ??= v;
  for (const [k, a] of Object.entries(old.aufgaben ?? {})) {
    if (k in d.aufgaben || k in d.geloescht) continue;
    // Lösung in chessops-Schreibweise
    try {
      const b = fromFen(a.fen);
      a.loesung = a.loesung.map((u) => {
        const x = norm(makeFen(b.toSetup()), u);
        b.play(parseUci(x)!);
        return x;
      });
      if (a.gespielt_uci) a.gespielt_uci = norm(a.fen, a.gespielt_uci);
      if (a.letzter && a.fen0) a.letzter = norm(a.fen0, a.letzter);
    } catch {
      continue;
    }
    d.aufgaben[k] = a;
    n++;
  }
  return n;
}

export async function loadTkSettings(): Promise<TkSettings> {
  const s = { ...TK_DEFAULTS, ...((await get<Partial<TkSettings>>('tk-settings')) ?? {}) };
  s.arten = s.arten.filter((a) => (ARTEN as readonly string[]).includes(a));
  if (!s.arten.length) s.arten = [...ARTEN]; // tk_arten: leer = alle
  // alte Einstellung „alle drei“ schließt die neue Art „fremd“ mit ein
  if (['verpasst', 'gefunden', 'gegner'].every((x) => s.arten.includes(x as Art)) && !s.arten.includes('fremd')) s.arten.push('fremd');
  return s;
}
export const saveTkSettings = (s: TkSettings) => set('tk-settings', { stufe: s.stufe, arten: [...s.arten], blunder: s.blunder });

type Karten = Record<string, CardState>;

/** tk_liste: fällige zuerst (nach Fälligkeit), dann neue (neueste Partie zuerst). */
export function liste(d: TacticsData, s: TkSettings, karten: Karten): Aufgabe[] {
  const jetzt = Date.now() / 1000;
  const faellig: [number, Aufgabe][] = [];
  const neu: Aufgabe[] = [];
  for (const a of visible(d, s)) {
    if (!s.arten.includes(a.art)) continue;
    const x = karten['taktik|' + a.id];
    if (!x) neu.push(a);
    else if (faelligAm(x) <= jetzt) faellig.push([faelligAm(x), a]);
  }
  return [...faellig.sort((p, q) => p[0] - q[0]).map(([, a]) => a), ...neu.sort((p, q) => q.zeit - p.zeit || p.halbzug - q.halbzug)];
}

/** tk_zahlen */
export function zahlen(d: TacticsData, s: TkSettings, karten: Karten) {
  const jetzt = Date.now() / 1000;
  const alle = visible(d, s).filter((a) => s.arten.includes(a.art));
  const gel = alle.filter((a) => 'taktik|' + a.id in karten);
  const faellig = gel.filter((a) => faelligAm(karten['taktik|' + a.id]) <= jetzt).length;
  return { aufgaben: alle.length, neu: alle.length - gel.length, faellig, gelernt: gel.length };
}

/** Lösung als SAN ab der Aufgabenstellung */
export function sans(a: Aufgabe): string[] {
  const b = fromFen(a.fen);
  const out: string[] = [];
  for (const u of a.loesung) {
    const m = parseUci(u);
    if (!m || !b.isLegal(m)) break;
    out.push(makeSan(b, m));
    b.play(m);
  }
  return out;
}

/** _tk_info: Weiß/Schwarz-Namen, Datum, gespielter Zug, Motive */
export function info(a: Aufgabe, ich: string) {
  let gespielt = a.gespielt ?? '';
  if (a.gespielt_uci) {
    try {
      const b = fromFen(a.fen);
      const m = parseUci(a.gespielt_uci);
      if (m && b.isLegal(m)) gespielt = makeSan(b, m);
    } catch {
      /* alter Text bleibt */
    }
  }
  if (a.art === 'fremd') return { weiss: a.weiss ?? '?', schwarz: a.schwarz ?? '?', gespielt, zuege: (a.loesung.length + 1) >> 1 };
  const meine = a.art === 'verpasst' || a.art === 'gefunden' ? a.farbe : a.farbe === 'white' ? 'black' : 'white';
  const gegnerName = a.gegner || '?';
  const [weiss, schwarz] = meine === 'white' ? [ich, gegnerName] : [gegnerName, ich];
  return { weiss, schwarz, gespielt, zuege: (a.loesung.length + 1) >> 1 };
}

/** Datum „Stand“: alte Daten haben Text (TT.MM.JJJJ HH:MM), neue eine Zeit in ms. */
export function zeitText(z: number | string | undefined, en: boolean): string {
  if (z === undefined || z === '') return '';
  if (typeof z === 'string') return z;
  const d = new Date(z);
  const p = (n: number) => String(n).padStart(2, '0');
  return en ? `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` : `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** taktik_pgn_export: Startstellung vor dem letzten Gegnerzug, Lösung als Hauptlinie, gespielter Zug als Nebenvariante. */
export function pgnExport(d: TacticsData, s: TkSettings, nurSichtbar: boolean, ich: string, en: boolean, motivName: (m: string) => string): string[] {
  let aufgaben = nurSichtbar ? visible(d, s).filter((a) => s.arten.includes(a.art)) : Object.values(d.aufgaben);
  aufgaben = [...aufgaben].sort((a, b) => -(a.zeit || 0) + (b.zeit || 0) || (a.halbzug ?? 0) - (b.halbzug ?? 0));
  const ART: Record<string, [string, string]> = { verpasst: ['verpasst', 'missed'], gefunden: ['gefunden', 'found'], gegner: ['Gegner', 'opponent'], fremd: ['fremd', 'other games'] };
  const out: string[] = [];
  for (const a of aufgaben) {
    try {
      const b0 = fromFen(a.fen0);
      const p = (n: number) => String(n).padStart(2, '0');
      const dt = a.zeit ? new Date(a.zeit) : null;
      const datum = dt ? `${dt.getFullYear()}.${p(dt.getMonth() + 1)}.${p(dt.getDate())}` : '????.??.??';
      const motive = (a.motive ?? []).map(motivName).filter(Boolean);
      const art = (ART[a.art] ?? [a.art, a.art])[en ? 1 : 0];
      const zusatz = art + (a.tempo ? ', ' + a.tempo : '');
      const weissIch = (a.farbe === 'white') !== (a.art === 'gegner');
      const H: [string, string][] = [
        ['Event', (en ? 'Tactic' : 'Taktik') + ` (${zusatz})` + (motive.length ? ': ' + motive.join(', ') : '')],
        ['Site', a.link || '?'],
        ['Date', datum],
        ['Round', '?'],
        ['White', weissIch ? ich || '?' : a.gegner || '?'],
        ['Black', weissIch ? a.gegner || '?' : ich || '?'],
        ['Result', '*'],
        ['FEN', makeFen(b0.toSetup())],
        ['SetUp', '1'],
        ['Orientation', a.farbe],
      ];
      // Züge: letzter Gegnerzug, dann die Lösung; der gespielte Zug als Variante zum ersten Lösungszug
      const pos = b0.clone();
      const teile: string[] = [];
      const nr = (q: Position, erster: boolean) => (q.turn === 'white' ? `${q.fullmoves}. ` : erster ? `${q.fullmoves}... ` : '');
      const lm = parseUci(a.letzter)!;
      teile.push(nr(pos, true) + makeSan(pos, lm));
      pos.play(lm);
      const loesKom = `{ ${en ? 'Solution' : 'Lösung'}${motive.length ? ' – ' + motive.join(', ') : ''} }`;
      const gesp = a.gespielt_uci;
      a.loesung.forEach((u, i) => {
        const m = parseUci(u)!;
        const vor = pos.clone();
        teile.push(nr(pos, false) + makeSan(pos, m));
        pos.play(m);
        if (i === 0) {
          teile.push(loesKom);
          if (gesp && gesp !== a.loesung[0] && a.art !== 'gefunden') {
            const gm = parseUci(gesp);
            if (gm && vor.isLegal(gm)) teile.push(`( ${nr(vor, true)}${makeSan(vor, gm)} { ${en ? 'Played in the game' : 'In der Partie gespielt'} } )`);
          }
          if (pos.turn === 'black' && i + 1 < a.loesung.length) teile.push(`${pos.fullmoves}...`);
        }
      });
      teile.push('*');
      out.push(H.map(([k, v]) => `[${k} "${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`).join('\n') + '\n\n' + teile.join(' '));
    } catch {
      /* übersprungen */
    }
  }
  return out;
}

/** Lichess-Rätsel übernehmen (Art „fremd“): erster Zug = Zug des Gegners, danach die Lösung. */
export function importRaetsel(d: TacticsData, liste: { id: string; fen: string; moves: string[]; rating: number; themes: string[]; link: string }[]): number {
  let n = 0;
  for (const r of liste) {
    const id = 'lp-' + r.id;
    if (id in d.aufgaben || id in d.geloescht) continue;
    try {
      const b0 = fromFen(r.fen);
      const lm = normalizeMove(b0, parseUci(r.moves[0])!);
      if (!b0.isLegal(lm)) continue;
      const b = b0.clone();
      b.play(lm);
      const farbe = b.turn;
      const fen = makeFen(b.toSetup());
      const loes: string[] = [];
      const sans: string[] = [];
      const bb = b.clone();
      for (const u of r.moves.slice(1)) {
        const m = normalizeMove(bb, parseUci(u)!);
        if (!bb.isLegal(m)) throw new Error('illegal');
        loes.push(makeUci(m));
        sans.push(makeSan(bb, m));
        bb.play(m);
      }
      const matt = r.themes.some((x) => x.startsWith('mate'));
      d.aufgaben[id] = {
        id,
        partie: 'import',
        link: r.link,
        gegner: '',
        zeit: Date.now(),
        tempo: r.rating ? `Rating ${r.rating}` : '',
        farbe,
        art: 'fremd',
        gegner_fand: null,
        gespielt: '',
        gespielt_uci: '',
        fen0: r.fen,
        letzter: makeUci(lm),
        fen,
        loesung: loes,
        loesung_san: sans,
        matt,
        wert: null,
        wert0: matt ? MATE : 1000,
        halbzug: 0,
        motive: motive(b, loes, farbe, matt, null),
        weiss: farbe === 'white' ? 'Lichess-Rätsel ' + r.id : '?',
        schwarz: farbe === 'black' ? 'Lichess-Rätsel ' + r.id : '?',
        rating: r.rating,
      };
      n++;
    } catch {
      /* fehlerhafte Zeile überspringen */
    }
  }
  return n;
}
