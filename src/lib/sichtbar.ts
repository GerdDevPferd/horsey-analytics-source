// Sichtbare Bewertung fürs Analysebrett (Leons Liste Frage 29): rein regelbasiert, ohne Engine.
// - Feldkontrolle: wie viele Figuren jeder Seite ein Feld angreifen (Differenz eingefärbt)
// - Starke Felder (Vorposten): von einem eigenen Bauern gedeckt, kein gegnerischer Bauer kann sie je angreifen
// - Figurenbewertung (wie ChessBase „Visual evaluation“, Leon 13.12.): farbiger Schein hinter jeder Figur,
//   grün = gut steht (gedeckt, beweglich, Vorposten), gelb = fraglich (ungedeckt oder eingeengt), rot = hängt / schwach
import type { Position } from 'chessops/chess';
import { attacks } from 'chessops/attacks';

import { makeSquare, parseSquare, squareFile, squareRank } from 'chessops/util';
import type { Color, Piece, Role } from 'chessops/types';

export interface Sicht {
  /** Angreifer und Verteidiger der zuletzt gezogenen Figur als dünne Pfeile (Leons Liste 21) */
  angreifer?: boolean;
  kontrolle: boolean;
  vorposten: boolean;
  haengend: boolean;
}

const WERT: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };

/** Angreifer je Feld und Farbe (Werte der angreifenden Figuren) */
function angreifer(pos: Position): Record<Color, number[][]> {
  const out: Record<Color, number[][]> = { white: [], black: [] };
  for (let s = 0; s < 64; s++) out.white[s] = [], out.black[s] = [];
  const occ = pos.board.occupied;
  for (const sq of occ) {
    const p = pos.board.get(sq)!;
    for (const z of attacks(p, sq, occ)) out[p.color][z].push(WERT[p.role]);
  }
  return out;
}

export type Kontrolle = { farbe: 'w' | 'b' | 'u'; staerke: 1 | 2 | 3 };

const ZENTRUM = new Set(['d4', 'e4', 'd5', 'e5']);
const ERW_ZENTRUM = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6']);

/**
 * Feldkontrolle und starke Felder in einer Ansicht (Leon 14.12., nach ChessBase „Square control / strong squares“,
 * Regeln aus seinem Screenshot abgeleitet):
 * - Wer ein Feld nur angreift, beherrscht es.
 * - Greifen beide an, zählt zuerst die billigste Figur (ein Bauer schlägt jede Figur, Leichtfigur den Turm …):
 *   wer billiger UND mindestens gleich viele Angreifer hat, beherrscht das Feld; billiger, aber weniger → umkämpft.
 * - Gleich billig: mehr Angreifer gewinnt, sonst umkämpft.
 * - Steht eine Figur auf dem Feld und lohnt das Schlagen nicht (gedeckt, billigster Angreifer nicht billiger), gehört es ihrer Seite.
 * - Rahmenstärke 1–3: +1 bei klarem Übergewicht (zwei Angreifer mehr oder Bauer gegen Figur), +1 für wichtige Felder
 *   (Zentrum, Vorposten = starkes Feld, Feld neben dem gegnerischen König); im erweiterten Zentrum zählt das
 *   Übergewicht schon ab einem Angreifer mehr.
 * Felder, die niemand angreift, bleiben ohne Rahmen.
 */
export function feldKontrolle(pos: Position): Map<string, Kontrolle> {
  const a = angreifer(pos);
  const vp = new Map(vorposten(pos).map((v) => [v.sq, v.farbe]));
  const koenig: Record<Color, number | undefined> = { white: pos.board.kingOf('white'), black: pos.board.kingOf('black') };
  const umKoenig = (c: Color, s: number) => {
    const k = koenig[c];
    return k !== undefined && Math.abs(squareFile(k) - squareFile(s)) <= 1 && Math.abs(squareRank(k) - squareRank(s)) <= 1 && k !== s;
  };
  const out = new Map<string, Kontrolle>();
  for (let s = 0; s < 64; s++) {
    const w = a.white[s];
    const b = a.black[s];
    if (!w.length && !b.length) continue;
    const minW = w.length ? Math.min(...w) : Infinity;
    const minB = b.length ? Math.min(...b) : Infinity;
    let farbe: 'w' | 'b' | 'u';
    if (!b.length) farbe = 'w';
    else if (!w.length) farbe = 'b';
    else if (minW < minB) farbe = w.length >= b.length ? 'w' : 'u';
    else if (minB < minW) farbe = b.length >= w.length ? 'b' : 'u';
    else farbe = w.length > b.length ? 'w' : b.length > w.length ? 'b' : 'u';
    const p = pos.board.get(s);
    if (p && p.role !== 'king') {
      const eigen = p.color === 'white' ? 'w' : 'b';
      const ang = p.color === 'white' ? b : w;
      const deck = p.color === 'white' ? w : b;
      if (deck.length && Math.min(...ang) >= WERT[p.role]) farbe = eigen;
    }
    const sq = makeSquare(s);
    let staerke = 1;
    if (farbe !== 'u') {
      const meine = farbe === 'w' ? w : b;
      const deren = farbe === 'w' ? b : w;
      const vorsprung = meine.length - deren.length;
      const bauerGegenFigur = Math.min(...meine) === 1 && (!deren.length || Math.min(...deren) > 1);
      if (vorsprung >= 2 || (bauerGegenFigur && deren.length) || (ERW_ZENTRUM.has(sq) || ZENTRUM.has(sq)) && vorsprung >= 1 && meine.length >= 2) staerke++;
      const c: Color = farbe === 'w' ? 'white' : 'black';
      const gegner: Color = c === 'white' ? 'black' : 'white';
      if (ZENTRUM.has(sq) || vp.get(sq) === c || umKoenig(gegner, s)) staerke++;
    }
    out.set(sq, { farbe, staerke: Math.min(3, staerke) as 1 | 2 | 3 });
  }
  return out;
}

