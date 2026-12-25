// Regel-Gegner nach Leons „Schachblatt“: Der Gegner geht die Regeln von oben nach unten durch und nimmt den ersten Zug,
// den eine Regel vorgibt. Er denkt höchstens bis zur nächsten Antwort voraus (Ausnahme: Taktiken, die brauchen den
// eigenen Folgezug). Zufall nur bei echtem Gleichstand; ohne Zufall entscheidet die feste Reihenfolge (UCI-Sortierung).
// Levels bauen aufeinander auf: 1 Grundlagen · 2 Ausführliche Schlagregel · 3 Gute Orte · 4 Bauern · 5 Letzte Kniffe ·
// 6 Prinzipien (entscheiden zwischen gleich guten Zügen, siehe prinzipWahl) + Eröffnungsbuch.
import { Chess } from 'chessops/chess';
import { SquareSet } from 'chessops/squareSet';
import { attacks, ray } from 'chessops/attacks';
import { makeUci, opposite, squareFile, squareRank } from 'chessops/util';
import type { Color, NormalMove, Role, Square } from 'chessops/types';
import { makeFen } from 'chessops/fen';
import { BUCH } from './buch';

export type Level = 1 | 2 | 3 | 4 | 5 | 6;
export const LEVELS: Level[] = [1, 2, 3, 4, 5, 6];
/** Nur für Tests: einzelne Regeln abschalten (Namen siehe an()) */
export const TEST = { aus: new Set<string>() };
/** für die Dauer eines waehle()-Aufrufs abgeschaltete Regeln (Stufen unter Level 2) */
let AUS_JETZT: ReadonlySet<string> = new Set();
const an = (id: string) => !TEST.aus.has(id) && !AUS_JETZT.has(id);
/** Grob geschätzte Stärke (Turnier 13.12.: je 24 Partien gegen Maia 1100/1500/1900, ± etwa 100) */
export const ELO: Record<Level, number> = { 1: 800, 2: 1350, 3: 1500, 4: 1550, 5: 1550, 6: 1650 };

export type TaktikTyp = 'schachSchlag' | 'gabel' | 'spiess' | 'fesselung' | 'abzug' | 'ueberlastung' | 'hinlenkung';

/** Regel-Kennung → Texte in i18n unter rg.r.<id> (Begründung mit Platzhaltern) und rg.n.<id> (Name). */
export type RegelId =
  | 'einziger'
  | 'zufall'
  | 'matt'
  | 'mattAbwehr'
  | 'angreiferSchlagen'
  | 'abtausch'
  | 'rochade'
  | 'mittelbauer'
  | 'springer'
  | 'laeufer'
  | 'figurVerbessern'
  | 'buch'
  | 'plan'
  | 'mattDame'
  | 'mattTurm'
  | 'koenigHeran'
  | 'schlagen'
  | 'taktik'
  | 'wegziehen'
  | 'decken'
  | 'tuermeDoppeln'
  | 'koenigMitte'
  | 'freibauerVor'
  | 'freibauerTurm'
  | 'freibauerKoenig'
  | 'freibauerAbwehrTurm'
  | 'freibauerBlockade'
  | 'bauernAngreifen'
  | 'bauerSchlagen'
  | 'bauerMitte'
  | 'bauer'
  | 'mitte'
  | 'notfall'
  | 'l6';

export interface Entscheidung {
  move: NormalMove;
  uci: string;
  regel: RegelId;
  /** Level, auf dem die Regel ins Blatt kommt (für die Farbe) */
  level: Level;
  /** Platzhalter für den Begründungstext; Figuren als Rolle, Felder als Name */
  p: Record<string, string | number>;
  /** wie viele Züge die Regel gleich gut fand (>1 = Gleichstand, entschieden durch „Zur Mitte“ bzw. Zufall) */
  gleich: number;
  zufall: boolean;
  /** alle Züge, die die Regel gleich gut fand (UCI), vor dem Gleichstandsbrecher */
  auch: string[];
  /** Stellung vor dem Zug (für die Namen der anderen Züge in der Begründung) */
  fen?: string;
}

export const WERT: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const SEEWERT: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };
const MATT = 1000;

export const feld = (s: Square) => 'abcdefgh'[squareFile(s)] + (squareRank(s) + 1);
const sq = (n: string): Square => (n.charCodeAt(0) - 97) + 8 * (Number(n[1]) - 1);
const spiegel = (s: Square, c: Color): Square => (c === 'white' ? s : s ^ 56);
/** Reihe aus Sicht der Farbe (0 = eigene Grundreihe) */
const reihe = (s: Square, c: Color) => (c === 'white' ? squareRank(s) : 7 - squareRank(s));
const randAbstand = (s: Square) => Math.min(squareFile(s), 7 - squareFile(s), squareRank(s), 7 - squareRank(s));

// ---------- Grundlagen ----------

export function zuege(pos: Chess): NormalMove[] {
  const out: NormalMove[] = [];
  for (const [from, dests] of pos.allDests()) {
    const p = pos.board.get(from)!;
    for (const to of dests) {
      // Rochade: chessops liefert König→Turm; das ist die Form, die play() versteht
      if (p.role === 'pawn' && (squareRank(to) === 0 || squareRank(to) === 7)) out.push({ from, to, promotion: 'queen' });
      else out.push({ from, to });
    }
  }
  return out.sort((a, b) => makeUci(a).localeCompare(makeUci(b)));
}

const nach = (pos: Chess, m: NormalMove) => {
  const p = pos.clone();
  p.play(m);
  return p;
};

const istRochade = (pos: Chess, m: NormalMove) => pos.board.king.has(m.from) && (pos.board[pos.turn].has(m.to) || Math.abs(m.to - m.from) === 2);
const istSchlag = (pos: Chess, m: NormalMove) =>
  (pos.board[opposite(pos.turn)].has(m.to)) || (pos.board.pawn.has(m.from) && m.to === pos.epSquare);
const opfer = (pos: Chess, m: NormalMove): Role | undefined => {
  const p = pos.board.get(m.to);
  if (p && p.color !== pos.turn) return p.role;
  if (pos.board.pawn.has(m.from) && m.to === pos.epSquare) return 'pawn';
  return undefined;
};
/** Zielfeld für Anzeige (Rochade: König-Zielfeld) */
const zielFeld = (pos: Chess, m: NormalMove): Square =>
  istRochade(pos, m) ? (m.to > m.from ? m.from + 2 : m.from - 2) : m.to;

export function material(pos: Chess, c: Color): number {
  let s = 0;
  for (const s2 of pos.board[c]) s += WERT[pos.board.getRole(s2)!];
  return s;
}
const bilanz = (pos: Chess, c: Color) => material(pos, c) - material(pos, opposite(c));

const angreifer = (pos: Chess, s: Square, farbe: Color, occ: SquareSet) => pos.kingAttackers(s, farbe, occ).intersect(occ);

/** Static Exchange Evaluation: Gewinn für die Seite, die von from nach to schlägt (Abtausch bis zum Ende, jede Seite darf aufhören). */
export function see(pos: Chess, from: Square, to: Square): number {
  const b = pos.board;
  const p = b.get(from);
  if (!p) return 0;
  const ziel = b.get(to);
  const gain: number[] = [ziel ? SEEWERT[ziel.role] : (p.role === 'pawn' && to === pos.epSquare ? 1 : 0)];
  let occ = b.occupied.without(from);
  let wert = SEEWERT[p.role];
  let seite = opposite(p.color);
  let d = 0;
  for (;;) {
    d++;
    gain[d] = wert - gain[d - 1];
    const atk = angreifer(pos, to, seite, occ);
    if (atk.isEmpty()) break;
    let best: Square | undefined;
    let bw = Infinity;
    for (const a of atk) {
      const w = SEEWERT[b.getRole(a)!];
      if (w < bw) { bw = w; best = a; }
    }
    // König darf nur als letzter schlagen
    if (bw === 100 && angreifer(pos, to, opposite(seite), occ.without(best!)).nonEmpty()) break;
    wert = bw;
    occ = occ.without(best!);
    seite = opposite(seite);
  }
  while (--d > 0) gain[d - 1] = -Math.max(-gain[d - 1], gain[d]);
  return Math.min(gain[0], 100);
}

export const istFreibauer = (pos: Chess, s: Square): boolean => {
  const p = pos.board.get(s);
  if (!p || p.role !== 'pawn') return false;
  const f = squareFile(s);
  const r = squareRank(s);
  for (const g of pos.board.pieces(opposite(p.color), 'pawn')) {
    if (Math.abs(squareFile(g) - f) > 1) continue;
    if (p.color === 'white' ? squareRank(g) > r : squareRank(g) < r) return false;
  }
  return true;
};

const damenWeg = (pos: Chess) => pos.board.queen.isEmpty();
const endspiel = (pos: Chess) => {
  if (!damenWeg(pos)) return false;
  for (const c of ['white', 'black'] as Color[]) {
    let n = 0;
    for (const s of pos.board[c]) if (!pos.board.pawn.has(s) && !pos.board.king.has(s)) n++;
    if (n > 2) return false;
  }
  return true;
};

/** L4: Für Bauern gilt die Schlagregel nur, wenn sie eine Figur bedrohen, Freibauern sind oder auf den Linien c–f stehen. */
const bauerZaehlt = (pos: Chess, s: Square): boolean => {
  const p = pos.board.get(s);
  if (!p || p.role !== 'pawn') return true;
  const f = squareFile(s);
  if (f >= 2 && f <= 5) return true;
  if (istFreibauer(pos, s)) return true;
  const feinde = pos.board[opposite(p.color)].diff(pos.board.pawn).diff(pos.board.king);
  return attacks(p, s, pos.board.occupied).intersects(feinde);
};

