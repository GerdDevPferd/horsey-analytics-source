// Regel-Gegner nach Leons „Schachblatt“: Der Gegner geht die Regeln von oben nach unten durch und nimmt den ersten Zug,
// den eine Regel vorgibt. Er denkt höchstens bis zur nächsten Antwort voraus (Ausnahme: Taktiken, die brauchen den
// eigenen Folgezug). Zufall nur bei echtem Gleichstand; ohne Zufall entscheidet die feste Reihenfolge (UCI-Sortierung).
// Levels bauen aufeinander auf: 1 Grundlagen · 2 Ausführliche Schlagregel · 3 Gute Orte · 4 Bauern · 5 Letzte Kniffe ·
// 6 Prinzipien (entscheiden zwischen gleich guten Zügen, siehe prinzipWahl) + Eröffnungsbuch.
import { Chess } from 'chessops/chess';
import { SquareSet } from 'chessops/squareSet';
import { attacks, ray } from 'chessops/attacks';
import { makeUci, opposite, parseUci, squareFile, squareRank } from 'chessops/util';
import type { Color, NormalMove, Role, Square } from 'chessops/types';
import { makeFen } from 'chessops/fen';
import { BUCH } from './buch';
import { BUCH_BAUERN } from './buchBauern';
import { MATT_GRENZE, MATT_WERT, Pruefsuche } from './suche';
import { MERKMALE, type Merkmal } from './stellung';

export type Level = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export const LEVELS: Level[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
/** Nur für Tests: einzelne Regeln abschalten (Namen siehe an()) */
export const TEST = { aus: new Set<string>() };
/** für die Dauer eines waehle()-Aufrufs abgeschaltete Regeln (Stufen unter Level 2) */
let AUS_JETZT: ReadonlySet<string> = new Set();
const an = (id: string) => !TEST.aus.has(id) && !AUS_JETZT.has(id);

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
  | 'pruefung'
  | 'l6'
  | 'tauschAnbieten'
  | 'prophylaxe'
  | 'quadratVor'
  | 'quadratAbwehr'
  | 'opposition'
  | 'lucena'
  | 'philidor'
  | 'abschneiden'
  | 'ecke';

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
  /** Oberste Stufe: der erste Regelzug fiel in der Prüfsuche durch, gespielt wird deshalb dieser */
  pruefung?: Einwand;
}