/** CSS-Klassen je Feld für Chessground (highlight.custom) */
export function kontrollFelder(pos: Position): Map<string, string> {
  const m = new Map<string, string>();
  for (const [sq, k] of feldKontrolle(pos)) m.set(sq, `vk-${k.farbe}${k.staerke}`);
  return m;
}

/** Vorposten je Farbe: Feld in der gegnerischen Hälfte (Reihe 4–6 aus eigener Sicht),
 *  von eigenem Bauern gedeckt, kein gegnerischer Bauer auf den Nachbarlinien davor */
export function vorposten(pos: Position): { sq: string; farbe: Color; besetzt: boolean }[] {
  const out: { sq: string; farbe: Color; besetzt: boolean }[] = [];
  for (const farbe of ['white', 'black'] as const) {
    const eigeneBauern = pos.board.pieces(farbe, 'pawn');
    const gegnerBauern = pos.board.pieces(farbe === 'white' ? 'black' : 'white', 'pawn');
    for (let s = 0; s < 64; s++) {
      const r = squareRank(s);
      const rel = farbe === 'white' ? r : 7 - r;
      if (rel < 3 || rel > 5) continue;
      const f = squareFile(s);
      // gedeckt von eigenem Bauern?
      let gedeckt = false;
      for (const b of eigeneBauern) {
        if (Math.abs(squareFile(b) - f) === 1 && squareRank(b) === r + (farbe === 'white' ? -1 : 1)) gedeckt = true;
      }
      if (!gedeckt) continue;
      // kann ein gegnerischer Bauer das Feld je angreifen?
      let bedroht = false;
      for (const b of gegnerBauern) {
        if (Math.abs(squareFile(b) - f) !== 1) continue;
        if (farbe === 'white' ? squareRank(b) > r : squareRank(b) < r) bedroht = true;
      }
      if (bedroht) continue;
      const p = pos.board.get(s);
      if (p?.role === 'pawn') continue;
      out.push({ sq: makeSquare(s), farbe, besetzt: !!p && p.color === farbe && (p.role === 'knight' || p.role === 'bishop') });
    }
  }
  return out;
}

/** Hängende Figuren (ohne König): angegriffen und ungedeckt, oder billigster Angreifer < Figurwert */
export function haengend(pos: Position): string[] {
  const a = angreifer(pos);
  const out: string[] = [];
  for (const sq of pos.board.occupied) {
    const p = pos.board.get(sq)!;
    if (p.role === 'king') continue;
    const gegner = p.color === 'white' ? 'black' : 'white';
    const ang = a[gegner][sq];
    if (!ang.length) continue;
    const deck = a[p.color][sq];
    if (!deck.length || Math.min(...ang) < WERT[p.role]) out.push(makeSquare(sq));
  }
  return out;
}


/** Größte Zugzahl je Figur auf leerem Brett (für die Beweglichkeit) */
const MAX_ZUEGE: Record<Role, number> = { pawn: 2, knight: 8, bishop: 13, rook: 14, queen: 27, king: 8 };