interface Verlust { wert: number; feld?: Square; matt?: boolean }


/**
 * Was kann der Gegner (am Zug in pos) im nächsten Zug gewinnen? Höchster SEE-Gewinn über seine legalen Schlagzüge,
 * Matt in 1 zählt als MATT. Ab Level 4 zählen „unwichtige“ Bauern nicht.
 */
function gegnerGewinn(pos: Chess, level: Level, mattPruefen: boolean): Verlust {
  let best: Verlust = { wert: 0 };
  const zz = zuege(pos);
  for (const m of zz) {
    const op = opfer(pos, m);
    if (op) {
      if (level === 1) {
        // Level 1 kennt noch keine Figurenwerte: bedroht ist nur eine ungedeckte Figur
        const gedeckt = angreifer(pos, m.to, opposite(pos.turn), pos.board.occupied.without(m.from)).nonEmpty();
        if (!gedeckt) best = { wert: Math.max(best.wert, 1), feld: best.wert >= 1 ? best.feld : m.to };
        continue;
      }
      // Stufe „Figurenwerte“: nur der Abtausch auf dem einen Feld (SEE), noch keine Schlagfolgen über das Brett
      if (!an('ruhe')) {
        const g = see(pos, m.from, m.to);
        if (g > best.wert) best = { wert: g, feld: m.to };
        continue;
      }
      // Schlagfolge bis zur Ruhe (Turochamp): alle Schlag- und Wiederschlagzüge, auch auf anderen Feldern
      const g = -ruhe(nach(pos, m), level, -Infinity, Infinity, RUHE_TIEFE) - bilanz(pos, pos.turn);
      if (g >= MATT / 2) return { wert: MATT, feld: m.to, matt: true };
      if (g > best.wert) best = { wert: g, feld: m.to };
    } else if (level >= 5) {
      // ab L5: Abzugsschach des Gegners – die abziehende Figur kann danach etwas schlagen, während man das Schach abwehrt
      const a = nach(pos, m);
      if (!a.isCheck()) continue;
      const k = a.board.kingOf(a.turn);
      if (k === undefined || a.kingAttackers(k, pos.turn, a.board.occupied).equals(SquareSet.fromSquare(m.to))) continue;
      const g = -ruhe(a, level, -Infinity, Infinity, RUHE_TIEFE) - bilanz(pos, pos.turn);
      if (g >= MATT / 2) return { wert: MATT, feld: m.to, matt: true };
      if (g > best.wert) best = { wert: g, feld: m.to };
    }
  }
  if (mattPruefen) {
    for (const m of zz) {
      const p = nach(pos, m);
      if (p.isCheck() && p.isCheckmate()) return { wert: MATT, feld: m.to, matt: true };
    }
  }
  return best;
}

const RUHE_TIEFE = 6;

/**
 * „Ruhe abwarten“: Materialbilanz für die Seite am Zug, wenn beide Seiten nur noch schlagen (oder aufhören) dürfen –
 * Schlagen, Wiederschlagen, auch auf anderen Feldern, bis keiner mehr gewinnbringend schlagen kann. Höchstens `tiefe` Schläge.
 */
function ruhe(pos: Chess, level: Level, alpha: number, beta: number, tiefe: number): number {
  const stand = bilanz(pos, pos.turn);
  // Wer im Schach steht, darf nicht einfach aufhören: erst das Schach abwehren (alle legalen Züge)
  const schach = pos.isCheck() && tiefe > 0;
  if (schach) {
    const alle = zuege(pos);
    if (!alle.length) return -MATT;
    let best = -Infinity;
    for (const m of alle) {
      const w = -ruhe(nach(pos, m), level, -beta, -Math.max(alpha, best), tiefe - 1);
      if (w > best) best = w;
      if (best >= beta) return best;
    }
    return best;
  }
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  if (tiefe <= 0) return alpha;
  const caps = zuege(pos).filter((m) => (opfer(pos, m) || m.promotion)); // Bauern-Ausnahme (L4) gilt nur für eigene Schlagentscheidungen
  caps.sort((a, b) => (WERT[opfer(pos, b) ?? 'pawn'] * 10 - WERT[pos.board.getRole(b.from)!]) - (WERT[opfer(pos, a) ?? 'pawn'] * 10 - WERT[pos.board.getRole(a.from)!]));
  for (const m of caps) {
    const w = -ruhe(nach(pos, m), level, -beta, -alpha, tiefe - 1);
    if (w >= beta) return w;
    if (w > alpha) alpha = w;
  }
  return alpha;
}

/** Stellung mit vertauschtem Zugrecht (für „was droht gerade?“) */
function gegnerAmZug(pos: Chess): Chess | null {
  if (pos.isCheck()) return null;
  const p = pos.clone();
  p.turn = opposite(p.turn);
  p.epSquare = undefined;
  // eigener König darf nicht im Schach stehen, sonst ist die Stellung ungültig
  const k = p.board.kingOf(opposite(p.turn));
  if (k !== undefined && p.kingAttackers(k, p.turn, p.board.occupied).nonEmpty()) return null;
  return p;
}

type Rng = () => number;

/** Wähle unter gleich guten Zügen: „Zur Mitte“ (Rand → Mitte), dann Zufall oder feste Reihenfolge. */
function mitte(pos: Chess, l: NormalMove[], rng: Rng | null): { m: NormalMove; gleich: number; zufall: boolean; mitteEntschied: boolean } {
  const wert = (m: NormalMove) => {
    const z = zielFeld(pos, m);
    return (randAbstand(z) - randAbstand(m.from)) * 10 + randAbstand(z);
  };
  let best = -Infinity;
  let top: NormalMove[] = [];
  for (const m of l) {
    const w = an('mitteTie') ? wert(m) : 0;
    if (w > best) { best = w; top = [m]; }
    else if (w === best) top.push(m);
  }
  const mitteEntschied = top.length < l.length;
  if (top.length === 1 || !rng) return { m: top[0], gleich: top.length, zufall: false, mitteEntschied };
  return { m: top[Math.floor(rng() * top.length) % top.length], gleich: top.length, zufall: true, mitteEntschied };
}

/** Bestwerte einer Bewertung (höher = besser) */
function besteNach<T>(l: T[], f: (x: T) => number): T[] {
  let best = -Infinity;
  let out: T[] = [];
  for (const x of l) {
    const w = f(x);
    if (w > best) { best = w; out = [x]; }
    else if (w === best) out.push(x);
  }
  return out;
}

// ---------- Matt mit König und Dame/Turm ----------

/** Felder, die der einsame König erreichen kann, ohne angegriffene Felder zu betreten (Größe des „Kastens“). */
function kasten(pos: Chess, ich: Color): number {
  const k = pos.board.kingOf(opposite(ich));
  if (k === undefined) return 0;
  const occ = pos.board.occupied.without(k);
  const gesehen = new Set<Square>([k]);
  const todo = [k];
  const angegriffen = (s: Square) => pos.kingAttackers(s, ich, occ).nonEmpty();
  while (todo.length) {
    const s = todo.pop()!;
    for (const t of attacks({ role: 'king', color: 'white' }, s, SquareSet.empty())) {
      if (gesehen.has(t) || pos.board[ich].has(t) || angegriffen(t)) continue;
      gesehen.add(t);
      todo.push(t);
    }
  }
  return gesehen.size;
}
const abstand = (a: Square, b: Square) => Math.max(Math.abs(squareFile(a) - squareFile(b)), Math.abs(squareRank(a) - squareRank(b)));

function mattTechnik(pos: Chess, level: Level, zz: NormalMove[], rng: Rng | null): Entscheidung | null {
  const ich = pos.turn;
  const du = opposite(ich);
  if (pos.board[du].size() !== 1) return null;
  const dame = pos.board.pieces(ich, 'queen').nonEmpty();
  const turm = pos.board.pieces(ich, 'rook').nonEmpty();
  if (!dame && !(turm && level >= 5)) return null;
  const regel: RegelId = dame ? 'mattDame' : 'mattTurm';
  const lv: Level = dame ? 1 : 5;
  const ok = zz.filter((m) => {
    const p = nach(pos, m);
    if (p.isStalemate()) return false;
    // keine Figur ungedeckt neben den König stellen
    return gegnerGewinn(p, 5, false).wert <= 0;
  });
  if (!ok.length) return null;
  // Technik „Kasten verkleinern, König heranführen“; zwei eigene Züge tief geprüft, damit die Figur nicht gejagt wird
  const vorher = kasten(pos, ich);
  const meinK = pos.board.kingOf(ich)!;
  const bewerte = (q: Chess): number => {
    const a = q.board.kingOf(ich)!;
    const b = q.board.kingOf(du)!;
    let w = kasten(q, ich) * 100 + abstand(a, b) * 10 + Math.abs(squareFile(a) - squareFile(b)) + Math.abs(squareRank(a) - squareRank(b));
    for (const s of q.board[ich].diff(q.board.king)) {
      if (q.kingAttackers(s, du, q.board.occupied).nonEmpty() && q.kingAttackers(s, ich, q.board.occupied).isEmpty()) w += 2000;
    }
    return w;
  };
  // min über meine Züge, max über Antworten (Tiefe in Halbzügen, endet nach einer Antwort)
  const suche = (p: Chess, tiefe: number): number => {
    // p: Gegner am Zug
    if (p.board[ich].size() < 2) return 1e6;
    const antw = zuege(p);
    if (!antw.length) return p.isCheck() ? -1e6 : 1e6;
    let schlecht = -Infinity;
    for (const r of antw) {
      const q = nach(p, r);
      if (q.board[ich].size() < p.board[ich].size()) return 1e6;
      let w: number;
      if (tiefe <= 1) w = bewerte(q);
      else {
        w = Infinity;
        for (const m of zuege(q)) {
          const n = nach(q, m);
          if (n.isCheckmate()) { w = -1e5; break; }
          w = Math.min(w, suche(n, tiefe - 1));
        }
      }
      if (w > schlecht) schlecht = w;
    }
    return schlecht;
  };
  const wert = new Map<NormalMove, number>();
  for (const m of ok) wert.set(m, suche(nach(pos, m), 2));
  const best = besteNach(ok, (m) => -wert.get(m)!);
  const w = mitte(pos, best, rng);
  const nachher = kasten(nach(pos, w.m), ich);
  if (w.m.from === meinK) return ent(pos, w.m, 'koenigHeran', lv, { feld: feld(w.m.to) }, w.gleich, w.zufall);
  return ent(pos, w.m, regel, lv, { vorher, nachher: Math.min(nachher, vorher) }, w.gleich, w.zufall);
}