/** Warum die Prüfsuche den ersten Regelzug verwirft (oberste Stufe). Die Zugfolge belegt das Urteil. */
export interface Einwand {
  /** der verworfene Zug und seine Regel */
  statt: Entscheidung;
  /** verliert: der Zug kostet Material · matt: er wird matt gesetzt · patt: er führt zum Patt ·
   *  wiederholung: er führt, obwohl er besser steht, zu einer schon dagewesenen Stellung ·
   *  dauerschach: nach ihm kann der Gegner eine Stellung wiederholen, obwohl er selbst besser steht ·
   *  rettet: der gespielte Zug hält in schlechterer Stellung durch Wiederholung remis ·
   *  karg: danach reicht der eigene Vorteil kaum noch zum Mattsetzen · kargRettet: der gespielte Zug lässt dem Gegner so wenig ·
   *  verpasst: der gespielte Zug gewinnt mehr · verpasstMatt: der gespielte Zug setzt matt ·
   *  stellung: gleich viel Material, aber der gespielte Zug führt zur besseren Stellung */
  art: 'verliert' | 'matt' | 'patt' | 'wiederholung' | 'dauerschach' | 'rettet' | 'karg' | 'kargRettet' | 'verpasst' | 'verpasstMatt' | 'stellung';
  /** verlorene bzw. gewonnene Punkte (bei Matt: Züge bis zum Matt; bei stellung: Bauern, auf Zehntel) */
  punkte: number;
  /** was der gespielte Zug trotzdem verliert (nur bei „verliert“) */
  rest: number;
  /** Zugfolge in UCI, die das zeigt; beginnt mit dem verworfenen Zug, bei „verpasst…“ mit dem gespielten */
  linie: string[];
  /** geprüfte Tiefe in Halbzügen */
  tiefe: number;
  /** nur bei „stellung“: worin der gespielte Zug am Ende der Zugfolgen besser steht, das Wichtigste zuerst */
  merkmale?: Merkmal[];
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

/** Sortierung a1, a2 … h8 wie bei den UCI-Namen (Linie vor Reihe) */
const RANG = Array.from({ length: 64 }, (_, i) => squareFile(i) * 8 + squareRank(i));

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
  return out.sort((a, b) => RANG[a.from] - RANG[b.from] || RANG[a.to] - RANG[b.to]);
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
  const ctx = pos.ctx();
  const ziele = pos.board[opposite(pos.turn)];
  for (const from of pos.board[pos.turn]) {
    const z = pos.epSquare !== undefined && pos.board.pawn.has(from) ? ziele.with(pos.epSquare) : ziele;
    for (const to of pos.dests(from, ctx).intersect(z)) best = Math.max(best, see(pos, from, to));
  }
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
function taktik(pos: Chess, level: Level, zz: NormalMove[], ohneTaktik: number, eineReicht = false): { m: NormalMove; typ: TaktikTyp; gewinn: number }[] {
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
      if (eineReicht && out.length) return out;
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
type Vorschlag = { l: NormalMove[]; regel: RegelId } | null;
function eroeffnung(pos: Chess, zz: NormalMove[]): Vorschlag {
  for (const f of EROEFFNUNG) { const r = eroeffnungsZug(pos, zz, f); if (r) return r; }
  return null;
}
function eroeffnungsZug(pos: Chess, zz: NormalMove[], was: (typeof EROEFFNUNG)[number]): Vorschlag {
  const ich = pos.turn;
  const b = pos.board;
  if (was === 'rochade') {
    const roch = hatRochiert(pos, ich) ? [] : zz.filter((m) => istRochade(pos, m));
    const kurz = roch.filter((m) => m.to > m.from);
    return roch.length ? { l: kurz.length ? kurz : roch, regel: 'rochade' } : null;
  }
  if (was === 'mitte1' || was === 'mitte2') {
    if (mittelbauernVor(pos, ich) >= (was === 'mitte1' ? 1 : 2)) return null;
    const l = zz.filter((m) => b.pawn.has(m.from) && zentrum(m.from) && reihe(m.from, ich) === 1 && squareFile(m.to) === squareFile(m.from) && reihe(m.to, ich) === 3);
    return l.length ? { l, regel: 'mittelbauer' } : null;
  }
  // Entwicklungszüge: von der Grundreihe weg, nicht an den Rand, nicht über die eigene Hälfte hinaus
  const offen = unentwickelt(pos, ich);
  const role: Role = was === 'springer' ? 'knight' : 'bishop';
  const l = zz.filter((m) => b.getRole(m.from) === role && offen.includes(m.from) && reihe(m.to, ich) >= 1 && reihe(m.to, ich) <= 3 && randAbstand(m.to) >= 1);
  return l.length ? { l, regel: was } : null;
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

/**
 * Reihenfolge der ruhigen Regeln: Greifen „Was droht?“ und Schlagen/Taktik nicht, entscheidet die erste Regel aus dieser Liste,
 * die einen Zug vorgibt. Welche davon auf einem Level gelten, steht in regelZug() bzw. plan().
 */
export const FOLGE = [
  'ecke', 'quadratVor', 'quadratAbwehr', 'opposition', 'lucena', 'philidor',
  'rochade', 'mitte1', 'springer', 'laeufer', 'mitte2', 'tuerme',
  'freiVor', 'abschneiden', 'freiSchutz', 'freiAbwehr', 'tauschAnbieten', 'bauernAngreifen', 'bauerSchlagen',
  'koenigsangriff', 'vorposten', 'offeneLinie', 'siebteReihe', 'zweiSchwaechen', 'schwacherBauer', 'rueckstaendig', 'mehrheit', 'laeuferpaar', 'laeuferTausch', 'laeuferSpringer',
  'prophylaxe', 'figur', 'koenigMitte', 'bauerMitte', 'bauer',
] as const;
/** Züge, die vor den ruhigen Regeln wegfallen (jeweils nur, solange andere übrig bleiben), in dieser Reihenfolge */
export const FILTER = ['gegnerKombi', 'ungedeckt', 'bauernSchonen', 'koenig', 'zentrumFrei', 'dame', 'schlechterLaeufer', 'geschlossen', 'quadrat', 'pendeln'] as const;
const EROEFFNUNG = ['rochade', 'mitte1', 'springer', 'laeufer', 'mitte2'] as const;
const PLAENE: readonly PlanId[] = ['koenigsangriff', 'vorposten', 'offeneLinie', 'siebteReihe', 'zweiSchwaechen', 'schwacherBauer', 'rueckstaendig', 'mehrheit', 'laeuferpaar', 'laeuferTausch', 'laeuferSpringer'];
/** Andere Reihenfolge, nur für Tests */
export interface Reihenfolge { folge: readonly string[]; filter: readonly string[]; schlagenZuerst?: boolean }

export interface Optionen {
  /** andere Reihenfolge der Regeln, nur für Tests */
  reihenfolge?: Reihenfolge;
  /** Zufall bei Gleichstand; aus = immer derselbe Zug */
  zufall: boolean;
  rng?: Rng;
  /** abgeschaltete Regeln (siehe STUFEN) */
  aus?: readonly string[];
  /** Regelzüge mit einer Suche dieser Tiefe (Halbzüge) prüfen; 0 = keine Prüfung (siehe STUFEN) */
  pruefTiefe?: number;
  /** Die Prüfung zählt auch die Stellung (stellung.ts); ein Regelzug darf so viele Hundertstel Bauern schlechter sein als der beste Zug */
  nachsicht?: number;
  /** bisherige Stellungen der Partie (stellungsSchluessel); damit wiederholt die oberste Stufe vorn im Material keine Stellung */
  verlauf?: readonly string[];
}

/** Stellung ohne Zugzähler, für den Vergleich auf Wiederholung */
export const stellungsSchluessel = (pos: Chess): string => makeFen(pos.toSetup()).split(' ').slice(0, 4).join(' ');

/** So weit schaut „Im Vorteil nicht abwarten“ zurück */
const PENDEL_HALBZUEGE = 12;
/** Felder der eigenen Figuren aus einem stellungsSchluessel */
const eigeneAufstellung = (schluessel: string, c: Color): string =>
  schluessel.split(' ')[0].replace(/\d/g, (n) => '-'.repeat(Number(n))).replace(c === 'white' ? /[a-z]/g : /[A-Z]/g, '-');

export function waehle(pos: Chess, level: Level, opt: Optionen = { zufall: true }): Entscheidung | null {
  const vorher = AUS_JETZT;
  AUS_JETZT = new Set(opt.aus ?? []);
  try {
    let e = waehleKern(pos, level, opt);
    if (e && opt.pruefTiefe) e = geprueft(pos, level, opt, e, opt.pruefTiefe);
    if (e) e.fen = makeFen(pos.toSetup());
    // Stufe 1 schlägt ohne Figurenwerte; welche Figur es am Ende trifft, steht erst nach dem Gleichstand fest
    if (e?.p.l1) e.p.opfer = opfer(pos, e.move)!;
    return e;
  } finally {
    AUS_JETZT = vorher;
  }
}

/** Regeln, deren Zug die Prüfsuche nicht anfasst: Er steht schon fest oder ist selbst zu Ende gerechnet */
const OHNE_PRUEFUNG: ReadonlySet<RegelId> = new Set(['einziger', 'matt', 'mattDame', 'mattTurm', 'koenigHeran']);
/** So viel darf ein Buchzug kosten: Gambits geben einen Bauern */
const BUCH_NACHSICHT = 100;

/**
 * Oberste Stufe: Die Regeln schlagen vor, eine Suche prüft. Besteht der Regelzug, bleibt es bei ihm. Fällt er durch, gehen die
 * Regeln noch einmal von oben durch, aber nur mit den Zügen, die nach der Suche gleich viel Material halten wie der beste
 * (mit `nachsicht`: deren Stellung samt Material höchstens so viel schlechter ist).
 */
function geprueft(pos: Chess, level: Level, opt: Optionen, e: Entscheidung, tiefe: number): Entscheidung {
  if (OHNE_PRUEFUNG.has(e.regel)) return e;
  const s = new Pruefsuche(pos, tiefe, opt.nachsicht !== undefined, opt.verlauf);
  // Beim Matt gibt es nichts nachzusehen
  const mindestens = Math.abs(s.best) < MATT_GRENZE ? s.best - (opt.nachsicht ?? 0) : s.best;
  const alle = zuege(pos);
  const zug = (uci: string) => alle.find((m) => makeUci(m) === uci)!;
  const grenze = e.regel === 'buch' ? mindestens - BUCH_NACHSICHT : mindestens;
  const gewesen = new Set(s.best > 0 ? opt.verlauf : []);
  const wiederholt = (m: NormalMove) => gewesen.size > 0 && gewesen.has(stellungsSchluessel(nach(pos, m)));
  if (s.haelt(e.move, grenze) && !wiederholt(e.move)) {
    // „ebenso möglich“ sind nur Züge, die die Prüfung auch bestehen
    const auch = e.auch.filter((u) => u === e.uci || (s.haelt(zug(u), grenze) && !wiederholt(zug(u))));
    return { ...e, auch };
  }
  const gut = alle.filter((m) => s.haelt(m, mindestens));
  // Die Suche kürzt Zugfolgen je nach Fragestellung verschieden ab; besteht deshalb kein Zug, gilt ihr bester
  if (!gut.length) gut.push(zug(s.bester));
  const neue = gut.filter((m) => !wiederholt(m));
  // Hält nur eine Wiederholung das Material, dann lieber wiederholen
  if (!neue.length && gut.some((m) => makeUci(m) === e.uci)) return { ...e, auch: [e.uci] };
  const nur = new Set((neue.length ? neue : gut).map(makeUci));
  let neu = waehleKern(pos, level, opt, nur)!;
  // Mit nur einem Zug oder nach „kleinster Verlust“ hat die Prüfung entschieden, nicht die Regel
  if (neu.regel === 'einziger' || neu.regel === 'notfall') neu = { ...neu, regel: 'pruefung', level, p: { ...neu.p, zahl: nur.size } };
  return { ...neu, pruefung: einwand(pos, s, e, neu) };
}

function einwand(pos: Chess, s: Pruefsuche, statt: Entscheidung, neu: Entscheidung): Einwand {
  const ich = pos.turn;
  const { tiefe, best } = s;
  const v = s.variante(statt.move);
  // Punkte sind ganze Figurenwerte: was am Ende der Zugfolge auf dem Brett steht
  const stand = bilanz(pos, ich);
  if (v.wert >= best || (v.wiederholt && v.linie.length === 1)) return { statt, art: 'wiederholung', punkte: 0, rest: 0, linie: [statt.uci], tiefe };
  if (best >= MATT_GRENZE) return { statt, art: 'verpasstMatt', punkte: Math.ceil((MATT_WERT - best) / 2), rest: 0, linie: s.variante(neu.move).linie, tiefe };
  if (v.wert <= -MATT_GRENZE) return { statt, art: 'matt', punkte: Math.floor((MATT_WERT + v.wert) / 2), rest: 0, linie: v.linie, tiefe };
  if (v.wiederholt && best < MATT_GRENZE) return { statt, art: 'dauerschach', punkte: 0, rest: 0, linie: v.linie, tiefe };
  const n = s.variante(neu.move);
  if (n.wiederholt) return { statt, art: 'rettet', punkte: 0, rest: 0, linie: n.linie, tiefe };
  const hier = v.material / 100, dort = n.material / 100;
  if (v.karg && hier > 0 && !n.karg) return { statt, art: 'karg', punkte: 0, rest: 0, linie: bisZumErgebnis(pos, v.linie, ich, hier), tiefe };
  if (n.karg && dort < 0 && !v.karg) return { statt, art: 'kargRettet', punkte: 0, rest: 0, linie: bisZumErgebnis(pos, n.linie, ich, dort), tiefe };
  const patt = spiele(pos, v.linie).isStalemate();
  if (!patt && n.merkmale && v.merkmale && dort <= hier) {
    const mehr = (g: Merkmal) => n.merkmale![g] - v.merkmale![g];
    const merkmale = MERKMALE.filter((g) => mehr(g) >= 10).sort((a, b) => mehr(b) - mehr(a)).slice(0, 2);
    return { statt, art: 'stellung', punkte: Math.max(1, Math.round((n.wert - v.wert) / 10)) / 10, rest: 0, linie: v.linie, tiefe, merkmale };
  }
  if (!patt && hier >= stand) return { statt, art: 'verpasst', punkte: dort - stand, rest: 0, linie: bisZumErgebnis(pos, n.linie, ich, dort), tiefe };
  return { statt, art: patt ? 'patt' : 'verliert', punkte: stand - hier, rest: Math.max(0, stand - dort), linie: bisZumErgebnis(pos, v.linie, ich, hier), tiefe };
}

const spiele = (pos: Chess, linie: string[]) => {
  const p = pos.clone();
  for (const u of linie) p.play(parseUci(u)!);
  return p;
};
/** Zugfolge dort beenden, wo das Material steht und bleibt, das die Suche meldet (ruhige Züge am Ende sagen nichts aus) */
function bisZumErgebnis(pos: Chess, linie: string[], ich: Color, wert: number): string[] {
  let n = linie.length;
  while (n > 1 && bilanz(spiele(pos, linie), ich) === wert && bilanz(spiele(pos, linie.slice(0, n - 1)), ich) === wert) n--;
  return linie.slice(0, n);
}

/**
 * Spielstufen für die Oberfläche (Leon 14.12.: kleinere Sprünge unter 1350). Eine Stufe ist ein Level,
 * bei dem einzelne Regeln noch fehlen: 1 „Erste Schritte“ schlägt alles, sieht aber keine Drohungen;
 * 3 „Figurenwerte“ zählt Material, aber nur auf dem einen Feld; 4 „Schlagfolgen“ rechnet Abtausch über das ganze Brett,
 * lässt aber noch Figuren ungedeckt.
 */
/** Spielstärke-Stufen (Leon 14.12.): unter Level 2 Zwischenstufen, die einzelne Regeln abschalten.
 *  blatt: Zeilen des Regelblatts, die auf dieser Stufe wegfallen (null) oder anders lauten (neue id). 
 *  elo: geschätztes Lichess-Rating im Schnellschach, aus je 600 Partien gegen die Maia-Netze der Lichess-Bots maia1, maia5 und maia9
 *  (25.12.; deren Ratings an dem Tag: 1554, 1666, 1753; im Blitz 1291, 1398, 1573, dort liegt die Stufe rund 230 niedriger). */
export interface Stufe { nr: number; level: Level; aus: readonly string[]; elo: number; /** Zahl nur grob: außerhalb des Bereichs, in dem die Vergleichsgegner etwas aussagen */ grob?: boolean; /** eigener Name (texte.ts, Schlüssel s.<name>) */ name?: string; /** Regelzüge mit einer Suche dieser Tiefe (Halbzüge) prüfen; auf jeder Stufe einstellbar */ pruefTiefe?: number; /** Die Prüfung zählt auch die Stellung (siehe Optionen) */ nachsicht?: number; blatt?: Readonly<Record<string, string | null>> }
const REGEL_STUFEN: Stufe[] = [
  { nr: 1, level: 1, aus: ['droht', 'mitteTie', 'mattTechnik', 'freibauer', 'bauerRegel'], elo: 950, grob: true, blatt: { drohtUngedeckt: null, mattDame: null, freibauerVor: null, bauer: null, mitte: 'zufall', mitteTie: null } },
  { nr: 2, level: 1, aus: [], elo: 1100, grob: true },
  { nr: 3, level: 2, aus: ['sicher', 'ruhe', 'ungedeckt'], elo: 1200, grob: true, blatt: { schlagen2: 'schlagen2a', sicher: null, ungedeckt: null } },
  { nr: 4, level: 2, aus: ['ruhe', 'ungedeckt'], elo: 1400, blatt: { schlagen2: 'schlagen2a', ungedeckt: null } },
  { nr: 5, level: 2, aus: [], elo: 1475 },
  { nr: 6, level: 3, aus: [], elo: 1550 },
  { nr: 7, level: 4, aus: [], elo: 1575 },
  { nr: 8, level: 5, aus: [], elo: 1625 },
  // Ab hier prüft dazu eine Suche den Regelzug, je Stufe einen Zug tiefer. Level 6 und 7 (Prinzipien, Pläne) teilen sich eine
  // Stufe: Einzeln war die obere im Test nicht messbar stärker (53 ± 2 %, 400 Partien), ebenso Level 9 bei gleicher Tiefe wie 8.
  { nr: 9, level: 7, aus: [], elo: 1725, name: 'plaene', pruefTiefe: 2 },
  { nr: 10, level: 8, aus: [], elo: 1850, pruefTiefe: 4 },
  { nr: 11, level: 9, aus: [], elo: 1975, grob: true, pruefTiefe: 6 },
  // Leon 25.12.: nicht tiefer rechnen. Darum zählt die Prüfung ab hier auch die Stellung, erst nachsichtig, dann streng
  { nr: 12, level: 9, aus: [], elo: 2200, grob: true, name: 'abwaegen', pruefTiefe: 6, nachsicht: 30 },
];
/** Oberste Stufe: alle Regeln, am strengsten geprüft */
export const PRUEF_STUFE: Stufe & { pruefTiefe: number; nachsicht: number } = { nr: REGEL_STUFEN.length + 1, level: 9, aus: [], elo: 2300, grob: true, name: 'streng', pruefTiefe: 6, nachsicht: 10 };
export const STUFEN: Stufe[] = [...REGEL_STUFEN, PRUEF_STUFE];
/** Stufen, auf denen eine Suche den Regelzug prüft, von der niedrigsten an */
export const STUFEN_MIT_PRUEFUNG = STUFEN.filter((s) => s.pruefTiefe);
export const stufe = (nr: number): Stufe => STUFEN.find((s) => s.nr === nr) ?? STUFEN[1];
/** Stufe zu einem alten Level 1–6 (gespeicherte Einstellungen) */
export const stufeVonLevel = (l: number): number => STUFEN.find((s) => s.level >= l && !s.aus.length)?.nr ?? 2;
/** Stufe, die einer Spielstärke (Elo) am nächsten liegt */
export const stufeFuerElo = (elo: number): number => STUFEN.reduce((a, b) => (Math.abs(b.elo - elo) < Math.abs(a.elo - elo) ? b : a)).nr;

/** nur: höchstens diese Züge (UCI) kommen in Frage – auf der obersten Stufe die, die die Prüfsuche bestanden haben */
function waehleKern(pos: Chess, level: Level, opt: Optionen, nur?: ReadonlySet<string>): Entscheidung | null {
  const rng: Rng | null = opt.zufall ? (opt.rng ?? Math.random) : null;
  const ich = pos.turn;
  const du = opposite(ich);
  let alle = nur ? zuege(pos).filter((m) => nur.has(makeUci(m))) : zuege(pos);
  if (!alle.length) return null;
  if (alle.length === 1) return ent(pos, alle[0], 'einziger', 1, {});
  // Remis vermeiden (L2): wer vorn liegt, setzt nicht patt und wiederholt keine Stellung
  if (level >= 2 && an('remis') && bilanz(pos, ich) >= 1) {
    const frueher = new Set(opt.verlauf);
    const ohne = alle.filter((m) => { const a = nach(pos, m); return !a.isStalemate() && !frueher.has(stellungsSchluessel(a)); });
    if (ohne.length) alle = ohne;
  }
  // Falscher Läufer (L8): nicht in „Läufer und Randbauer, falsche Eckfarbe“ abwickeln – das ist trotz Vorteil remis
  if (level >= 8 && an('falscherLaeufer') && bilanz(pos, ich) >= 1 && !falscherLaeufer(pos, ich)) {
    const ohne = alle.filter((m) => !falscherLaeufer(nach(pos, m), ich));
    if (ohne.length) alle = ohne;
  }
  const wahl = (l: NormalMove[], regel: RegelId, lv: Level, p: Record<string, string | number> = {}) => {
    // Level 6: lässt die Regel mehrere Züge zu, entscheiden die Prinzipien
    if (level >= 6 && l.length > 1 && an('l6prinzipien')) {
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

  // Eröffnung kennen (L9): Stellung im Buch → einen Buchzug spielen (bei Zufall gewichtet nach Zahl der Linien)
  if (level >= 9 && an('buch')) {
    const eintrag = BUCH[stellungsSchluessel(pos)];
    if (eintrag) {
      const l = eintrag.split(' ').map((x) => { const [u, c] = x.split(':'); return { m: alle.find((m) => makeUci(m) === u), c: Number(c) }; }).filter((x) => x.m);
      if (l.length) {
        let w = l[0];
        if (rng) {
          // auslosen: Je mehr benannte Linien durch einen Zug gehen, desto öfter kommt er dran (Theoriedichte); ohne Zufall der verbreitetste
          let r = rng() * l.reduce((n, x) => n + x.c, 0);
          w = l.find((x) => (r -= x.c) < 0) ?? l[0];
        }
        return { ...ent(pos, w.m!, 'buch', 9, { linien: w.c }), auch: l.map((x) => makeUci(x.m!)) };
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
  /** Bringt der Schlag- oder Umwandlungszug allein schon, was die Taktik verspricht? Dann ist es keine Kombination (z. B. nur zurückgeschlagen) */
  const ohneKombination = (t: { m: NormalMove; gewinn: number }) =>
    t.m.promotion ? t.gewinn <= netto(t.m) : !!opfer(pos, t.m) && t.gewinn <= see(pos, t.m.from, t.m.to);
  const schlagAngaben = (m: NormalMove) => ({ opfer: opfer(pos, m)!, tausch: verlust(m).wert > 0 && netto(m) === 0 ? 1 : 0 });

  const wasDroht = (): Entscheidung | null => {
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
        // Die Begründung richtet sich nach dem gewählten Zug: Er kann auch eine andere Figur als den Angreifer schlagen
        const benenne = (e: Entscheidung): Entscheidung => {
          const m = e.move;
          if (droht.matt) return { ...e, regel: 'mattAbwehr', level: 1 };
          if (m.from === droht.feld) return { ...e, regel: 'wegziehen', level: 1 };
          if (!opfer(pos, m) || !p.bedroht) return { ...e, regel: 'decken', level: 1 };
          const greiftAn = m.to === pos.epSquare || pos.kingAttackers(droht.feld!, du, pos.board.occupied).has(m.to);
          if (greiftAn || level === 1) return { ...e, regel: 'angreiferSchlagen', level: 1 };
          return { ...e, regel: 'schlagen', level: 2, p: { ...e.p, ...schlagAngaben(m) } };
        };
        // ab L2: Unter den Abwehrzügen zuerst einen, der zugleich eine Taktik ist (Abwehr mit Gewinn)
        if (level >= 2) {
          const tk = taktik(pos, level, b, 0);
          if (tk.length) {
            const bt = besteNach(tk, (x) => x.gewinn);
            const w = mitte(pos, bt.map((x) => x.m), rng);
            const t = bt.find((x) => x.m === w.m)!;
            if (ohneKombination(t)) return t.m.promotion ? ent(pos, w.m, 'freibauerVor', 1, {}, w.gleich, w.zufall) : benenne(ent(pos, w.m, 'decken', 1, p, w.gleich, w.zufall));
            return ent(pos, w.m, 'taktik', TAKTIK_LEVEL[t.typ], { typ: t.typ, gewinn: t.gewinn, ...p, abwehr: droht.matt ? 1 : 2 }, w.gleich, w.zufall);
          }
        }
        const weg = b.filter((m) => m.from === droht.feld);
        const schl = b.filter((m) => opfer(pos, m));
        const decken = b.filter((m) => m.from !== droht.feld && !opfer(pos, m));
        const alleGleich = droht.matt || weg.length === b.length || schl.length === b.length;
        return benenne(wahl(alleGleich || !decken.length ? b : decken, 'decken', 1, p));
      }
    }

    return null;
  };

  const schlagen = (): Entscheidung | null => {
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
        // Was bleibt nach dem Tausch (L8)? Kein gleicher Tausch in ein schlechteres Endspiel
        if (level >= 8 && an('nachTausch') && n === 0 && verlust(m).wert > 0 && schlechterNachTausch(pos, m)) return false;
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
        if (ohneKombination(t)) return t.m.promotion ? ent(pos, w.m, 'freibauerVor', 1, {}, w.gleich, w.zufall) : ent(pos, w.m, 'schlagen', 2, schlagAngaben(w.m), w.gleich, w.zufall);
        return ent(pos, w.m, 'taktik', TAKTIK_LEVEL[t.typ], { typ: t.typ, gewinn: t.gewinn }, w.gleich, w.zufall);
      }
      if (ok.length) {
        const b = besteNach(ok, (m) => netto(m) * 100 + WERT[opfer(pos, m)!]);
        const v = verlust(b[0]).wert;
        const regel: RegelId = level >= 5 && v > 0 && bilanz(pos, ich) > 0 ? 'abtausch' : 'schlagen';
        return wahl(b, regel, regel === 'abtausch' ? 5 : 2, { opfer: opfer(pos, b[0])!, tausch: v > 0 && netto(b[0]) === 0 ? 1 : 0 });
      }
    }

    return null;
  };

  const e0 = opt.reihenfolge?.schlagenZuerst ? schlagen() ?? wasDroht() : wasDroht() ?? schlagen();
  if (e0) return e0;
  // Umwandeln, sobald es ohne Verlust geht: Eine neue Dame steht meist ungedeckt, sonst fiele der Zug unten heraus
  if (level >= 2 && an('umwandeln')) {
    const um = alle.filter((m) => m.promotion && netto(m) > 0 && !nach(pos, m).isStalemate());
    if (um.length) return wahl(besteNach(um, netto), 'freibauerVor', 1);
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
  // Züge aussortieren, solange andere übrig bleiben
  const behalte = (f: (m: NormalMove) => boolean) => { const gut = sicher.filter(f); if (gut.length) sicher = gut; };
  const filter: Record<(typeof FILTER)[number], () => void> = {
    // ab L2: keine Figur ungedeckt lassen (Turochamp) – Züge, nach denen mehr eigene Figuren ungedeckt sind, fallen weg
    ungedeckt() {
      if (level < 2 || !an('ungedeckt')) return;
      const zahl = (p: Chess) => {
        let n = 0;
        for (const q of p.board[ich].diff(p.board.pawn).diff(p.board.king)) if (p.kingAttackers(q, ich, p.board.occupied.without(q)).isEmpty()) n++;
        return n;
      };
      const jetzt = zahl(pos);
      behalte((m) => zahl(nach(pos, m)) <= jetzt);
    },
    // Bauern schonen (L4): keine neuen Doppel- oder isolierten Bauern ohne Gegenwert; Freibauern laufen und wandeln um wie sonst
    bauernSchonen() {
      if (level < 4 || !an('bauernSchonen')) return;
      const jetzt = bauernSchwaechen(pos, ich);
      behalte((m) => (pos.board.pawn.has(m.from) && istFreibauer(pos, m.from)) || bauernSchwaechen(nach(pos, m), ich) <= jetzt);
    },
    // ab L5: Gegner-Kombination prüfen – keinen Zug, nach dem der Gegner eine Kombination hat, die das Level selbst kennt
    gegnerKombi() {
      if (level >= 5 && an('gegnerKombination')) behalte((m) => { const a = nach(pos, m); return taktik(a, level, zuege(a), 0, true).length === 0; });
    },
    // König bleibt in der Ecke, solange Damen auf dem Brett sind (L3)
    koenig() { if (level >= 3 && !damenWeg(pos)) behalte((m) => !pos.board.king.has(m.from) || istRochade(pos, m)); },
    // Nicht direkt vor die eigenen Zentrumsbauern ziehen, solange sie noch auf dem Ausgangsfeld stehen (L3)
    zentrumFrei() { if (level >= 3 && !damenWeg(pos) && an('zentrumFrei')) behalte((m) => !blockiertZentrum(pos, m)); },
    // Dame erst, wenn Springer und Läufer draußen sind (L3)
    dame() { if (level >= 3 && !damenWeg(pos) && unentwickelt(pos, ich).length) behalte((m) => !pos.board.queen.has(m.from)); },
    // Schlechter Läufer (L7): eigene Bauern nicht auf die Farbe des einzigen eigenen Läufers stellen
    schlechterLaeufer() {
      const lf = pos.board.pieces(ich, 'bishop');
      if (level < 7 || !an('schlechterLaeufer') || lf.size() !== 1) return;
      const hell = feldHell(lf.first()!);
      behalte((m) => !pos.board.pawn.has(m.from) || !!opfer(pos, m) || istFreibauer(pos, m.from) || (reihe(m.from, ich) === 1 && zentrum(m.from)) || feldHell(m.to) !== hell || feldHell(m.from) === hell);
    },
    // Springer gegen Läufer (L7): Stellung geschlossen halten, keine Bauernhebel
    geschlossen() {
      if (level >= 7 && an('laeuferSpringer') && leichtfiguren(pos, ich) === 'knight' && leichtfiguren(pos, du) === 'bishop') behalte((m) => !istHebel(pos, m));
    },
    // Quadratregel (L8): im Bauernendspiel keinen Zug, nach dem ein gegnerischer Freibauer nicht mehr einzuholen ist
    quadrat() {
      if (level >= 8 && an('bauernEndspiel') && pos.board.occupied.diff(pos.board.pawn).diff(pos.board.king).isEmpty()) behalte((m) => !laeufer(nach(pos, m), du).length);
    },
    // Im Vorteil nicht abwarten (L4): mit mehr Material keinen Zug, nach dem alle eigenen Figuren wieder so stehen wie vor Kurzem. Sonst nehmen sich zwei
    // Regeln gegenseitig zurück, solange der Gegner andere Züge macht (Leon 25.12.: Kf7 „zur Mitte“, Kg8 „Bauern angreifen“). Bei gleichem Material darf er abwarten
    pendeln() {
      if (level < 4 || !an('pendeln') || !opt.verlauf?.length || bilanz(pos, ich) <= 0) return;
      const frueher = new Set(opt.verlauf.slice(-PENDEL_HALBZUEGE).map((f) => eigeneAufstellung(f, ich)));
      behalte((m) => !frueher.has(eigeneAufstellung(stellungsSchluessel(nach(pos, m)), ich)));
    },
  };
  for (const f of opt.reihenfolge?.filter ?? FILTER) filter[f as keyof typeof filter]();

  for (const r of opt.reihenfolge?.folge ?? FOLGE) { const e = regelZug(r); if (e) return e; }
  // Zuletzt „Zur Mitte“; Stufe 1 ohne „Zur Mitte“: irgendein Zug
  return wahl(sicher, an('mitteTie') ? 'mitte' : 'zufall', 1);

  /** Zug nach einer einzelnen Regel aus FOLGE, null = sie gilt auf diesem Level nicht oder gibt nichts vor */
  function regelZug(r: string): Entscheidung | null {
    if ((EROEFFNUNG as readonly string[]).includes(r)) {
      const e = level >= 3 ? eroeffnungsZug(pos, sicher, r as (typeof EROEFFNUNG)[number]) : null;
      return e && wahl(e.l, e.regel, 3);
    }
    if ((PLAENE as readonly string[]).includes(r)) {
      if (level < (r === 'zweiSchwaechen' ? 9 : 7) || !an('plaene')) return null;
      const pz = plan(pos, sicher, r as PlanId);
      return pz && wahl(pz.l, 'plan', r === 'zweiSchwaechen' ? 9 : 7, { plan: pz.plan, ...pz.p });
    }
    switch (r) {
      case 'tuerme': {
        const tuerme = [...pos.board.pieces(ich, 'rook')];
        if (level < 3 || tuerme.length !== 2 || damenWeg(pos) || !hatRochiert(pos, ich)) return null;
        const f = freiesteMittellinie(pos);
        if (tuerme.filter((s) => squareFile(s) === f).length === 2) return null;
        const tz = sicher.filter((m) => pos.board.rook.has(m.from) && squareFile(m.from) !== f && squareFile(m.to) === f && reihe(m.to, ich) <= 1);
        return tz.length ? wahl(tz, 'tuermeDoppeln', 3, { linie: 'abcdefgh'[f] }) : null;
      }
      case 'koenigMitte': {
        // König zur Mitte, wenn die Damen weg sind
        if (level < 3 || !damenWeg(pos)) return null;
        const k = pos.board.kingOf(ich)!;
        const km = sicher.filter((m) => m.from === k && !istRochade(pos, m) && randAbstand(m.to) > randAbstand(k));
        return km.length ? wahl(km, 'koenigMitte', 3) : null;
      }
      case 'freiVor': {
        if (!an('freibauer')) return null;
        const vor = sicher.filter((m) => squareFile(m.from) === squareFile(m.to) && istFreibauer(pos, m.from));
        return vor.length ? wahl(besteNach(vor, (m) => reihe(m.to, ich)), 'freibauerVor', 1) : null;
      }
      case 'freiSchutz': {
        if (level < 4 || !an('freibauer4')) return null;
        for (const fb of [...pos.board.pieces(ich, 'pawn')].filter((s) => istFreibauer(pos, s))) {
          const hinter = (s: Square) => squareFile(s) === squareFile(fb) && reihe(s, ich) < reihe(fb, ich);
          const k = pos.board.kingOf(ich)!;
          if ([...pos.board.pieces(ich, 'rook')].some(hinter) || abstand(k, fb) <= 1) continue;
          const tz = sicher.filter((m) => pos.board.rook.has(m.from) && hinter(m.to) && !hinter(m.from));
          if (tz.length) return wahl(tz, 'freibauerTurm', 4, { bauer: feld(fb) });
          const kz = sicher.filter((m) => m.from === k && !istRochade(pos, m) && abstand(m.to, fb) < abstand(k, fb));
          if (kz.length && damenWeg(pos)) return wahl(besteNach(kz, (m) => -abstand(m.to, fb)), 'freibauerKoenig', 4, { bauer: feld(fb) });
        }
        return null;
      }
      case 'freiAbwehr': {
        if (level < 4 || !an('freibauer4')) return null;
        for (const fb of [...pos.board.pieces(du, 'pawn')].filter((s) => istFreibauer(pos, s))) {
          const vorn = du === 'white' ? fb + 8 : fb - 8;
          if (vorn < 0 || vorn > 63 || pos.board[ich].has(vorn)) continue;
          const davor = (s: Square) => squareFile(s) === squareFile(fb) && reihe(s, du) > reihe(fb, du);
          if (an('blockade') && level >= 5) {
            const sz = sicher.filter((m) => pos.board.knight.has(m.from) && m.to === vorn);
            if (sz.length) return wahl(sz, 'freibauerBlockade', 5, { bauer: feld(fb) });
          }
          if ([...pos.board.pieces(ich, 'rook')].some(davor)) continue;
          const tz = sicher.filter((m) => pos.board.rook.has(m.from) && davor(m.to));
          if (tz.length) return wahl(tz, 'freibauerAbwehrTurm', 4, { bauer: feld(fb) });
        }
        return null;
      }
      case 'tauschAnbieten': {
        // deutlich vorn → eine Figur einer gleichwertigen gegnerischen gegenüberstellen, die wertvollste zuerst
        if (level < 5 || !an('tauschAnbieten') || bilanz(pos, ich) < 2) return null;
        const l = tauschAngebote(pos, sicher);
        return l.length ? wahl(besteNach(l, (m) => WERT[pos.board.getRole(m.from)!]), 'tauschAnbieten', 5) : null;
      }
      case 'bauernAngreifen': {
        if (level < 4 || !an('bauernAngreifen') || !endspiel(pos)) return null;
        // Ein Angriff lohnt nur, wenn der Bauer danach öfter angegriffen als gedeckt ist
        const angegriffen = (p: Chess) => new Set([...p.board.pieces(du, 'pawn')].filter((b) => p.kingAttackers(b, ich, p.board.occupied).size() > (an('lohnend') ? p.kingAttackers(b, du, p.board.occupied).size() : 0)));
        const jetzt = angegriffen(pos);
        const az = sicher.filter((m) => !pos.board.pawn.has(m.from) && [...angegriffen(nach(pos, m))].some((b) => !jetzt.has(b)));
        return az.length ? wahl(az, 'bauernAngreifen', 4) : null;
      }
      case 'bauerSchlagen': {
        // erst entwickeln, dann Bauern holen
        if (level < 4 || !an('bauerSchlagen') || unentwickelt(pos, ich).length) return null;
        const bs = sicher.filter((m) => opfer(pos, m) === 'pawn');
        return bs.length ? wahl(bs, 'bauerSchlagen', 4) : null;
      }
      case 'prophylaxe': {
        // Welchen Plan hätte der Gegner? Einen Zug suchen, der ihn verhindert
        const pr = level >= 9 && an('prophylaxe') ? prophylaxe(pos, sicher) : null;
        return pr && wahl(pr.l, 'prophylaxe', 9, pr.p);
      }
      case 'figur': {
        // die Figur mit den wenigsten Feldern bekommt mehr Felder
        if (level < 3) return null;
        let schlechteste: Square | undefined;
        let wenig = Infinity;
        for (const s of pos.board[ich]) {
          if (pos.board.pawn.has(s) || pos.board.king.has(s)) continue;
          // Türme auf den Mittellinien stehen schon gut
          if (pos.board.rook.has(s) && zentrum(s)) continue;
          if (!sicher.some((m) => m.from === s)) continue;
          const n = felderVon(pos, s);
          if (n < wenig) { wenig = n; schlechteste = s; }
        }
        if (schlechteste === undefined) return null;
        const mehr = (m: NormalMove) => felderVon(nach(pos, m), m.to);
        const b = besteNach(sicher.filter((m) => m.from === schlechteste && !istRochade(pos, m)), mehr);
        return b.length && mehr(b[0]) >= wenig + 3 ? wahl(b, 'figurVerbessern', 3, { vorher: wenig, nachher: mehr(b[0]) }) : null;
      }
      case 'bauerMitte': case 'bauer': {
        // Bauernzüge, wenn sonst nichts zu tun ist; solange Damen da sind, nicht vor dem eigenen König
        const k = pos.board.kingOf(ich)!;
        const bz = sicher.filter((m) => pos.board.pawn.has(m.from) && (level < 3 || damenWeg(pos) || Math.abs(squareFile(m.from) - squareFile(k)) > 1));
        if (r === 'bauer') return bz.length && an('bauerRegel') ? wahl(bz, 'bauer', 1) : null;
        const mz = level >= 4 && an('bauerMitte') ? bz.filter((m) => squareFile(m.from) >= 2 && squareFile(m.from) <= 5) : [];
        return mz.length ? wahl(mz, 'bauerMitte', 4) : null;
      }
      default: {
        // Endspielwissen
        const e = level >= 8 ? endspielZug(pos, sicher, r) : null;
        return e && wahl(e.l, e.regel, 8, e.p);
      }
    }
  }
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

// ---------- Level 7: Pläne nach Silmans Ungleichgewichten ----------
// Ein Plan wird jeden Zug neu aus der Stellung abgeleitet. Solange das Ungleichgewicht besteht, verfolgt der Bot
// denselben Plan über mehrere Züge (z. B. Springer in zwei Zügen auf den Vorposten) – ohne Gedächtnis, also auch per UCI.

export type PlanId = 'vorposten' | 'offeneLinie' | 'siebteReihe' | 'schwacherBauer' | 'mehrheit' | 'laeuferpaar'
  | 'koenigsangriff' | 'rueckstaendig' | 'zweiSchwaechen' | 'laeuferTausch' | 'laeuferSpringer';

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

/** Züge für einen Plan nach Silmans Ungleichgewichten, null = der Plan passt nicht (Vorrang der Pläne: FOLGE) */
function plan(pos: Chess, sicher: NormalMove[], was: PlanId): PlanZug | null {
  const ich = pos.turn;
  const du = opposite(ich);
  const b = pos.board;
  const ohneSchlag = sicher.filter((m) => !opfer(pos, m) && !istRochade(pos, m));

  // 0. Königsangriff: fehlt dem gegnerischen König der Bauernschutz und ist die eigene Dame da → Figuren zu ihm bringen
  if (was === 'koenigsangriff' && an('koenigsangriff') && b.pieces(ich, 'queen').nonEmpty() && offeneKoenigslinien(pos, du) >= 2) {
    const druck = koenigsDruck(pos, ich);
    const l = besteNach(ohneSchlag.filter((m) => !b.pawn.has(m.from) && !b.king.has(m.from)), (m) => koenigsDruck(nach(pos, m), ich));
    if (l.length && koenigsDruck(nach(pos, l[0]), ich) >= druck + 2) return { plan: 'koenigsangriff', l, p: { koenig: feld(b.kingOf(du)!) } };
  }

  // 1. Springer auf einen Vorposten
  const vp = was === 'vorposten' ? vorposten(pos, ich) : [];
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
  if (was === 'offeneLinie' && offen.length && !tuerme.some((t) => offen.includes(squareFile(t)))) {
    const l = ohneSchlag.filter((m) => b.rook.has(m.from) && offen.includes(squareFile(m.to)));
    if (l.length) return { plan: 'offeneLinie', l, p: { linie: 'abcdefgh'[squareFile(l[0].to)] } };
  }
  if (was === 'siebteReihe') for (const t of tuerme) {
    if (!offen.includes(squareFile(t)) || reihe(t, ich) >= 6) continue;
    const ziel = [...b.pieces(du, 'pawn')].some((p) => reihe(p, ich) === 6) || reihe(b.kingOf(du)!, ich) === 7;
    if (!ziel) continue;
    const l = ohneSchlag.filter((m) => m.from === t && reihe(m.to, ich) === 6);
    if (l.length) return { plan: 'siebteReihe', l, p: {} };
  }

  // 3. Schwachen Bauern angreifen: isoliert (oder rückständig) und nicht von einem Bauern gedeckt
  const isoliert = [...b.pieces(du, 'pawn')].filter((s) => istIsoliert(pos, s));
  const rueck = an('rueckstaendig') ? [...b.pieces(du, 'pawn')].filter((s) => istRueckstaendig(pos, s)) : [];
  const schwach = [...isoliert, ...rueck];
  // Zwei Schwächen (L9): ist die erste Schwäche ausreichend gedeckt, auf dem anderen Flügel eine zweite angreifen
  if (was === 'zweiSchwaechen' && an('zweiSchwaechen')) {
    const zahl = (s: Square, c: Color) => pos.kingAttackers(s, c, b.occupied).size();
    const erste = schwach.find((s) => zahl(s, ich) >= 1 && zahl(s, du) >= zahl(s, ich));
    if (erste !== undefined) {
      for (const t of schwach) {
        if (Math.abs(squareFile(t) - squareFile(erste)) < 3) continue;
        const l = ohneSchlag.filter((m) => { const n = nach(pos, m); return !b.pawn.has(m.from) && !b.king.has(m.from) && n.kingAttackers(t, ich, n.board.occupied).size() > zahl(t, ich) && n.kingAttackers(erste, ich, n.board.occupied).nonEmpty(); });
        if (l.length) return { plan: 'zweiSchwaechen', l, p: { bauer: feld(erste), zwei: feld(t) } };
      }
    }
  }
  if (was === 'schwacherBauer' || was === 'rueckstaendig') for (const s of was === 'schwacherBauer' ? isoliert : rueck) {
    const angr = pos.kingAttackers(s, ich, b.occupied).size();
    const l = ohneSchlag.filter((m) => !b.pawn.has(m.from) && !b.king.has(m.from) && !pos.kingAttackers(s, ich, b.occupied).has(m.from)
      && nach(pos, m).kingAttackers(s, ich, nach(pos, m).board.occupied).size() > angr);
    if (l.length) return { plan: was, l, p: { bauer: feld(s) } };
  }

  // 4. Bauernmehrheit (ohne Damen): auf dem Flügel mit mehr eigenen Bauern den Kandidaten vorziehen
  if (was === 'mehrheit' && damenWeg(pos)) {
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
  if (was === 'laeuferpaar' && b.pieces(ich, 'bishop').size() === 2 && b.pieces(du, 'bishop').size() < 2) {
    const l = ohneSchlag.filter((m) => b.pawn.has(m.from) && attacks({ role: 'pawn', color: ich }, m.to, b.occupied).intersects(b.pieces(du, 'pawn')));
    if (l.length) return { plan: 'laeuferpaar', l, p: {} };
  }
  // 6. Schlechter Läufer: stehen die meisten eigenen Bauern auf seiner Farbe, ihn zum Tausch anbieten
  const lf = [...b.pieces(ich, 'bishop')];
  if (was === 'laeuferTausch' && an('schlechterLaeufer') && lf.length === 1) {
    const meine = [...b.pieces(ich, 'pawn')];
    const aufFarbe = meine.filter((p) => feldHell(p) === feldHell(lf[0])).length;
    if (aufFarbe >= 3 && aufFarbe * 3 >= meine.length * 2) {
      const l = tauschAngebote(pos, ohneSchlag).filter((m) => m.from === lf[0]);
      if (l.length) return { plan: 'laeuferTausch', l, p: {} };
    }
  }

  // 7. Läufer gegen Springer mit Bauern auf beiden Flügeln: die Stellung öffnen
  if (was === 'laeuferSpringer' && an('laeuferSpringer') && leichtfiguren(pos, ich) === 'bishop' && leichtfiguren(pos, du) === 'knight') {
    const linien = [...b.pawn].map(squareFile);
    const l = ohneSchlag.filter((m) => istHebel(pos, m));
    if (l.length && linien.some((f) => f <= 2) && linien.some((f) => f >= 5)) return { plan: 'laeuferSpringer', l, p: {} };
  }
  return null;
}

/** Rückständiger Bauer: kein eigener Bauer daneben oder dahinter kann ihn decken, und das Feld vor ihm beherrscht ein gegnerischer Bauer */
function istRueckstaendig(pos: Chess, s: Square): boolean {
  const c = pos.board.getColor(s)!;
  const f = squareFile(s);
  if (istIsoliert(pos, s) || istFreibauer(pos, s)) return false;
  if ([...pos.board.pieces(c, 'pawn')].some((p) => Math.abs(squareFile(p) - f) === 1 && reihe(p, c) <= reihe(s, c))) return false;
  const vor = c === 'white' ? s + 8 : s - 8;
  return attacks({ role: 'pawn', color: c }, vor, pos.board.occupied).intersects(pos.board.pieces(opposite(c), 'pawn'));
}

const feldHell = (s: Square) => (squareFile(s) + squareRank(s)) % 2 === 1;
const zentrum = (s: Square) => squareFile(s) === 3 || squareFile(s) === 4;

/** Doppelbauern und isolierte Bauern einer Farbe */
function bauernSchwaechen(pos: Chess, c: Color): number {
  const linien = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of pos.board.pieces(c, 'pawn')) linien[squareFile(p)]++;
  let n = 0;
  for (let f = 0; f < 8; f++) {
    if (linien[f] > 1) n += linien[f] - 1;
    if (linien[f] && !linien[f - 1] && !linien[f + 1]) n++;
  }
  return n;
}

/** Bauernhebel: ein Bauernzug, der einen gegnerischen Bauern angreift und so Linien öffnen kann */
const istHebel = (pos: Chess, m: NormalMove) =>
  pos.board.pawn.has(m.from) && !opfer(pos, m) && attacks({ role: 'pawn', color: pos.turn }, m.to, pos.board.occupied).intersects(pos.board.pieces(opposite(pos.turn), 'pawn'));

/** Hat die Farbe nur Läufer oder nur Springer als Leichtfiguren? */
function leichtfiguren(pos: Chess, c: Color): 'bishop' | 'knight' | null {
  const l = pos.board.pieces(c, 'bishop').size();
  const s = pos.board.pieces(c, 'knight').size();
  return l && !s ? 'bishop' : s && !l ? 'knight' : null;
}

/** Ruhige Züge, nach denen die gezogene Figur einer gleichwertigen gegnerischen neu gegenübersteht (Tauschangebot) */
function tauschAngebote(pos: Chess, l: NormalMove[]): NormalMove[] {
  const du = opposite(pos.turn);
  return l.filter((m) => {
    const p = pos.board.get(m.from)!;
    if (p.role === 'pawn' || p.role === 'king' || opfer(pos, m)) return false;
    const gleich = [...pos.board[du]].filter((s) => !pos.board.pawn.has(s) && !pos.board.king.has(s) && WERT[pos.board.getRole(s)!] === WERT[p.role]);
    const vorher = attacks(p, m.from, pos.board.occupied);
    const jetzt = attacks(p, m.to, pos.board.occupied.without(m.from));
    return gleich.some((s) => jetzt.has(s) && !vorher.has(s));
  });
}

/** Linien am König (eigene und Nachbarlinien) ohne eigenen Bauern davor */
function offeneKoenigslinien(pos: Chess, c: Color): number {
  const k = pos.board.kingOf(c)!;
  let n = 0;
  for (const df of [-1, 0, 1]) {
    const f = squareFile(k) + df;
    if (f < 0 || f > 7) continue;
    if (![...pos.board.pieces(c, 'pawn')].some((p) => squareFile(p) === f && reihe(p, c) > reihe(k, c) && reihe(p, c) <= reihe(k, c) + 2)) n++;
  }
  return n;
}

/** Wie oft greifen Figuren der Farbe c die Felder um den gegnerischen König an? */
function koenigsDruck(pos: Chess, c: Color): number {
  const k = pos.board.kingOf(opposite(c))!;
  const zone = attacks({ role: 'king', color: c }, k, SquareSet.empty()).with(k);
  let n = 0;
  for (const s of pos.board[c].diff(pos.board.pawn).diff(pos.board.king)) n += attacks(pos.board.get(s)!, s, pos.board.occupied).intersect(zone).size();
  return n;
}

/** Prophylaxe: den nächsten Plan des Gegners (Vorposten, offene Linie, 7. Reihe) bestimmen und Züge suchen, nach denen er nicht mehr geht */
function prophylaxe(pos: Chess, sicher: NormalMove[]): { l: NormalMove[]; p: Record<string, string | number> } | null {
  const g = gegnerAmZug(pos);
  if (!g) return null;
  const ruhig = zuege(g).filter((m) => !opfer(g, m) && !g.board.pawn.has(m.from) && !g.board.king.has(m.from));
  const gut = ruhig.filter((m) => besterSchlagAuf(nach(g, m), m.to) <= 0);
  const pz = plan(g, gut, 'vorposten') ?? plan(g, gut, 'offeneLinie') ?? plan(g, gut, 'siebteReihe');
  if (!pz) return null;
  const l = sicher.filter((m) => {
    if (opfer(pos, m)) return false;
    const a = nach(pos, m);
    return pz.l.every((q) => !a.isLegal(q) || besterSchlagAuf(nach(a, q), q.to) > 0);
  });
  return l.length && l.length < sicher.length ? { l, p: { gplan: pz.plan, gfigur: g.board.getRole(pz.l[0].from)!, gfeld: feld(pz.l[0].to) } } : null;
}
/** Höchster Gewinn durch Schlagen auf einem Feld */
function besterSchlagAuf(pos: Chess, ziel: Square): number {
  let best = 0;
  for (const s of pos.kingAttackers(ziel, pos.turn, pos.board.occupied)) if (pos.isLegal({ from: s, to: ziel })) best = Math.max(best, see(pos, s, ziel));
  return best;
}

// ---------- Level 8: Endspielwissen ----------

const umwandlung = (s: Square, c: Color): Square => (c === 'white' ? 56 + squareFile(s) : squareFile(s));

/** Läufer und nur Randbauern einer Linie, und der Läufer beherrscht das Umwandlungsfeld nicht → remis, wenn der König die Ecke erreicht */
function falscherLaeufer(pos: Chess, c: Color): boolean {
  const b = pos.board;
  if (b[c].diff(b.pawn).diff(b.king).size() !== 1 || b.pieces(c, 'bishop').size() !== 1) return false;
  if (b[opposite(c)].diff(b.king).diff(b.pawn).nonEmpty()) return false;
  const l = [...new Set([...b.pieces(c, 'pawn')].map(squareFile))];
  if (l.length !== 1 || (l[0] !== 0 && l[0] !== 7)) return false;
  return feldHell(b.pieces(c, 'bishop').first()!) !== feldHell(umwandlung(l[0], c));
}

/** Quadratregel: Läuft der Freibauer (Farbe c) durch, ohne dass der gegnerische König ihn einholt? */
function laeuftDurch(pos: Chess, s: Square, c: Color): boolean {
  const u = umwandlung(s, c);
  const schritt = c === 'white' ? 8 : -8;
  for (let t = s + schritt; t >= 0 && t < 64; t += schritt) if (pos.board.occupied.has(t)) return false;
  const n = 7 - reihe(s, c) - (reihe(s, c) === 1 ? 1 : 0);
  return abstand(pos.board.kingOf(opposite(c))!, u) - (pos.turn === c ? 0 : 1) > n;
}
const laeufer = (pos: Chess, c: Color) => [...pos.board.pieces(c, 'pawn')].filter((s) => istFreibauer(pos, s) && laeuftDurch(pos, s, c));

interface EndspielZug { l: NormalMove[]; regel: RegelId; p: Record<string, string | number> }

function endspielZug(pos: Chess, sicher: NormalMove[], was: string): EndspielZug | null {
  const ich = pos.turn;
  const du = opposite(ich);
  const b = pos.board;
  const figuren = b.occupied.diff(b.pawn).diff(b.king);
  const k = b.kingOf(ich)!;
  const gk = b.kingOf(du)!;

  // Falscher Läufer des Gegners: mit dem König in die Ecke
  if (was === 'ecke' && an('falscherLaeufer') && falscherLaeufer(pos, du)) {
    const ecke = umwandlung(b.pieces(du, 'pawn').first()!, du);
    const l = sicher.filter((m) => m.from === k && abstand(m.to, ecke) < abstand(k, ecke));
    if (l.length) return { l, regel: 'ecke', p: { ecke: feld(ecke) } };
  }

  // Bauernendspiel
  if (an('bauernEndspiel') && figuren.isEmpty() && b.pawn.nonEmpty()) {
    const frei = was === 'quadratVor' ? laeufer(pos, ich) : [];
    if (frei.length) {
      const f = besteNach(frei, (s) => reihe(s, ich))[0];
      const l = sicher.filter((m) => m.from === f);
      if (l.length) return { l: besteNach(l, (m) => reihe(m.to, ich)), regel: 'quadratVor', p: { bauer: feld(f) } };
    }
    // Quadratregel in der Abwehr: Liefe ein gegnerischer Freibauer sonst durch, muss der König ins Quadrat
    if (was === 'quadratAbwehr') {
      const warten = gegnerAmZug(pos);
      const l = warten && laeufer(warten, du).length ? sicher.filter((m) => m.from === k && !laeufer(nach(pos, m), du).length) : [];
      if (l.length) return { l, regel: 'quadratAbwehr', p: {} };
    }
    // Direkte Opposition: Könige auf einer Linie oder Reihe, ein Feld dazwischen, der Gegner muss weichen
    const opp = was !== 'opposition' ? [] : sicher.filter((m) => m.from === k && reihe(m.to, ich) >= reihe(k, ich)
      && ((squareFile(m.to) === squareFile(gk) && Math.abs(squareRank(m.to) - squareRank(gk)) === 2)
        || (squareRank(m.to) === squareRank(gk) && Math.abs(squareFile(m.to) - squareFile(gk)) === 2)));
    if (opp.length) return { l: opp, regel: 'opposition', p: {} };
  }

  // Turmendspiel: je ein Turm, sonst nur Bauern
  if (an('turmEndspiel') && figuren.size() === 2 && b.pieces(ich, 'rook').size() === 1 && b.pieces(du, 'rook').size() === 1) {
    const t = b.pieces(ich, 'rook').first()!;
    const tz = sicher.filter((m) => m.from === t && !opfer(pos, m));
    const meine = [...b.pieces(ich, 'pawn')].filter((s) => istFreibauer(pos, s));
    const deine = [...b.pieces(du, 'pawn')].filter((s) => istFreibauer(pos, s));
    // Lucena: Bauer auf der 7. Reihe, eigener König davor → Turm auf die 4. Reihe (Brücke), dann König heraus
    if (was === 'lucena') for (const p of meine) {
      if (reihe(p, ich) !== 6 || squareFile(p) === 0 || squareFile(p) === 7 || k !== umwandlung(p, ich)) continue;
      if (reihe(t, ich) !== 3) {
        const l = tz.filter((m) => reihe(m.to, ich) === 3);
        if (l.length) return { l, regel: 'lucena', p: { bauer: feld(p) } };
      } else {
        const l = sicher.filter((m) => m.from === k && Math.abs(squareFile(m.to) - squareFile(gk)) >= Math.abs(squareFile(k) - squareFile(gk)));
        if (l.length) return { l, regel: 'lucena', p: { bauer: feld(p) } };
      }
    }
    // Philidor: König steht vor dem Freibauern → Turm auf der 3. Reihe halten; rückt der Bauer dorthin vor, Schachs von hinten
    if (was === 'philidor' && deine.length && !meine.length) {
      const p = besteNach(deine, (s) => reihe(s, du))[0];
      const davor = Math.abs(squareFile(k) - squareFile(p)) <= 1 && reihe(k, ich) <= 1;
      if (davor && reihe(p, du) <= 4) {
        const l = tz.filter((m) => reihe(m.to, ich) === 2);
        if (l.length) return { l, regel: 'philidor', p: { bauer: feld(p) } };
      } else if (davor && reihe(p, du) === 5 && reihe(t, ich) < 6) {
        const l = tz.filter((m) => reihe(m.to, ich) === 7);
        if (l.length) return { l, regel: 'philidor', p: { bauer: feld(p) } };
      }
    }
    // König abschneiden: Turm auf eine Linie zwischen gegnerischem König und eigenem Freibauern
    if (was === 'abschneiden' && meine.length) {
      const p = besteNach(meine, (s) => reihe(s, ich))[0];
      const zwischen = (f: number) => (squareFile(gk) - f) * (f - squareFile(p)) > 0;
      if (reihe(gk, ich) > reihe(p, ich) && !zwischen(squareFile(t))) {
        const l = tz.filter((m) => zwischen(squareFile(m.to)));
        if (l.length) return { l: besteNach(l, (m) => -Math.abs(squareFile(m.to) - squareFile(gk))), regel: 'abschneiden', p: { bauer: feld(p) } };
      }
    }
  }
  return null;
}

/** Endspiel grob bewerten (in Bauern, ohne Material): Freibauern, König in der Mitte, schwache Bauern, schlechter/falscher Läufer */
function endspielWert(pos: Chess, c: Color): number {
  const b = pos.board;
  const seite = (x: Color) => {
    let w = randAbstand(b.kingOf(x)!) * 0.3 - bauernSchwaechen(pos, x) * 0.3;
    for (const s of b.pieces(x, 'pawn')) if (istFreibauer(pos, s)) w += 0.3 + reihe(s, x) * 0.2;
    const l = [...b.pieces(x, 'bishop')];
    if (l.length === 1) {
      const auf = [...b.pieces(x, 'pawn')].filter((p) => feldHell(p) === feldHell(l[0])).length;
      if (auf * 3 >= b.pieces(x, 'pawn').size() * 2) w -= 0.4;
    }
    if (falscherLaeufer(pos, x)) w -= 3;
    if (b.occupied.diff(b.pawn).diff(b.king).isEmpty() && laeufer(pos, x).length) w += 5;
    return w;
  };
  return seite(c) - seite(opposite(c));
}

/** Führt der gleiche Tausch m (mit dem Wiederschlagen des Gegners) in ein deutlich schlechteres Endspiel? */
function schlechterNachTausch(pos: Chess, m: NormalMove): boolean {
  const ich = pos.turn;
  const a = nach(pos, m);
  const wieder = zuege(a).filter((q) => q.to === m.to);
  if (!wieder.length) return false;
  const enden = wieder.map((q) => nach(a, q)).filter(endspiel);
  if (!enden.length) return false;
  return Math.min(...enden.map((e) => endspielWert(e, ich))) < endspielWert(pos, ich) - 1;
}

// ---------- Was hat sich durch deinen Zug geändert? (nach Art des Automated Chess Tutor) ----------

export type AenderungId = 'ungedeckt' | 'koenigOffen' | 'rochiert' | 'entwickelt' | 'vorposten' | 'offeneLinie'
  | 'doppelbauer' | 'isolani' | 'mitteMehr' | 'mitteWeniger' | 'aktiver' | 'passiver' | 'dameFrueh' | 'droht' | 'laeuferpaarWeg';
export interface Aenderung { id: AenderungId; gut: boolean; p: Record<string, string | number> }

/** Bauernzug, der in der Eröffnung normal ist, auch wenn der König dadurch Bauernschutz verliert (Leon 25.12.):
 *  d- oder e-Bauer vor dem unrochierten König, solange Figuren unentwickelt sind, oder ein Zug aus einer benannten Eröffnung */
function eroeffnungsBauer(pos: Chess, m: NormalMove): boolean {
  if (!pos.board.pawn.has(m.from)) return false;
  const c = pos.turn;
  const k = pos.board.kingOf(c);
  const f = squareFile(m.from);
  if ((f === 3 || f === 4) && k !== undefined && squareFile(k) === 4 && reihe(k, c) === 0 && unentwickelt(pos, c).length) return true;
  return !!BUCH_BAUERN[stellungsSchluessel(pos)]?.split(' ').includes(makeUci(m));
}

/** Stellung nach dem erwarteten Zurückschlagen, wenn m etwas geschlagen hat und der Gegner auf dem Feld ohne Verlust wiedernehmen kann */
function nachZurueckschlagen(pos: Chess, m: NormalMove, a: Chess): Chess | null {
  if (!opfer(pos, m)) return null;
  let best: NormalMove | undefined;
  let bw = 0;
  for (const x of zuege(a)) {
    if (x.to !== m.to || !opfer(a, x)) continue;
    const w = see(a, x.from, x.to);
    if (w > bw || (w === bw && !best)) { bw = w; best = x; }
  }
  return best ? nach(a, best) : null;
}

/** Gewicht der Stellungsmerkmale in Hundertstel Bauern, damit das Wichtigste oben steht (Leon 25.12.). Läuferpaar, offene Linie,
 *  Bauernstruktur, Bauernschutz und Beweglichkeit sind an Stockfish-Bewertungen angepasst, die übrigen geschätzt. */
const MERKMAL = {
  laeuferpaarWeg: 45, rochiert: 40, offeneLinie: 32, /** je fehlendem Bauern */ koenigOffen: 26, ungedeckt: 25, dameFrueh: 25, entwickelt: 20,
  doppelbauer: 12, isolani: 11, vorposten: 10, /** je Punkt Kontrolle */ mitte: 5,
} as const;
const JE_FELD: Partial<Record<Role, number>> = { knight: 6, bishop: 4, rook: 4.5, queen: 2.5 };

/** Bis zu 3 Änderungen durch den Zug m für die ziehende Seite, die wichtigste zuerst: Material, dann Stellungsmerkmale nach MERKMAL */
export function aenderungen(pos: Chess, m: NormalMove): Aenderung[] {
  const ich = pos.turn;
  const du = opposite(ich);
  const a = nach(pos, m);
  const out: (Aenderung & { gewicht: number })[] = [];
  const figur = pos.board.getRole(m.from)!;
  const ziel = zielFeld(pos, m);
  const ungedeckt = (p: Chess) => new Set([...p.board[ich].diff(p.board.pawn).diff(p.board.king)].filter((q) => p.kingAttackers(q, ich, p.board.occupied.without(q)).isEmpty()));
  const u0 = ungedeckt(pos);
  // Mitten im Abtausch zählt nur, was nach dem erwarteten Zurückschlagen noch da ist; die schlagende Figur ist dann weg
  const zurueck = nachZurueckschlagen(pos, m, a);
  const s = zurueck ?? a;
  for (const q of ungedeckt(s)) if (!u0.has(q)) out.push({ gewicht: MERKMAL.ungedeckt, id: 'ungedeckt', gut: false, p: { figur: s.board.getRole(q)!, feld: feld(q) } });
  const v = prinzipien(pos, ich);
  const n = prinzipien(s, ich);
  if (istRochade(pos, m)) out.push({ gewicht: MERKMAL.rochiert, id: 'rochiert', gut: true, p: {} });
  else if (n.koenig < v.koenig && !eroeffnungsBauer(pos, m)) out.push({ gewicht: MERKMAL.koenigOffen * (v.koenig - n.koenig), id: 'koenigOffen', gut: false, p: {} });
  if (figur === 'queen' && unentwickelt(pos, ich).length >= 2) out.push({ gewicht: MERKMAL.dameFrueh, id: 'dameFrueh', gut: false, p: {} });
  else if ((figur === 'knight' || figur === 'bishop') && reihe(m.from, ich) === 0) out.push({ gewicht: MERKMAL.entwickelt, id: 'entwickelt', gut: true, p: { figur, feld: feld(ziel) } });
  if (figur === 'knight' && vorposten(s, ich).includes(ziel)) out.push({ gewicht: MERKMAL.vorposten, id: 'vorposten', gut: true, p: { feld: feld(ziel) } });
  if (figur === 'rook' && !zurueck && squareFile(m.from) !== squareFile(ziel) && !linienBauern(a, squareFile(ziel)).length) out.push({ gewicht: MERKMAL.offeneLinie, id: 'offeneLinie', gut: true, p: { linie: 'abcdefgh'[squareFile(ziel)] } });
  // Bauernstruktur
  const linien = (p: Chess) => { const l = [0, 0, 0, 0, 0, 0, 0, 0]; for (const q of p.board.pieces(ich, 'pawn')) l[squareFile(q)]++; return l; };
  const l0 = linien(pos);
  const l1 = linien(s);
  for (let f = 0; f < 8; f++) if (l1[f] > 1 && l1[f] > l0[f]) out.push({ gewicht: MERKMAL.doppelbauer, id: 'doppelbauer', gut: false, p: { linie: 'abcdefgh'[f] } });
  for (const q of s.board.pieces(ich, 'pawn')) {
    if (istIsoliert(s, q) && pos.board.pieces(ich, 'pawn').has(q) && !istIsoliert(pos, q)) { out.push({ gewicht: MERKMAL.isolani, id: 'isolani', gut: false, p: { feld: feld(q) } }); break; }
  }
  if (pos.board.pieces(ich, 'bishop').size() === 2 && s.board.pieces(ich, 'bishop').size() < 2 && pos.board.pieces(du, 'bishop').size() < 2) out.push({ gewicht: MERKMAL.laeuferpaarWeg, id: 'laeuferpaarWeg', gut: false, p: {} });
  // Drohung: gezogene Figur greift jetzt etwas an, das sich lohnt
  const g = zurueck ? null : gegnerAmZug(a);
  if (g) {
    const w = gegnerGewinn(g, 2, false);
    if (w.wert >= 2 && w.feld !== undefined) out.push({ gewicht: 100 * w.wert, id: 'droht', gut: true, p: { opfer: a.board.getRole(w.feld)!, feld: feld(w.feld) } });
  }
  if (n.mitte - v.mitte >= 2) out.push({ gewicht: MERKMAL.mitte * (n.mitte - v.mitte), id: 'mitteMehr', gut: true, p: {} });
  else if (v.mitte - n.mitte >= 2) out.push({ gewicht: MERKMAL.mitte * (v.mitte - n.mitte), id: 'mitteWeniger', gut: false, p: {} });
  if (!zurueck && figur !== 'pawn' && figur !== 'king') {
    const f0 = felderVon(pos, m.from);
    const f1 = felderVon(a, ziel);
    if (f1 - f0 >= 4) out.push({ gewicht: (JE_FELD[figur] ?? 0) * (f1 - f0), id: 'aktiver', gut: true, p: { figur, vorher: f0, nachher: f1 } });
    else if (f0 - f1 >= 4) out.push({ gewicht: (JE_FELD[figur] ?? 0) * (f0 - f1), id: 'passiver', gut: false, p: { figur, vorher: f0, nachher: f1 } });
  }
  // Bei gleichem Gewicht das Schlechte zuerst (das will man wissen)
  return out.sort((x, y) => y.gewicht - x.gewicht || Number(x.gut) - Number(y.gut)).slice(0, 3).map(({ gewicht: _, ...x }) => x);
}

export type BlattTeil = 'zuerst' | 'aussortieren' | 'ruhig' | 'gleichstand' | 'pruefung';
export interface BlattZeile { id: string; level: Level; teil: BlattTeil; /** letztes Level, auf dem die Zeile gilt (danach ersetzt eine genauere sie) */ bis?: Level }
/** Das Regelblatt in der Reihenfolge, in der der Bot die Regeln wirklich durchgeht (waehleKern, FILTER, FOLGE);
 *  tests/regelblatt.test.ts prüft das. */
export const BLATT: BlattZeile[] = [
  { id: 'allgemein', level: 1, teil: 'zuerst' },
  { id: 'remis', level: 2, teil: 'zuerst' },
  { id: 'falscherLaeufer', level: 8, teil: 'zuerst' },
  { id: 'matt', level: 1, teil: 'zuerst' },
  { id: 'l6eroeffnung', level: 9, teil: 'zuerst' },
  { id: 'mattDame', level: 1, teil: 'zuerst' },
  { id: 'mattTurm', level: 5, teil: 'zuerst' },
  { id: 'drohtUngedeckt', level: 1, teil: 'zuerst', bis: 1 },
  { id: 'droht', level: 2, teil: 'zuerst' },
  { id: 'drohtAbzug', level: 5, teil: 'zuerst' },
  { id: 'schlagen1', level: 1, teil: 'zuerst', bis: 1 },
  { id: 'schachSchlag', level: 2, teil: 'zuerst' },
  { id: 'gabel', level: 3, teil: 'zuerst' },
  { id: 'spiessFesselungAbzug', level: 4, teil: 'zuerst' },
  { id: 'ueberlastungHinlenkung', level: 5, teil: 'zuerst' },
  { id: 'bauerKombi', level: 5, teil: 'zuerst' },
  { id: 'schlagen2', level: 2, teil: 'zuerst' },
  { id: 'schlagenBauern', level: 4, teil: 'zuerst' },
  { id: 'abtausch', level: 5, teil: 'zuerst' },
  { id: 'spannung', level: 6, teil: 'zuerst' },
  { id: 'nachTausch', level: 8, teil: 'zuerst' },
  { id: 'umwandeln', level: 2, teil: 'zuerst' },
  { id: 'sicher', level: 2, teil: 'aussortieren' },
  { id: 'gegnerKombi', level: 5, teil: 'aussortieren' },
  { id: 'ungedeckt', level: 2, teil: 'aussortieren' },
  { id: 'bauernSchonen', level: 4, teil: 'aussortieren' },
  { id: 'koenig', level: 3, teil: 'aussortieren' },
  { id: 'zentrumFrei', level: 3, teil: 'aussortieren' },
  { id: 'dame', level: 3, teil: 'aussortieren' },
  { id: 'schlechterLaeufer', level: 7, teil: 'aussortieren' },
  { id: 'geschlossen', level: 7, teil: 'aussortieren' },
  { id: 'quadrat', level: 8, teil: 'aussortieren' },
  { id: 'pendeln', level: 4, teil: 'aussortieren' },
  { id: 'ecke', level: 8, teil: 'ruhig' },
  { id: 'bauernEndspiel', level: 8, teil: 'ruhig' },
  { id: 'turmEndspiel', level: 8, teil: 'ruhig' },
  { id: 'eroeffnung', level: 3, teil: 'ruhig' },
  { id: 'freibauerVor', level: 1, teil: 'ruhig' },
  { id: 'abschneiden', level: 8, teil: 'ruhig' },
  { id: 'freibauerSchutz', level: 4, teil: 'ruhig' },
  { id: 'freibauerBlockade', level: 5, teil: 'ruhig' },
  { id: 'freibauerAbwehr', level: 4, teil: 'ruhig' },
  { id: 'tauschAnbieten', level: 5, teil: 'ruhig' },
  { id: 'bauernAngreifen', level: 4, teil: 'ruhig' },
  { id: 'bauernHolen', level: 4, teil: 'ruhig' },
  { id: 'koenigsangriff', level: 7, teil: 'ruhig' },
  { id: 'l6plaene', level: 7, teil: 'ruhig' },
  { id: 'zweiSchwaechen', level: 9, teil: 'ruhig' },
  { id: 'schwacherBauer', level: 7, teil: 'ruhig' },
  { id: 'rueckstaendig', level: 7, teil: 'ruhig' },
  { id: 'mehrheit', level: 7, teil: 'ruhig' },
  { id: 'laeuferTausch', level: 7, teil: 'ruhig' },
  { id: 'laeuferSpringer', level: 7, teil: 'ruhig' },
  { id: 'prophylaxe', level: 9, teil: 'ruhig' },
  { id: 'figurVerbessern', level: 3, teil: 'ruhig' },
  { id: 'koenigMitte', level: 3, teil: 'ruhig' },
  { id: 'bauerKoenig', level: 3, teil: 'ruhig' },
  { id: 'bauerMitte', level: 4, teil: 'ruhig' },
  { id: 'bauer', level: 1, teil: 'ruhig' },
  { id: 'mitte', level: 1, teil: 'ruhig' },
  { id: 'l6aktiv', level: 6, teil: 'gleichstand' },
  { id: 'l6mitte', level: 6, teil: 'gleichstand' },
  { id: 'l6tuerme', level: 6, teil: 'gleichstand' },
  { id: 'l6koenig', level: 6, teil: 'gleichstand' },
  { id: 'l6bauern', level: 6, teil: 'gleichstand' },
  { id: 'l6drohung', level: 6, teil: 'gleichstand' },
  { id: 'mitteTie', level: 1, teil: 'gleichstand' },
  { id: 'pruefung', level: 6, teil: 'pruefung' },
];
/** Regelblatt einer Stufe: Zeilen bis zu ihrem Level, ohne abgeschaltete, mit abweichenden Fassungen */
function blattRoh(nr: number): BlattZeile[] {
  const st = stufe(nr);
  const out: BlattZeile[] = [];
  for (const b of BLATT) {
    if (b.level > st.level || (b.bis && st.level > b.bis) || (b.teil === 'pruefung' && !st.pruefTiefe)) continue;
    const e = b.id === 'allgemein' && st.pruefTiefe ? 'allgemeinPruefung' : b.id === 'pruefung' && st.nachsicht !== undefined ? 'pruefungStellung' : st.blatt?.[b.id];
    if (e === null) continue;
    out.push(e ? { ...b, id: e } : b);
  }
  return out;
}
/** ab = erste Stufe, ab der die Zeile in dieser Fassung gilt */
export function blattFuerStufe(nr: number): (BlattZeile & { ab: number })[] {
  return blattRoh(nr).map((z) => ({ ...z, ab: STUFEN.find((s) => blattRoh(s.nr).some((y) => y.id === z.id))?.nr ?? nr }));
}

/** Welche Zeile des Regelblatts der Stufe nr hat die Entscheidung ausgelöst (zum Aufleuchten)? '' = keine, der Zug war der einzige */
export function blattZeile(e: Entscheidung, nr: number = PRUEF_STUFE.nr): string {
  const id = zeileZu(e);
  const da = blattRoh(nr);
  const fassung = [stufe(nr).blatt?.[id] ?? id, ...(id === 'droht' ? ['drohtUngedeckt'] : id === 'umwandeln' ? ['freibauerVor'] : id === 'pruefung' ? ['pruefungStellung'] : [])];
  return fassung.find((f) => da.some((z) => z.id === f)) ?? '';
}
function zeileZu(e: Entscheidung): string {
  if (e.pruefung) return 'pruefung';
  switch (e.regel) {
    case 'einziger': return '';
    case 'matt': case 'mattDame': return e.regel;
    case 'koenigHeran': return e.level === 5 ? 'mattTurm' : 'mattDame';
    case 'mattTurm': return 'mattTurm';
    case 'mattAbwehr': case 'wegziehen': case 'decken': case 'angreiferSchlagen': return 'droht';
    case 'schlagen': return e.level === 1 ? 'schlagen1' : 'schlagen2';
    case 'notfall': return 'sicher';
    case 'abtausch': return 'abtausch';
    case 'taktik': return e.p.typ === 'schachSchlag' ? 'schachSchlag' : e.p.typ === 'gabel' ? 'gabel' : (e.p.typ === 'ueberlastung' || e.p.typ === 'hinlenkung') ? 'ueberlastungHinlenkung' : 'spiessFesselungAbzug';
    case 'rochade': case 'mittelbauer': case 'springer': case 'laeufer': case 'tuermeDoppeln': return 'eroeffnung';
    case 'koenigMitte': return 'koenigMitte';
    case 'figurVerbessern': return 'figurVerbessern';
    case 'freibauerVor': return e.move.promotion ? 'umwandeln' : 'freibauerVor';
    case 'freibauerTurm': case 'freibauerKoenig': return 'freibauerSchutz';
    case 'freibauerAbwehrTurm': return 'freibauerAbwehr';
    case 'freibauerBlockade': return 'freibauerBlockade';
    case 'bauernAngreifen': return 'bauernAngreifen';
    case 'bauerSchlagen': return 'bauernHolen';
    case 'bauerMitte': return 'bauerMitte';
    case 'bauer': return 'bauer';
    case 'l6': return 'l6' + e.p.prinzip;
    case 'buch': return 'l6eroeffnung';
    case 'plan': { const pl = String(e.p.plan); return ['vorposten', 'offeneLinie', 'siebteReihe'].includes(pl) ? 'l6plaene' : pl === 'laeuferpaar' ? 'mehrheit' : pl; }
    case 'tauschAnbieten': case 'prophylaxe': return e.regel;
    case 'quadratVor': case 'quadratAbwehr': case 'opposition': return 'bauernEndspiel';
    case 'lucena': case 'philidor': return 'turmEndspiel';
    case 'abschneiden': case 'ecke': return e.regel;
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
export function pruefe(pos: Chess, uci: string, level: Level, aus?: readonly string[], suche: Pick<Optionen, 'pruefTiefe' | 'nachsicht' | 'verlauf'> = {}): Pruefung {
  const blatt = waehle(pos, level, { zufall: false, aus, ...suche });
  const m = zuege(pos).find((x) => makeUci(x) === uci);
  if (!m) return { blatt, passt: false, verlust: 0, matt: false, aenderungen: [] };
  const a = nach(pos, m);
  const v = a.isCheckmate() ? { wert: 0 } : gegnerGewinn(a, (Math.max(level, 2) as Level), true);
  const g = (opfer(pos, m) ? WERT[opfer(pos, m)!] : 0) + (m.promotion ? 8 : 0);
  const verlust = v.matt ? MATT : Math.max(0, v.wert - g);
  return { blatt, passt: !!blatt && blatt.auch.includes(uci), verlust, feld: v.feld !== undefined && verlust > 0 ? feld(v.feld) : undefined, matt: !!v.matt, aenderungen: aenderungen(pos, m) };
}