/** Figurenbewertung je Feld: 'g' gut, 'y' fraglich, 'r' schwach (Leon 13.12., Idee aus ChessBase). Reine Regeln, ohne Engine. */
export function figurenBewertung(pos: Position): Map<string, 'g' | 'y' | 'r'> {
  const a = angreifer(pos);
  const occ = pos.board.occupied;
  const vp = new Set(vorposten(pos).filter((v) => v.besetzt).map((v) => v.sq));
  const out = new Map<string, 'g' | 'y' | 'r'>();
  for (const sq of occ) {
    const p = pos.board.get(sq)!;
    const gegner: Color = p.color === 'white' ? 'black' : 'white';
    const ang = a[gegner][sq];
    const deck = a[p.color][sq];
    if (p.role === 'king') {
      // Königssicherheit: gegnerische Angriffe auf die Felder rund um den König
      let druck = ang.length ? 2 : 0;
      for (const z of attacks({ role: 'king', color: p.color }, sq, occ)) if (a[gegner][z].length) druck++;
      out.set(makeSquare(sq), druck >= 3 ? 'r' : druck >= 1 ? 'y' : 'g');
      continue;
    }
    if (ang.length && (!deck.length || Math.min(...ang) < WERT[p.role])) {
      out.set(makeSquare(sq), 'r');
      continue;
    }
    // Beweglichkeit: Felder, die die Figur angreift und die nicht von eigenen Figuren besetzt sind
    let frei = 0;
    for (const z of attacks(p, sq, occ)) if (pos.board.get(z)?.color !== p.color) frei++;
    const beweglich = p.role === 'pawn' ? 1 : frei / MAX_ZUEGE[p.role];
    if (vp.has(makeSquare(sq))) out.set(makeSquare(sq), 'g');
    else if (!deck.length && p.role !== 'queen') out.set(makeSquare(sq), 'y');
    else if (beweglich < 0.25) out.set(makeSquare(sq), 'y');
    else if (beweglich >= 0.45 || (p.role === 'pawn' && deck.length)) out.set(makeSquare(sq), 'g');
  }
  return out;
}

/** Wer greift die Figur auf `ziel` an, wer deckt sie? (Felder der Figuren, ohne Röntgen) */
export function angreiferVerteidiger(pos: Position, ziel: string): { an: string[]; deck: string[] } {
  const z = parseSquare(ziel);
  const p = z === undefined ? undefined : pos.board.get(z);
  if (z === undefined || !p) return { an: [], deck: [] };
  const occ = pos.board.occupied;
  const an: string[] = [];
  const deck: string[] = [];
  for (const sq of occ) {
    if (sq === z) continue;
    const q: Piece = pos.board.get(sq)!;
    if (!attacks(q, sq, occ).has(z)) continue;
    (q.color === p.color ? deck : an).push(makeSquare(sq));
  }
  return { an, deck };
}

/**
 * Angriffe und Deckungen als Pfeile (Leon 13.12.: vorher nur zur zuletzt gezogenen Figur, Bauern schienen zu fehlen).
 * - jede Figur (beide Seiten, Bauern und König eingeschlossen): rote Pfeile von allen Angreifern,
 *   grüne von allen Verteidigern (seit 14.12. auch ohne Angriff)
 * - die zuletzt gezogene Figur: alles, was sie angreift (rot) oder deckt (grün), und wer sie deckt
 * Ohne Röntgen (eine Figur hinter einer anderen zählt nicht).
 */
export function beziehungen(pos: Position, zuletzt?: string): { von: string; nach: string; art: 'an' | 'deck' }[] {
  const occ = pos.board.occupied;
  const out: { von: string; nach: string; art: 'an' | 'deck' }[] = [];
  const schon = new Set<string>();
  const add = (von: number, nach: number, art: 'an' | 'deck') => {
    const k = von + '-' + nach;
    if (schon.has(k)) return;
    schon.add(k);
    out.push({ von: makeSquare(von), nach: makeSquare(nach), art });
  };
  // wer greift welches Feld an
  const auf: { sq: number; p: Piece }[][] = Array.from({ length: 64 }, () => []);
  for (const sq of occ) {
    const p = pos.board.get(sq)!;
    for (const z of attacks(p, sq, occ)) auf[z].push({ sq, p });
  }
  const m = zuletzt === undefined ? undefined : parseSquare(zuletzt);
  // Leon 14.12.: Verteidiger auch dann zeigen, wenn die Figur gerade nicht angegriffen wird
  for (const z of occ) {
    const ziel = pos.board.get(z)!;
    for (const x of auf[z]) add(x.sq, z, x.p.color !== ziel.color ? 'an' : 'deck');
  }
  if (m !== undefined) {
    const p = pos.board.get(m);
    if (p)
      for (const z of attacks(p, m, occ)) {
        const q = pos.board.get(z);
        if (q) add(m, z, q.color === p.color ? 'deck' : 'an');
      }
  }
  return out;
}