// ---------- Taktiken ----------

const TAKTIK_LEVEL: Record<TaktikTyp, Level> = { schachSchlag: 2, gabel: 3, spiess: 4, fesselung: 4, abzug: 4, ueberlastung: 5, hinlenkung: 5 };

function besterSchlag(pos: Chess): number {
  let best = 0;
  for (const m of zuege(pos)) if (opfer(pos, m)) best = Math.max(best, see(pos, m.from, m.to));
  return best;
}

/** Ordnet eine gefundene Kombination einem Muster zu (für die Erklärung). */
function klassifiziere(pos: Chess, m: NormalMove, nachZug: Chess): TaktikTyp {
  const ich = pos.turn;
  const du = opposite(ich);
  const b = nachZug.board;
  const stueck = b.get(m.to)!;
  const occ = b.occupied;
  const feinde = b[du];
  const ziele = attacks(stueck, m.to, occ).intersect(feinde);
  // Gabel: zwei lohnende Ziele (König, wertvoller als der Angreifer oder ungedeckt)
  let lohnend = 0;
  for (const z of ziele) {
    const r = b.getRole(z)!;
    if (r === 'king' || WERT[r] > WERT[stueck.role] || angreifer(nachZug, z, du, occ).isEmpty()) lohnend++;
  }
  if (lohnend >= 2) return 'gabel';
  // Abzug: eine andere eigene Langschrittlerin greift durch das frei gewordene Feld an
  for (const s of b[ich].intersect(b.bishop.union(b.rook).union(b.queen))) {
    if (s === m.to) continue;
    const vorher = attacks(b.get(s)!, s, pos.board.occupied).intersect(feinde);
    const jetzt = attacks(b.get(s)!, s, occ).intersect(feinde);
    if (jetzt.diff(vorher).nonEmpty() && ray(s, m.from).nonEmpty()) return 'abzug';
  }
  // Spieß / Fesselung: Ziel auf einer Linie, dahinter eine weitere gegnerische Figur
  if (stueck.role === 'bishop' || stueck.role === 'rook' || stueck.role === 'queen') {
    for (const z of ziele) {
      const hinter = attacks(stueck, m.to, occ.without(z)).intersect(ray(m.to, z)).intersect(feinde).diff(ziele);
      for (const h of hinter) {
        const vz = b.getRole(z)!;
        const vh = b.getRole(h)!;
        if (vz === 'king' || WERT[vz] > WERT[vh]) return 'spiess';
        if (vh === 'king' || WERT[vh] > WERT[vz]) return 'fesselung';
      }
    }
  }
  // geopferte Figur → Hinlenkung, sonst Überlastung
  if (angreifer(nachZug, m.to, du, occ).nonEmpty()) return 'hinlenkung';
  return 'ueberlastung';
}

/** Kombinationen: Nach meinem Zug gewinne ich gegen jede Antwort mindestens 2 Punkte (oder setze matt). */
function taktik(pos: Chess, level: Level, zz: NormalMove[], ohneTaktik: number): { m: NormalMove; typ: TaktikTyp; gewinn: number }[] {
  const ich = pos.turn;
  const du = opposite(ich);
  const basis = bilanz(pos, ich);
  // Kombinationen, die nur einen Bauern gewinnen: ab L5 (Leon 14.12.; vorher erst L6)
  const minG = (level >= 6 && an('bauerKombi')) || (level === 5 && an('bauerKombi5')) ? 1 : 2;
  const out: { m: NormalMove; typ: TaktikTyp; gewinn: number }[] = [];
  for (const m of zz) {
    if (istRochade(pos, m)) continue;
    const a = nach(pos, m);
    // nur forcierende Züge: Schach, Schlag oder neuer Angriff auf eine Figur
    const st = a.board.get(m.to)!;
    if (level === 2 && !a.isCheck() && !opfer(pos, m)) continue;
    const greiftAn = attacks(st, m.to, a.board.occupied).intersect(a.board[du].diff(a.board.pawn)).nonEmpty();
    if (!a.isCheck() && !opfer(pos, m) && !greiftAn && st.role !== 'pawn') {
      // Abzug: irgendeine eigene Figur greift neu an?
      let neu = false;
      for (const s of a.board[ich].intersect(a.board.bishop.union(a.board.rook).union(a.board.queen))) {
        if (attacks(a.board.get(s)!, s, a.board.occupied).diff(attacks(a.board.get(s)!, s, pos.board.occupied)).intersects(a.board[du])) neu = true;
      }
      if (!neu) continue;
    }
    let schlecht = Infinity;
    for (const r of zuege(a)) {
      const b = nach(a, r);
      if (b.isCheckmate()) { schlecht = -MATT; break; }
      const wert = bilanz(b, ich) + besterSchlag(b);
      schlecht = Math.min(schlecht, wert);
      if (schlecht - basis < minG || schlecht - basis <= ohneTaktik) break;
    }
    if (schlecht === Infinity) continue; // Matt/Patt wird anderswo behandelt
    const gewinn = schlecht - basis;
    if (gewinn >= minG && gewinn > ohneTaktik) {
      let typ = klassifiziere(pos, m, a);
      if (TAKTIK_LEVEL[typ] > level && (a.isCheck() || opfer(pos, m))) typ = 'schachSchlag';
      if (TAKTIK_LEVEL[typ] <= level && an('taktik' + TAKTIK_LEVEL[typ])) out.push({ m, typ, gewinn });
    }
  }
  return out;
}

// ---------- Eröffnung (Prinzipien) ----------

/** Zug einer Figur direkt vor einen eigenen d- oder e-Bauern, der noch auf dem Ausgangsfeld steht (d3/e3 bzw. d6/e6) */
function blockiertZentrum(pos: Chess, m: NormalMove): boolean {
  const c = pos.turn;
  if (pos.board.pawn.has(m.from)) return false;
  const f = squareFile(m.to);
  if ((f !== 3 && f !== 4) || reihe(m.to, c) !== 2) return false;
  const bauer = m.to + (c === 'white' ? -8 : 8);
  return pos.board.pieces(c, 'pawn').has(bauer);
}

/** Springer und Läufer, die noch auf der Grundreihe stehen */
const unentwickelt = (pos: Chess, c: Color) =>
  [...pos.board[c].intersect(pos.board.knight.union(pos.board.bishop))].filter((s) => reihe(s, c) === 0);
const hatRochiert = (pos: Chess, c: Color) => {
  const k = pos.board.kingOf(c);
  return k !== undefined && reihe(k, c) === 0 && (squareFile(k) >= 6 || squareFile(k) <= 2);
};
const mittelbauernVor = (pos: Chess, c: Color) =>
  [...pos.board.pieces(c, 'pawn')].filter((s) => (squareFile(s) === 3 || squareFile(s) === 4) && reihe(s, c) >= 3).length;

/**
 * Eröffnungsprinzipien (L3), in dieser Reihenfolge: früh rochieren · Mitte mit einem Bauern besetzen · Springer vor
 * Läufer · jede Figur nur einmal (nur von der Grundreihe) · zweiter Mittelbauer · Türme auf die freieste Mittellinie.
 * Die Dame bleibt stehen, bis Springer und Läufer draußen sind.
 */
function eroeffnung(pos: Chess, zz: NormalMove[]): { l: NormalMove[]; regel: RegelId; p?: Record<string, string | number> } | null {
  const ich = pos.turn;
  const b = pos.board;
  const roch = zz.filter((m) => istRochade(pos, m));
  if (roch.length && !hatRochiert(pos, ich)) {
    const kurz = roch.filter((m) => m.to > m.from);
    return { l: kurz.length ? kurz : roch, regel: 'rochade' };
  }
  const mittel = (m: NormalMove) => b.pawn.has(m.from) && (squareFile(m.from) === 3 || squareFile(m.from) === 4) && reihe(m.from, ich) === 1 && squareFile(m.to) === squareFile(m.from) && reihe(m.to, ich) === 3;
  if (mittelbauernVor(pos, ich) === 0) {
    const mz = zz.filter(mittel);
    if (mz.length) return { l: mz, regel: 'mittelbauer' };
  }
  const offen = unentwickelt(pos, ich);
  // Entwicklungszüge: von der Grundreihe weg, nicht an den Rand, nicht über die eigene Hälfte hinaus
  const entw = (role: Role) => zz.filter((m) => b.getRole(m.from) === role && offen.includes(m.from) && reihe(m.to, ich) >= 1 && reihe(m.to, ich) <= 3 && randAbstand(m.to) >= 1);
  const sp = entw('knight');
  if (sp.length) return { l: sp, regel: 'springer' };
  const lf = entw('bishop');
  if (lf.length) return { l: lf, regel: 'laeufer' };
  if (mittelbauernVor(pos, ich) < 2) {
    const mz = zz.filter(mittel);
    if (mz.length) return { l: mz, regel: 'mittelbauer' };
  }
  return null;
}

