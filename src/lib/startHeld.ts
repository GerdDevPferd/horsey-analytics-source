// Aufgeräumte Startseite (Leon 29.12.): oben steht genau eine Sache. Hier wird entschieden, welche.
// Reihenfolge: fällige Stellungen, letzte Abweichung vom Repertoire, neue Stellungen lernen, Lücken im Repertoire,
// sonst die letzte Partie. Mit Trainingsplan (Leon 30.12.): sind die Eröffnungen für heute erledigt, kommt die nächste offene Aufgabe.
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { parseSan, makeSan } from 'chessops/san';
import { makeSquare, makeUci, parseUci } from 'chessops/util';
import type { NormalMove } from 'chessops/types';
import type { CheckResult, Color, GameEntry } from './games';
import * as TR from './trainer';
import { ZIEL_HASH, type Stand } from './plan.svelte';

export interface Pfeil {
  von: string;
  nach: string;
  art: 'gut' | 'schlecht';
}
export type Held =
  | { art: 'faellig' | 'neu'; n: number; karte: TR.Card; pos: Position; farbe: Color }
  | { art: 'abweichung'; g: GameEntry; karte: TR.Card; pos: Position; farbe: Color; zug: number; gespielt: string; soll: string[]; pfeile: Pfeil[] }
  | { art: 'plan'; s: Stand; ziel: string }
  | { art: 'luecken'; n: number }
  | { art: 'partie'; g: GameEntry; pos: Position; farbe: Color };

export interface Angaben {
  daten: TR.TrainerData | null;
  karten: Map<string, TR.Card>;
  neuProTag: number;
  /** neueste zuerst */
  partien: GameEntry[];
  check: (g: GameEntry) => CheckResult | undefined;
  /** neue Stellungen aus den Partien, die im Repertoire fehlen */
  luecken: number;
  /** was in den Optionen abgewählt ist, kommt auch hier nicht vor */
  zeigt: { faellig: boolean; partien: boolean; luecken: boolean };
  /** Aufgaben des Trainingsplans für heute; leer ohne Plan */
  plan?: Stand[];
  jetzt?: number;
}

/** so lange zurück zählt eine Abweichung noch als „zuletzt“ */
export const ABWEICHUNG_TAGE = 30;

const pfeil = (pos: Position, uci: string, art: Pfeil['art']): Pfeil => {
  const m = parseUci(uci) as NormalMove;
  const [a, b] = [pos.board.get(m.from), pos.board.get(m.to)];
  // Rochade steht als „König schlägt Turm“, der Pfeil zeigt auf das Zielfeld des Königs
  const ziel = a?.role === 'king' && b?.role === 'rook' && a.color === b.color ? (m.to > m.from ? 6 : 2) + (m.from & ~7) : m.to;
  return { von: makeSquare(m.from), nach: makeSquare(ziel), art };
};

/** Stellung nach den ersten n Halbzügen; null, wenn ein Zug nicht lesbar ist */
function stellung(g: GameEntry, n = Infinity): Position | null {
  const pos = Chess.default();
  for (const san of g.moves.split(' ').filter(Boolean).slice(0, n)) {
    const m = parseSan(pos, san);
    if (!m) return null;
    pos.play(m);
  }
  return pos;
}

/** letzte Abweichung, die im Repertoire noch anders steht und seit der Partie nicht geübt wurde */
export function letzteAbweichung(a: Angaben): Extract<Held, { art: 'abweichung' }> | null {
  const ab = (a.jetzt ?? Date.now()) - ABWEICHUNG_TAGE * 86_400_000;
  for (const g of a.partien) {
    if ((g.zeit_ms || 0) < ab) break;
    const c = a.check(g);
    if (c?.status !== 'abweichung' || !c.epd) continue;
    const karte = a.karten.get(`${g.farbe}|${c.epd}`);
    if (!karte || (a.daten?.karten[karte.key]?.zuletzt ?? 0) > g.zeit_ms / 1000) continue;
    const pos = stellung(g, c.halbzuege);
    const m = pos && c.gespielt ? parseSan(pos, c.gespielt) : undefined;
    if (!pos || !m || TR.epd(pos) !== c.epd) continue;
    const uci = makeUci(normalizeMove(pos, m));
    if (karte.loesung.includes(uci)) continue; // inzwischen ins Repertoire aufgenommen
    return {
      art: 'abweichung',
      g,
      karte,
      pos,
      farbe: g.farbe,
      zug: pos.fullmoves,
      gespielt: c.gespielt!,
      soll: karte.loesung.map((u) => makeSan(pos, parseUci(u)!)),
      pfeile: [...karte.loesung.map((u) => pfeil(pos, u, 'gut')), pfeil(pos, uci, 'schlecht')],
    };
  }
  return null;
}

/** Nächste offene Aufgabe des Trainingsplans, sobald die Eröffnungen für heute erledigt sind: Aufgabe im Plan geschafft
 *  oder nichts mehr zu üben. Nur, was man in der App üben kann (keine Freiaufgaben, keine zu spielenden Partien). */
export function naechsteAufgabe(plan: Stand[], zuUeben: number): Extract<Held, { art: 'plan' }> | null {
  const eroeffnungen = plan.filter((s) => s.a.art === 'eroeffnungen');
  const erledigt = eroeffnungen.length > 0 && eroeffnungen.every((s) => s.fertig);
  if (zuUeben && !erledigt) return null;
  const s = plan.find((x) => !x.fertig && !['eroeffnungen', 'partien'].includes(x.a.art) && ZIEL_HASH[x.a.art]);
  return s ? { art: 'plan', s, ziel: ZIEL_HASH[s.a.art]! } : null;
}

export function held(a: Angaben): Held | null {
  const reihe = a.daten && a.zeigt.faellig ? TR.queue(a.daten, a.karten, a.neuProTag) : [];
  const plan = naechsteAufgabe(a.plan ?? [], reihe.length);
  if (plan) return plan;
  const alt = reihe.filter((k) => k in a.daten!.karten);
  const mitKarte = (art: 'faellig' | 'neu', liste: string[]): Held => {
    const karte = a.karten.get(liste[0])!;
    return { art, n: liste.length, karte, pos: TR.positionOf(karte), farbe: karte.farbe };
  };
  if (alt.length) return mitKarte('faellig', alt);
  const abw = a.zeigt.partien ? letzteAbweichung(a) : null;
  if (abw) return abw;
  if (reihe.length) return mitKarte('neu', reihe);
  if (a.zeigt.luecken && a.luecken) return { art: 'luecken', n: a.luecken };
  const g = a.zeigt.partien ? a.partien[0] : undefined;
  const pos = g && stellung(g);
  return g && pos ? { art: 'partie', g, pos, farbe: g.farbe } : null;
}

// ------------------------------------------------------------ Karte, mit der der Trainer anfangen soll
const WUNSCH = 'tr-zuerst';
export const trainerWunsch = (key: string) => sessionStorage.setItem(WUNSCH, key);
export const wunschOffen = () => !!sessionStorage.getItem(WUNSCH);
/** Wunsch abholen (gilt einmal) */
export function wunschAbholen(): string {
  const k = sessionStorage.getItem(WUNSCH) ?? '';
  sessionStorage.removeItem(WUNSCH);
  return k;
}