function freiesteMittellinie(pos: Chess): number {
  const zahl = (f: number) => {
    let eigen = 0;
    let alle = 0;
    for (const s of pos.board.pawn) if (squareFile(s) === f) { alle++; if (pos.board.getColor(s) === pos.turn) eigen++; }
    return eigen * 10 + alle;
  };
  return zahl(4) < zahl(3) ? 4 : 3;
}

/** Beweglichkeit einer Figur (pseudolegale Felder, ohne eigene Figuren) */
const felderVon = (pos: Chess, s: Square) => {
  const p = pos.board.get(s)!;
  return attacks(p, s, pos.board.occupied).diff(pos.board[p.color]).size();
};

// ---------- Level 6: Prinzipien mit fester Gewichtung ----------

export type Prinzip = 'aktiv' | 'mitte' | 'tuerme' | 'koenig' | 'bauern';
export const GEWICHT: Record<Prinzip, number> = { aktiv: 1, mitte: 3, tuerme: 4, koenig: 5, bauern: 4 };

export function prinzipien(pos: Chess, c: Color): Record<Prinzip, number> {
  const b = pos.board;
  const du = opposite(c);
  let aktiv = 0;
  for (const s of b[c]) if (!b.pawn.has(s) && !b.king.has(s)) aktiv += felderVon(pos, s);
  let mitte = 0;
  for (const z of ['d4', 'e4', 'd5', 'e5'].map(sq)) {
    mitte += pos.kingAttackers(z, c, b.occupied).size();
    if (b[c].has(z)) mitte += 2;
  }
  let tuerme = 0;
  for (const s of b.pieces(c, 'rook')) {
    const f = squareFile(s);
    let eigen = 0;
    let fremd = 0;
    for (const p of b.pawn) if (squareFile(p) === f) b.getColor(p) === c ? eigen++ : fremd++;
    if (!eigen) tuerme += fremd ? 1 : 2;
    if (reihe(s, c) === 6) tuerme += 2;
  }
  let koenig = 0;
  const k = b.kingOf(c);
  if (k !== undefined && !b.pieces(du, 'queen').isEmpty()) {
    if (hatRochiert(pos, c)) koenig += 2;
    for (const df of [-1, 0, 1]) {
      const f = squareFile(k) + df;
      if (f < 0 || f > 7) continue;
      const schild = [...b.pieces(c, 'pawn')].some((p) => squareFile(p) === f && reihe(p, c) - reihe(k, c) >= 1 && reihe(p, c) - reihe(k, c) <= 2);
      if (!schild) koenig -= 1;
    }
  }
  let bauern = 0;
  const linien = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of b.pieces(c, 'pawn')) linien[squareFile(p)]++;
  for (let f = 0; f < 8; f++) {
    if (linien[f] > 1) bauern -= linien[f] - 1;
    if (linien[f] && !(linien[f - 1] ?? 0) && !(linien[f + 1] ?? 0)) bauern -= 1;
  }
  return { aktiv, mitte, tuerme, koenig, bauern };
}

const PRINZIPIEN: Prinzip[] = ['aktiv', 'mitte', 'tuerme', 'koenig', 'bauern'];
/** Level 6: Bonus für Schach und Mattdrohung (Leon 13.12.; im Turnier ≈ +120 Elo, darum an) */
export const L6_DROHUNG = { an: true, schach: 3, matt: 9 };
/** Droht nach dem Zug Matt in 1 (wenn ich noch einmal zöge)? */
function drohtMatt(a: Chess): boolean {
  const g = gegnerAmZug(a);
  if (!g) return false;
  for (const m of zuege(g)) {
    const p = nach(g, m);
    if (p.isCheck() && p.isCheckmate()) return true;
  }
  return false;
}
const punkte = (r: Record<Prinzip, number>) => PRINZIPIEN.reduce((s, k) => s + (an('w_' + k) ? GEWICHT[k] : 0) * r[k], 0);

// ---------- Hauptentscheidung ----------

function ent(pos: Chess, m: NormalMove, regel: RegelId, level: Level, p: Record<string, string | number>, gleich = 1, zufall = false): Entscheidung {
  return { move: m, uci: makeUci(m), regel, level, p: { figur: pos.board.getRole(m.from) ?? '', von: feld(m.from), nach: feld(zielFeld(pos, m)), ...p }, gleich, zufall, auch: [makeUci(m)] };
}

export interface Optionen {
  /** Zufall bei Gleichstand; aus = immer derselbe Zug */
  zufall: boolean;
  rng?: Rng;
  /** abgeschaltete Regeln (siehe STUFEN) */
  aus?: readonly string[];
}

export function waehle(pos: Chess, level: Level, opt: Optionen = { zufall: true }): Entscheidung | null {
  const vorher = AUS_JETZT;
  AUS_JETZT = new Set(opt.aus ?? []);
  try {
    const e = waehleKern(pos, level, opt);
    if (e) e.fen = makeFen(pos.toSetup());
    // Stufe 1 schlägt ohne Figurenwerte; welche Figur es am Ende trifft, steht erst nach dem Gleichstand fest
    if (e?.p.l1) e.p.opfer = opfer(pos, e.move)!;
    return e;
  } finally {
    AUS_JETZT = vorher;
  }
}

/**
 * Spielstufen für die Oberfläche (Leon 14.12.: kleinere Sprünge unter 1350). Eine Stufe ist ein Level,
 * bei dem einzelne Regeln noch fehlen: 1 „Erste Schritte“ schlägt alles, sieht aber keine Drohungen;
 * 3 „Figurenwerte“ zählt Material, aber nur auf dem einen Feld; 4 „Schlagfolgen“ rechnet Abtausch über das ganze Brett,
 * lässt aber noch Figuren ungedeckt. Stärke grob aus Testpartien (siehe ELO).
 */
/** Spielstärke-Stufen (Leon 14.12.): unter Level 2 Zwischenstufen, die einzelne Regeln abschalten.
 *  blatt: Zeilen des Regelblatts, die auf dieser Stufe wegfallen (null) oder anders lauten (neue id). Elo grob, aus Duellen gegen Level 1/2. */
export interface Stufe { nr: number; level: Level; aus: readonly string[]; elo: number; blatt?: Readonly<Record<string, string | null>> }
export const STUFEN: Stufe[] = [
  { nr: 1, level: 1, aus: ['droht', 'mitteTie', 'mattTechnik', 'freibauer', 'bauerRegel'], elo: 650, blatt: { droht: null, matt: 'matt1', freibauerVor: null, bauer: null, mitte: 'zufall' } },
  { nr: 2, level: 1, aus: [], elo: 800 },
  { nr: 3, level: 2, aus: ['sicher', 'ruhe', 'ungedeckt'], elo: 1050, blatt: { schlagen2: 'schlagen2a', ungedeckt: null } },
  { nr: 4, level: 2, aus: ['ruhe', 'ungedeckt'], elo: 1250, blatt: { schlagen2: 'schlagen2b', ungedeckt: null } },
  { nr: 5, level: 2, aus: [], elo: ELO[2] },
  { nr: 6, level: 3, aus: [], elo: ELO[3] },
  { nr: 7, level: 4, aus: [], elo: ELO[4] },
  { nr: 8, level: 5, aus: [], elo: ELO[5] },
  { nr: 9, level: 6, aus: [], elo: ELO[6] },
];
export const stufe = (nr: number): Stufe => STUFEN.find((s) => s.nr === nr) ?? STUFEN[1];
/** Stufe zu einem alten Level 1–6 (gespeicherte Einstellungen) */
export const stufeVonLevel = (l: number): number => STUFEN.find((s) => s.level === l && !s.aus.length)?.nr ?? 2;
/** Stufe, die einer Spielstärke (Elo) am nächsten liegt */
export const stufeFuerElo = (elo: number): number => STUFEN.reduce((a, b) => (Math.abs(b.elo - elo) < Math.abs(a.elo - elo) ? b : a)).nr;

function waehleKern(pos: Chess, level: Level, opt: Optionen): Entscheidung | null {
  const rng: Rng | null = opt.zufall ? (opt.rng ?? Math.random) : null;
  const ich = pos.turn;
  const du = opposite(ich);
  const alle = zuege(pos);
  if (!alle.length) return null;
  if (alle.length === 1) return ent(pos, alle[0], 'einziger', 1, {});
  const wahl = (l: NormalMove[], regel: RegelId, lv: Level, p: Record<string, string | number> = {}) => {
    // Level 6: lässt die Regel mehrere Züge zu, entscheiden die Prinzipien
    if (level === 6 && l.length > 1 && an('l6prinzipien')) {
      const n = l.length;
      const pw = prinzipWahl(pos, l);
      if (pw.l.length < n) {
        l = pw.l;
        p = { ...p, prinzip: pw.haupt, aus: n };
      }
    }
    const w = mitte(pos, l, rng);
    return { ...ent(pos, w.m, regel, lv, p, w.gleich, w.zufall), auch: l.map(makeUci) };
  };

  // Matt in 1
  const matt = alle.filter((m) => { const a = nach(pos, m); return a.isCheck() && a.isCheckmate(); });
  if (matt.length) return wahl(matt, 'matt', 1);

  // Eröffnung kennen (L6): Stellung im Buch → einen Buchzug spielen (bei Zufall gewichtet nach Zahl der Linien)
  if (level >= 6 && an('buch')) {
    const eintrag = BUCH[makeFen(pos.toSetup()).split(' ').slice(0, 4).join(' ')];
    if (eintrag) {
      const l = eintrag.split(' ').map((x) => { const [u, c] = x.split(':'); return { m: alle.find((m) => makeUci(m) === u), c: Number(c) }; }).filter((x) => x.m);
      if (l.length) {
        let w = l[0];
        if (rng) w = l[Math.floor(rng() * l.length) % l.length]; // zufällig unter den Buchzügen, ohne Zufall der verbreitetste
        return { ...ent(pos, w.m!, 'buch', 6, { linien: w.c }), auch: l.map((x) => makeUci(x.m!)) };
      }
    }
  }

  // Matt mit König und Dame (L1) / Turm (L5)
  const mt = an('mattTechnik') ? mattTechnik(pos, level, alle, rng) : null;
  if (mt) return mt;

  // Verlust nach jedem Zug, zwischengespeichert (L1 sieht nur ungedeckte Figuren, ab L2 wird gezählt)
  const vCache = new Map<string, Verlust>();
  const verlust = (m: NormalMove): Verlust => {
    const k = makeUci(m);
    let v = vCache.get(k);
    if (!v) { v = gegnerGewinn(nach(pos, m), level, true); vCache.set(k, v); }
    return v;
  };
  const gewinn = (m: NormalMove) => {
    const o = opfer(pos, m);
    // Level 1 kennt keine Figurenwerte: jede geschlagene Figur zählt gleich
    if (level === 1) return (o ? 1 : 0) + (m.promotion ? 1 : 0);
    return (o ? WERT[o] : 0) + (m.promotion ? 8 : 0);
  };
  const netto = (m: NormalMove) => gewinn(m) - verlust(m).wert;

  // 0. Was droht der Gegner? (ungedeckte/zu schwach gedeckte Figur, Matt in 1)
  const ga = gegnerAmZug(pos);
  const droht = ga ? gegnerGewinn(ga, level, true) : { wert: 0 };
  if (droht.wert > 0 && droht.feld !== undefined && an('droht')) {
    const eroeff = level >= 3 ? new Set((eroeffnung(pos, alle)?.l ?? []).map(makeUci)) : new Set<string>();
    const b0 = besteNach(alle, netto);
    // unter gleich guten: Eröffnungszug zuerst, dann mit der schwächsten Figur
    const b = besteNach(b0, (m) => (eroeff.has(makeUci(m)) ? 50 : 0) - (level >= 3 && blockiertZentrum(pos, m) ? 10 : 0) - (level >= 2 ? WERT[pos.board.getRole(m.from)!] : 0) - (pos.board.king.has(m.from) ? 20 : 0));
    if (netto(b[0]) > -droht.wert) {
      const p = { bedroht: droht.matt ? 'king' : pos.board.getRole(droht.feld) ?? '', feld: feld(droht.feld) };
      // ab L2: Unter den Abwehrzügen zuerst einen, der zugleich eine Taktik ist (Abwehr mit Gewinn)
      if (level >= 2) {
        const tk = taktik(pos, level, b, 0);
        if (tk.length) {
          const bt = besteNach(tk, (x) => x.gewinn);
          const w = mitte(pos, bt.map((x) => x.m), rng);
          const t = bt.find((x) => x.m === w.m)!;
          return ent(pos, w.m, 'taktik', TAKTIK_LEVEL[t.typ], { typ: t.typ, gewinn: t.gewinn, ...p, abwehr: droht.matt ? 1 : 2 }, w.gleich, w.zufall);
        }
      }
      if (droht.matt) return wahl(b, 'mattAbwehr', 1, p);
      const weg = b.filter((m) => m.from === droht.feld);
      const schl = b.filter((m) => opfer(pos, m));
      if (weg.length === b.length) return wahl(weg, 'wegziehen', 1, p);
      if (schl.length === b.length) return wahl(schl, 'angreiferSchlagen', 1, p);
      return wahl(b.filter((m) => m.from !== droht.feld && !opfer(pos, m)).length ? b.filter((m) => m.from !== droht.feld && !opfer(pos, m)) : b, 'decken', 1, p);
    }
  }

  // 1. Schlagen
  const schlaege = alle.filter((m) => opfer(pos, m));
  if (level === 1) {
    // Level 1: wenn du schlagen kannst, tu es (ohne Figurenwerte; unter mehreren entscheidet „Zur Mitte“)
    if (schlaege.length) return wahl(schlaege, 'schlagen', 1, { l1: 1 });
  } else {
    const hinten = an('hinten') && level >= 5 && bilanz(pos, ich) < 0;
    const roh = unentwickelt(pos, ich).length > 0;
    const ok = schlaege.filter((m) => {
      if (an('bauerSchlagRegel') && level >= 4 && opfer(pos, m) === 'pawn' && pos.board.pawn.has(m.to)) {
        // Für Bauern gilt die Schlagregel nur mit Grund; Figuren holen keine Bauern, solange die Entwicklung fehlt.
        // Leon 14.12.: nur noch, solange Springer/Läufer zu Hause stehen – danach wird jeder sichere Bauer genommen
        if ((roh || !an('bauerNurRoh')) && !bauerZaehlt(pos, m.to) && !bauerZaehlt(pos, m.from)) return false;
        if (roh && !pos.board.pawn.has(m.from) && !bauerZaehlt(pos, m.to)) return false;
      }
      const n = netto(m);
      if (!(hinten ? n > 0 : n >= 0)) return false;
      // L6 „Spannung halten“ (Leon 14.12.): einen gleichen Tausch nicht eingehen, wenn er das eigene Läuferpaar kostet
      // oder der Gegner mit einer noch unentwickelten Figur zurückschlägt (er entwickelt sich dabei); wer vorn liegt, tauscht
      if (level >= 6 && an('spannung') && n === 0 && verlust(m).wert > 0 && bilanz(pos, ich) <= 0 && gibtNach(pos, m)) return false;
      return true;
    });
    const ohne = ok.length ? Math.max(...ok.map(netto)) : 0;
    // Kombination (Schach/Schlag ab L2, Gabel ab L3 …) nur, wenn sie mehr bringt als der beste Schlagzug
    const tk = taktik(pos, level, alle, ohne);
    if (tk.length) {
      const b = besteNach(tk, (x) => x.gewinn);
      const w = mitte(pos, b.map((x) => x.m), rng);
      const t = b.find((x) => x.m === w.m)!;
      return ent(pos, w.m, 'taktik', TAKTIK_LEVEL[t.typ], { typ: t.typ, gewinn: t.gewinn }, w.gleich, w.zufall);
    }
    if (ok.length) {
      const b = besteNach(ok, (m) => netto(m) * 100 + WERT[opfer(pos, m)!]);
      const v = verlust(b[0]).wert;
      const regel: RegelId = level >= 5 && v > 0 && bilanz(pos, ich) > 0 ? 'abtausch' : 'schlagen';
      return wahl(b, regel, regel === 'abtausch' ? 5 : 2, { opfer: opfer(pos, b[0])!, tausch: v > 0 && netto(b[0]) === 0 ? 1 : 0 });
    }
  }

  // ab L2: keinen Zug machen, nach dem man mit Verlust geschlagen werden kann
  let sicher = alle;
  if (level >= 2 && an('sicher')) {
    sicher = alle.filter((m) => verlust(m).wert <= 0);
    if (!sicher.length) {
      const b = besteNach(alle, (m) => netto(m));
      return wahl(b, 'notfall', 2, { verlust: -netto(b[0]) });
    }
  }
  // ab L2: keine Figur ungedeckt lassen (Turochamp) – Züge, nach denen mehr eigene Figuren ungedeckt sind, fallen weg
  if (level >= 2 && an('ungedeckt')) {
    const ungedeckt = (p: Chess) => {
      let n = 0;
      for (const q of p.board[ich].diff(p.board.pawn).diff(p.board.king)) if (p.kingAttackers(q, ich, p.board.occupied.without(q)).isEmpty()) n++;
      return n;
    };
    const jetzt = ungedeckt(pos);
    const gut = sicher.filter((m) => ungedeckt(nach(pos, m)) <= jetzt);
    if (gut.length) sicher = gut;
  }
  // ab L5: Gegner-Kombination prüfen – keinen Zug, nach dem der Gegner eine Kombination hat, die das Level selbst kennt
  if (level >= 5 && an('gegnerKombination')) {
    const gut = sicher.filter((m) => { const a = nach(pos, m); return taktik(a, level, zuege(a), 0).length === 0; });
    if (gut.length) sicher = gut;
  }
  if (level >= 3 && !damenWeg(pos)) {
    // König bleibt in der Ecke, solange Damen auf dem Brett sind
    const ohneK = sicher.filter((m) => !pos.board.king.has(m.from) || istRochade(pos, m));
    if (ohneK.length) sicher = ohneK;
    // Nicht direkt vor die eigenen Zentrumsbauern ziehen, solange sie noch auf dem Ausgangsfeld stehen (blockiert die Eröffnung)
    if (an('zentrumFrei')) {
      const ohneB = sicher.filter((m) => !blockiertZentrum(pos, m));
      if (ohneB.length) sicher = ohneB;
    }
    // Dame erst, wenn Springer und Läufer draußen sind
    if (unentwickelt(pos, ich).length) {
      const ohneD = sicher.filter((m) => !pos.board.queen.has(m.from));
      if (ohneD.length) sicher = ohneD;
    }
  }

  // 2. Eröffnung (L3)
  if (level >= 3) {
    const e = eroeffnung(pos, sicher);
    if (e) return wahl(e.l, e.regel, 3, e.p ?? {});
    const tuerme = [...pos.board.pieces(ich, 'rook')];
    if (tuerme.length === 2 && !damenWeg(pos) && hatRochiert(pos, ich)) {
      const f = freiesteMittellinie(pos);
      const drauf = tuerme.filter((s) => squareFile(s) === f).length;
      if (drauf < 2) {
        const tz = sicher.filter((m) => pos.board.rook.has(m.from) && squareFile(m.from) !== f && squareFile(m.to) === f && reihe(m.to, ich) <= 1);
        if (tz.length) return wahl(tz, 'tuermeDoppeln', 3, { linie: 'abcdefgh'[f] });
      }
    }
  }

  // 3. König zur Mitte, wenn die Damen weg sind (L3)
  if (level >= 3 && damenWeg(pos)) {
    const k = pos.board.kingOf(ich)!;
    const km = sicher.filter((m) => m.from === k && !istRochade(pos, m) && randAbstand(m.to) > randAbstand(k));
    if (km.length) return wahl(km, 'koenigMitte', 3);
  }

  // 4. Freibauern
  const meineFrei = [...pos.board.pieces(ich, 'pawn')].filter((s) => istFreibauer(pos, s));
  const vor = sicher.filter((m) => meineFrei.includes(m.from) && squareFile(m.from) === squareFile(m.to));
  if (vor.length && an('freibauer')) {
    const b = besteNach(vor, (m) => reihe(m.to, ich));
    return wahl(b, 'freibauerVor', 1);
  }
  if (an('freibauer4') && level >= 4) {
    for (const fb of meineFrei) {
      const f = squareFile(fb);
      const hinter = (s: Square) => squareFile(s) === f && reihe(s, ich) < reihe(fb, ich);
      const turmHinter = [...pos.board.pieces(ich, 'rook')].some(hinter);
      const k = pos.board.kingOf(ich)!;
      if (turmHinter || abstand(k, fb) <= 1) continue;
      const tz = sicher.filter((m) => pos.board.rook.has(m.from) && hinter(m.to) && !hinter(m.from));
      if (tz.length) return wahl(tz, 'freibauerTurm', 4, { bauer: feld(fb) });
      const kz = sicher.filter((m) => m.from === k && !istRochade(pos, m) && abstand(m.to, fb) < abstand(k, fb));
      if (kz.length && damenWeg(pos)) return wahl(besteNach(kz, (m) => -abstand(m.to, fb)), 'freibauerKoenig', 4, { bauer: feld(fb) });
    }
    const deineFrei = [...pos.board.pieces(du, 'pawn')].filter((s) => istFreibauer(pos, s));
    for (const fb of deineFrei) {
      const vorn = du === 'white' ? fb + 8 : fb - 8;
      if (vorn < 0 || vorn > 63) continue;
      const f = squareFile(fb);
      const davor = (s: Square) => squareFile(s) === f && (du === 'white' ? squareRank(s) > squareRank(fb) : squareRank(s) < squareRank(fb));
      if (pos.board[ich].has(vorn)) continue;
      if (an('blockade') && level >= 5) {
        const sz = sicher.filter((m) => pos.board.knight.has(m.from) && m.to === vorn);
        if (sz.length) return wahl(sz, 'freibauerBlockade', 5, { bauer: feld(fb) });
      }
      if ([...pos.board.pieces(ich, 'rook')].some(davor)) continue;
      const tz = sicher.filter((m) => pos.board.rook.has(m.from) && davor(m.to));
      if (tz.length) return wahl(tz, 'freibauerAbwehrTurm', 4, { bauer: feld(fb) });
    }
  }

  // 5. Bauern im Endspiel angreifen (L4)
  if (an('bauernAngreifen') && level >= 4 && endspiel(pos)) {
    const angegriffen = (p: Chess) => {
      const s = new Set<Square>();
      for (const b of p.board.pieces(du, 'pawn')) if (p.kingAttackers(b, ich, p.board.occupied).nonEmpty()) s.add(b);
      return s;
    };
    const jetzt = angegriffen(pos);
    const az = sicher.filter((m) => !pos.board.pawn.has(m.from) && [...angegriffen(nach(pos, m))].some((b) => !jetzt.has(b)));
    if (az.length) return wahl(az, 'bauernAngreifen', 4);
  }
  if (an('bauerSchlagen') && level >= 4 && !unentwickelt(pos, ich).length) {
    // erst entwickeln, dann Bauern holen
    const bs = sicher.filter((m) => opfer(pos, m) === 'pawn');
    if (bs.length) return wahl(bs, 'bauerSchlagen', 4);
  }

  // Pläne (L6): Silmans Ungleichgewichte – Vorposten, offene Linie, schwacher Bauer, Bauernmehrheit, Läuferpaar
  if (level >= 6 && an('plaene')) {
    const pz = plan(pos, sicher);
    if (pz) return wahl(pz.l, 'plan', 6, { plan: pz.plan, ...pz.p });
  }

  // 6. Schlechteste Figur verbessern (L3): die Figur mit den wenigsten Feldern bekommt mehr Felder
  if (level >= 3) {
    let schlechteste: Square | undefined;
    let wenig = Infinity;
    for (const s of pos.board[ich]) {
      if (pos.board.pawn.has(s) || pos.board.king.has(s)) continue;
      // Türme auf den Mittellinien stehen schon gut
      if (pos.board.rook.has(s) && (squareFile(s) === 3 || squareFile(s) === 4)) continue;
      if (!sicher.some((m) => m.from === s)) continue;
      const n = felderVon(pos, s);
      if (n < wenig) { wenig = n; schlechteste = s; }
    }
    if (schlechteste !== undefined) {
      const fz = sicher.filter((m) => m.from === schlechteste && !istRochade(pos, m));
      const b = besteNach(fz, (m) => felderVon(nach(pos, m), m.to));
      if (b.length && felderVon(nach(pos, b[0]), b[0].to) >= wenig + 3) {
        return wahl(b, 'figurVerbessern', 3, { vorher: wenig, nachher: felderVon(nach(pos, b[0]), b[0].to) });
      }
    }
  }

  // 7. Bauernzüge, wenn sonst nichts zu tun ist
  let bz = sicher.filter((m) => pos.board.pawn.has(m.from));
  if (level >= 3 && !damenWeg(pos)) {
    const k = pos.board.kingOf(ich)!;
    const ohne = bz.filter((m) => Math.abs(squareFile(m.from) - squareFile(k)) > 1);
    bz = ohne;
  }
  if (an('bauerMitte') && level >= 4) {
    const mz = bz.filter((m) => squareFile(m.from) >= 2 && squareFile(m.from) <= 5);
    if (mz.length) return wahl(mz, 'bauerMitte', 4);
  }
  if (bz.length && an('bauerRegel')) return wahl(bz, 'bauer', 1);

  // 8. Zur Mitte
  // Stufe 1 ohne „Zur Mitte“: irgendein Zug
  return wahl(sicher, an('mitteTie') ? 'mitte' : 'zufall', 1);
}

/** „Spannung halten“: Tausch kostet das Läuferpaar oder entwickelt beim Wiederschlagen eine gegnerische Figur */
function gibtNach(pos: Chess, m: NormalMove): boolean {
  const ich = pos.turn;
  const du = opposite(ich);
  const b = pos.board;
  if (b.bishop.has(m.from) && b.pieces(ich, 'bishop').size() === 2 && b.pieces(du, 'bishop').size() < 2 && opfer(pos, m) !== 'bishop') return true;
  const a = nach(pos, m);
  const wieder = angreifer(a, m.to, du, a.board.occupied);
  for (const s of wieder) {
    const r = a.board.getRole(s);
    if ((r === 'knight' || r === 'bishop') && reihe(s, du) === 0) return true;
  }
  return false;
}

/** Level 6: unter den Zügen, die eine Regel zulässt, die besten nach fünf gewichteten Prinzipien (+ Bonus für Schach/Mattdrohung);
 *  genannt wird das Prinzip mit dem größten Beitrag. */
function prinzipWahl(pos: Chess, zz: NormalMove[]): { l: NormalMove[]; haupt: string } {
  const ich = pos.turn;
  const vorher = prinzipien(pos, ich);
  const bewertet = zz.map((m) => {
    const a = nach(pos, m);
    const r = prinzipien(a, ich);
    const d = Object.fromEntries(PRINZIPIEN.map((k) => [k, GEWICHT[k] * (r[k] - vorher[k])])) as Record<Prinzip, number>;
    const bonus = !L6_DROHUNG.an ? 0 : a.isCheck() ? L6_DROHUNG.schach : drohtMatt(a) ? L6_DROHUNG.matt : 0;
    return { m, d, s: punkte(r) - punkte(vorher) + bonus, bonus };
  });
  const top = besteNach(bewertet, (x) => x.s);
  const x = top[0];
  const p = PRINZIPIEN.reduce((a, k) => (x.d[k] > x.d[a] ? k : a), PRINZIPIEN[0]);
  return { l: top.map((y) => y.m), haupt: x.bonus > x.d[p] ? 'drohung' : p };
}

// ---------- Level 6: Pläne nach Silmans Ungleichgewichten ----------
// Ein Plan wird jeden Zug neu aus der Stellung abgeleitet. Solange das Ungleichgewicht besteht, verfolgt der Bot
// denselben Plan über mehrere Züge (z. B. Springer in zwei Zügen auf den Vorposten) – ohne Gedächtnis, also auch per UCI.

export type PlanId = 'vorposten' | 'offeneLinie' | 'siebteReihe' | 'schwacherBauer' | 'mehrheit' | 'laeuferpaar';

/** Felder, die ein gegnerischer Bauer nie mehr angreifen kann (keine gegnerischen Bauern davor auf den Nachbarlinien) */
function sicherVorBauern(pos: Chess, s: Square, c: Color): boolean {
  const f = squareFile(s);
  for (const p of pos.board.pieces(opposite(c), 'pawn')) {
    if (Math.abs(squareFile(p) - f) === 1 && reihe(p, c) > reihe(s, c)) return false;
  }
  return true;
}

/** Vorposten für Farbe c: 4.–6. Reihe, von eigenem Bauern gedeckt, kein gegnerischer Bauer kann ihn vertreiben */
export function vorposten(pos: Chess, c: Color): Square[] {
  const out: Square[] = [];
  for (let s = 0; s < 64; s++) {
    const r = reihe(s, c);
    if (r < 3 || r > 5 || squareFile(s) === 0 || squareFile(s) === 7) continue;
    if (pos.board[c].has(s) && !pos.board.knight.has(s)) continue;
    const gedeckt = [...pos.board.pieces(c, 'pawn')].some((p) => attacks({ role: 'pawn', color: c }, p, pos.board.occupied).has(s));
    if (gedeckt && sicherVorBauern(pos, s, c)) out.push(s);
  }
  return out;
}

/** Springerzüge bis zum Ziel (Breitensuche über leere Felder), höchstens 3 */
function springerWeg(pos: Chess, von: Square, ziel: Square): number {
  let rand = [von];
  const gesehen = new Set([von]);
  for (let d = 1; d <= 3; d++) {
    const neu: Square[] = [];
    for (const s of rand) for (const t of attacks({ role: 'knight', color: 'white' }, s, SquareSet.empty())) {
      if (t === ziel) return d;
      if (gesehen.has(t) || pos.board.occupied.has(t)) continue;
      gesehen.add(t);
      neu.push(t);
    }
    rand = neu;
  }
  return Infinity;
}

const linienBauern = (pos: Chess, f: number) => [...pos.board.pawn].filter((p) => squareFile(p) === f);
const istIsoliert = (pos: Chess, s: Square) => {
  const c = pos.board.getColor(s)!;
  const f = squareFile(s);
  return ![...pos.board.pieces(c, 'pawn')].some((p) => Math.abs(squareFile(p) - f) === 1);
};

interface PlanZug { plan: PlanId; l: NormalMove[]; p: Record<string, string | number> }

/** Der erste passende Plan nach Silmans Ungleichgewichten (Reihenfolge = Vorrang) */
function plan(pos: Chess, sicher: NormalMove[]): PlanZug | null {
  const ich = pos.turn;
  const du = opposite(ich);
  const b = pos.board;
  const ohneSchlag = sicher.filter((m) => !opfer(pos, m) && !istRochade(pos, m));

  // 1. Springer auf einen Vorposten
  const vp = vorposten(pos, ich);
  if (vp.length) {
    let best: PlanZug | null = null;
    let bestD = Infinity;
    for (const n of b.pieces(ich, 'knight')) {
      if (vp.includes(n)) continue;
      for (const z of vp) {
        if (b[ich].has(z)) continue;
        const d = springerWeg(pos, n, z);
        if (d > 3 || d >= bestD) continue;
        const l = ohneSchlag.filter((m) => m.from === n && (m.to === z || springerWeg(pos, m.to, z) === d - 1));
        if (l.length) { best = { plan: 'vorposten', l, p: { ziel: feld(z), zuege: d } }; bestD = d; }
      }
    }
    if (best) return best;
  }

  // 2. Turm auf die offene Linie, dann auf die 7. Reihe
  const offen = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => !linienBauern(pos, f).length);
  const tuerme = [...b.pieces(ich, 'rook')];
  if (offen.length && !tuerme.some((t) => offen.includes(squareFile(t)))) {
    const l = ohneSchlag.filter((m) => b.rook.has(m.from) && offen.includes(squareFile(m.to)));
    if (l.length) return { plan: 'offeneLinie', l, p: { linie: 'abcdefgh'[squareFile(l[0].to)] } };
  }
  for (const t of tuerme) {
    if (!offen.includes(squareFile(t)) || reihe(t, ich) >= 6) continue;
    const ziel = [...b.pieces(du, 'pawn')].some((p) => reihe(p, ich) === 6) || reihe(b.kingOf(du)!, ich) === 7;
    if (!ziel) continue;
    const l = ohneSchlag.filter((m) => m.from === t && reihe(m.to, ich) === 6);
    if (l.length) return { plan: 'siebteReihe', l, p: {} };
  }

  // 3. Schwachen Bauern angreifen: isoliert und nicht von einem Bauern gedeckt
  for (const s of b.pieces(du, 'pawn')) {
    if (!istIsoliert(pos, s)) continue;
    const angr = pos.kingAttackers(s, ich, b.occupied).size();
    const l = ohneSchlag.filter((m) => !b.pawn.has(m.from) && !b.king.has(m.from) && !pos.kingAttackers(s, ich, b.occupied).has(m.from)
      && nach(pos, m).kingAttackers(s, ich, nach(pos, m).board.occupied).size() > angr);
    if (l.length) return { plan: 'schwacherBauer', l, p: { bauer: feld(s) } };
  }

  // 4. Bauernmehrheit (ohne Damen): auf dem Flügel mit mehr eigenen Bauern den Kandidaten vorziehen
  if (damenWeg(pos)) {
    for (const [a, z] of [[0, 3], [4, 7]]) {
      const meine = [...b.pieces(ich, 'pawn')].filter((p) => squareFile(p) >= a && squareFile(p) <= z);
      const deine = [...b.pieces(du, 'pawn')].filter((p) => squareFile(p) >= a && squareFile(p) <= z);
      if (meine.length <= deine.length) continue;
      // Kandidat: Bauer ohne gegnerischen Bauern vor sich auf der eigenen Linie, am weitesten vorn
      const kand = meine.filter((p) => !deine.some((q) => squareFile(q) === squareFile(p) && reihe(q, ich) > reihe(p, ich)))
        .sort((x, y) => reihe(y, ich) - reihe(x, ich));
      for (const k of kand) {
        const l = ohneSchlag.filter((m) => m.from === k);
        if (l.length) return { plan: 'mehrheit', l, p: { fluegel: a ? 'koenig' : 'dame' } };
      }
    }
  }

  // 5. Läuferpaar gegen Springer/Läufer: die Stellung öffnen (Bauernhebel)
  if (b.pieces(ich, 'bishop').size() === 2 && b.pieces(du, 'bishop').size() < 2) {
    const l = ohneSchlag.filter((m) => b.pawn.has(m.from) && attacks({ role: 'pawn', color: ich }, m.to, b.occupied).intersects(b.pieces(du, 'pawn')));
    if (l.length) return { plan: 'laeuferpaar', l, p: {} };
  }
  return null;
}

// ---------- Was hat sich durch deinen Zug geändert? (nach Art des Automated Chess Tutor) ----------

export type AenderungId = 'ungedeckt' | 'koenigOffen' | 'rochiert' | 'entwickelt' | 'vorposten' | 'offeneLinie'
  | 'doppelbauer' | 'isolani' | 'mitteMehr' | 'mitteWeniger' | 'aktiver' | 'passiver' | 'dameFrueh' | 'droht' | 'laeuferpaarWeg';
export interface Aenderung { id: AenderungId; gut: boolean; p: Record<string, string | number> }

/** Bis zu 3 Stellungsmerkmale, die sich durch den Zug m für die ziehende Seite geändert haben */
export function aenderungen(pos: Chess, m: NormalMove): Aenderung[] {
  const ich = pos.turn;
  const du = opposite(ich);
  const a = nach(pos, m);
  const out: Aenderung[] = [];
  const figur = pos.board.getRole(m.from)!;
  const ziel = zielFeld(pos, m);
  const ungedeckt = (p: Chess) => new Set([...p.board[ich].diff(p.board.pawn).diff(p.board.king)].filter((q) => p.kingAttackers(q, ich, p.board.occupied.without(q)).isEmpty()));
  const u0 = ungedeckt(pos);
  for (const q of ungedeckt(a)) if (!u0.has(q)) out.push({ id: 'ungedeckt', gut: false, p: { figur: a.board.getRole(q)!, feld: feld(q) } });
  const v = prinzipien(pos, ich);
  const n = prinzipien(a, ich);
  if (istRochade(pos, m)) out.push({ id: 'rochiert', gut: true, p: {} });
  else if (n.koenig < v.koenig) out.push({ id: 'koenigOffen', gut: false, p: {} });
  if (figur === 'queen' && unentwickelt(pos, ich).length >= 2) out.push({ id: 'dameFrueh', gut: false, p: {} });
  else if ((figur === 'knight' || figur === 'bishop') && reihe(m.from, ich) === 0) out.push({ id: 'entwickelt', gut: true, p: { figur, feld: feld(ziel) } });
  if (figur === 'knight' && vorposten(a, ich).includes(ziel)) out.push({ id: 'vorposten', gut: true, p: { feld: feld(ziel) } });
  if (figur === 'rook' && squareFile(m.from) !== squareFile(ziel) && !linienBauern(a, squareFile(ziel)).length) out.push({ id: 'offeneLinie', gut: true, p: { linie: 'abcdefgh'[squareFile(ziel)] } });
  // Bauernstruktur
  const linien = (p: Chess) => { const l = [0, 0, 0, 0, 0, 0, 0, 0]; for (const q of p.board.pieces(ich, 'pawn')) l[squareFile(q)]++; return l; };
  const l0 = linien(pos);
  const l1 = linien(a);
  for (let f = 0; f < 8; f++) if (l1[f] > 1 && l1[f] > l0[f]) out.push({ id: 'doppelbauer', gut: false, p: { linie: 'abcdefgh'[f] } });
  for (const q of a.board.pieces(ich, 'pawn')) {
    if (istIsoliert(a, q) && pos.board.pieces(ich, 'pawn').has(q) && !istIsoliert(pos, q)) { out.push({ id: 'isolani', gut: false, p: { feld: feld(q) } }); break; }
  }
  if (pos.board.pieces(ich, 'bishop').size() === 2 && a.board.pieces(ich, 'bishop').size() < 2 && pos.board.pieces(du, 'bishop').size() < 2) out.push({ id: 'laeuferpaarWeg', gut: false, p: {} });
  // Drohung: gezogene Figur greift jetzt etwas an, das sich lohnt
  const g = gegnerAmZug(a);
  if (g) {
    const w = gegnerGewinn(g, 2, false);
    if (w.wert >= 2 && w.feld !== undefined) out.push({ id: 'droht', gut: true, p: { opfer: a.board.getRole(w.feld)!, feld: feld(w.feld) } });
  }
  if (n.mitte - v.mitte >= 2) out.push({ id: 'mitteMehr', gut: true, p: {} });
  else if (v.mitte - n.mitte >= 2) out.push({ id: 'mitteWeniger', gut: false, p: {} });
  if (figur !== 'pawn' && figur !== 'king') {
    const f0 = felderVon(pos, m.from);
    const f1 = felderVon(a, ziel);
    if (f1 - f0 >= 4) out.push({ id: 'aktiver', gut: true, p: { figur, vorher: f0, nachher: f1 } });
    else if (f0 - f1 >= 4) out.push({ id: 'passiver', gut: false, p: { figur, vorher: f0, nachher: f1 } });
  }
  // Schlechtes zuerst (das will man wissen), höchstens 3
  return [...out.filter((x) => !x.gut), ...out.filter((x) => x.gut)].slice(0, 3);
}

/** Regeln je Level wie im Blatt (plus vereinbarte Ergänzungen) – für die Regelliste in der Oberfläche. */
export const BLATT: { id: string; level: Level }[] = [
  { id: 'allgemein', level: 1 },
  { id: 'droht', level: 1 },
  { id: 'matt', level: 1 },
  { id: 'schlagen1', level: 1 },
  { id: 'freibauerVor', level: 1 },
  { id: 'bauer', level: 1 },
  { id: 'mitte', level: 1 },
  { id: 'schlagen2', level: 2 },
  { id: 'ungedeckt', level: 2 },
  { id: 'schachSchlag', level: 2 },
  { id: 'eroeffnung', level: 3 },
  { id: 'zentrumFrei', level: 3 },
  { id: 'koenig', level: 3 },
  { id: 'bauerKoenig', level: 3 },
  { id: 'figurVerbessern', level: 3 },
  { id: 'gabel', level: 3 },
  { id: 'schlagenBauern', level: 4 },
  { id: 'freibauerSchutz', level: 4 },
  { id: 'freibauerAbwehr', level: 4 },
  { id: 'bauerMitte', level: 4 },
  { id: 'bauernAngreifen', level: 4 },
  { id: 'spiessFesselungAbzug', level: 4 },
  { id: 'gegnerKombi', level: 5 },
  { id: 'abtausch', level: 5 },
  { id: 'freibauerBlockade', level: 5 },
  { id: 'mattTurm', level: 5 },
  { id: 'ueberlastungHinlenkung', level: 5 },
  { id: 'l6aktiv', level: 6 },
  { id: 'l6mitte', level: 6 },
  { id: 'l6tuerme', level: 6 },
  { id: 'l6koenig', level: 6 },
  { id: 'l6bauern', level: 6 },
  { id: 'l6drohung', level: 6 },
  { id: 'l6bauerKombi', level: 6 },
  { id: 'l6plaene', level: 6 },
  { id: 'l6eroeffnung', level: 6 },
];
/** Regelblatt einer Stufe: Zeilen bis zu ihrem Level, ohne abgeschaltete, mit abweichenden Fassungen.
 *  ab = erste Stufe (1–9), ab der die Zeile in dieser Fassung gilt */
function blattRoh(nr: number): { id: string; level: Level }[] {
  const st = stufe(nr);
  const out: { id: string; level: Level }[] = [];
  for (const b of BLATT) {
    if (b.level > st.level) continue;
    // „Wenn du schlagen kannst, tu es“ gilt nur auf Level 1; ab Level 2 ersetzt die Schlagregel nach Figurenwerten sie
    if (b.id === 'schlagen1' && st.level >= 2) continue;
    const e = st.blatt?.[b.id];
    if (e === null) continue;
    out.push(e ? { id: e, level: b.level } : b);
  }
  return out;
}
export function blattFuerStufe(nr: number): { id: string; level: Level; ab: number }[] {
  return blattRoh(nr).map((z) => ({ ...z, ab: STUFEN.find((s) => blattRoh(s.nr).some((y) => y.id === z.id))?.nr ?? nr }));
}

/** Welche Zeile der Regelliste hat die Entscheidung ausgelöst (zum Aufleuchten) */
export function blattZeile(e: Entscheidung): string {
  switch (e.regel) {
    case 'matt': case 'mattDame': return 'matt';
    case 'koenigHeran': return e.level === 5 ? 'mattTurm' : 'matt';
    case 'mattTurm': return 'mattTurm';
    case 'mattAbwehr': case 'wegziehen': case 'decken': case 'angreiferSchlagen': return 'droht';
    case 'schlagen': return e.level === 1 ? 'schlagen1' : 'schlagen2';
    case 'notfall': return 'schlagen2';
    case 'abtausch': return 'abtausch';
    case 'taktik': return e.p.typ === 'schachSchlag' ? 'schachSchlag' : e.p.typ === 'gabel' ? 'gabel' : (e.p.typ === 'ueberlastung' || e.p.typ === 'hinlenkung') ? 'ueberlastungHinlenkung' : 'spiessFesselungAbzug';
    case 'rochade': case 'mittelbauer': case 'springer': case 'laeufer': case 'tuermeDoppeln': return 'eroeffnung';
    case 'koenigMitte': return 'koenig';
    case 'figurVerbessern': return 'figurVerbessern';
    case 'freibauerVor': return 'freibauerVor';
    case 'freibauerTurm': case 'freibauerKoenig': return 'freibauerSchutz';
    case 'freibauerAbwehrTurm': return 'freibauerAbwehr';
    case 'freibauerBlockade': return 'freibauerBlockade';
    case 'bauernAngreifen': return 'bauernAngreifen';
    case 'bauerSchlagen': return 'schlagenBauern';
    case 'bauerMitte': return 'bauerMitte';
    case 'bauer': return 'bauer';
    case 'l6': return 'l6' + e.p.prinzip;
    case 'buch': return 'l6eroeffnung';
    case 'plan': return 'l6plaene';
    default: return 'mitte';
  }
}

export interface Pruefung {
  /** was das Blatt auf diesem Level gezogen hätte */
  blatt: Entscheidung | null;
  /** dein Zug ist einer der Züge, die die Regel vorgibt */
  passt: boolean;
  /** was der Gegner nach deinem Zug gewinnen kann (Punkte, MATT = Matt in 1) */
  verlust: number;
  feld?: string;
  matt: boolean;
  /** was sich durch deinen Zug an der Stellung geändert hat */
  aenderungen: Aenderung[];
}

/** Regel-Check für den Zug des Spielers (UCI wie chessops). */
export function pruefe(pos: Chess, uci: string, level: Level, aus?: readonly string[]): Pruefung {
  const blatt = waehle(pos, level, { zufall: false, aus });
  const m = zuege(pos).find((x) => makeUci(x) === uci);
  if (!m) return { blatt, passt: false, verlust: 0, matt: false, aenderungen: [] };
  const a = nach(pos, m);
  const v = a.isCheckmate() ? { wert: 0 } : gegnerGewinn(a, (Math.max(level, 2) as Level), true);
  const g = (opfer(pos, m) ? WERT[opfer(pos, m)!] : 0) + (m.promotion ? 8 : 0);
  const verlust = v.matt ? MATT : Math.max(0, v.wert - g);
  return { blatt, passt: !!blatt && blatt.auch.includes(uci), verlust, feld: v.feld !== undefined && verlust > 0 ? feld(v.feld) : undefined, matt: !!v.matt, aenderungen: aenderungen(pos, m) };
}
