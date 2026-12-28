// Datenbank der eigenen Partien (Leon 28.12.): Die Partien liegen schon vollständig in der Auswertung (IDB „games“).
// Eine zweite Ablage gibt es deshalb nicht; eigene Varianten, Kommentare und Review stehen in der gespeicherten Analyse
// mit derselben Partie-ID (Saved.partie). Hier das Rechnen dazu: Filter, Schutz der gespielten Züge, Review aus fertigen Werten.
import type { Knoten } from './analysis';
import { nachspielen, stellung } from './durcharbeiten';
import { cpNach } from './fehlerKarte';
import { ownResult, type GameEntry } from './games';
import { eroeffnungName, EROEFFNUNG_UNBEKANNT, plyCount, tempoVon } from './lc';
import { ganzBewertet } from './phasen';
import { hauptlinie, type ReviewDaten } from './review';

// ---------- Adressen
/** #analysis/game-<id>/<Halbzug> öffnet die Partie im Analysebrett, nach so vielen Halbzügen */
export const partieAdresse = (id: string, ply?: number) => `#analysis/game-${encodeURIComponent(id)}${ply === undefined ? '' : '/' + ply}`;
export function ausAdresse(a: string): { id: string; ply?: number } | null {
  const m = /^#analysis\/(?:partie|game)-([^/]+)(?:\/(\d+))?$/.exec(a);
  if (!m) return null;
  try {
    return { id: decodeURIComponent(m[1]), ...(m[2] ? { ply: +m[2] } : {}) };
  } catch {
    return null;
  }
}
/** Partie-ID der Auswertung aus der Adresse bei Lichess oder Chess.com; Aufgaben kennen oft nur den Link */
export function idAusLink(link: string | undefined): string | null {
  const li = /^https?:\/\/(?:www\.)?lichess\.org\/([\w-]+)/.exec(link ?? '');
  if (li) return li[1].length === 12 ? li[1].slice(0, 8) : li[1];
  const cc = /^https?:\/\/(?:www\.)?chess\.com\/(?:[^?#]*\/)?(\d+)(?:[/?#]|$)/.exec(link ?? '');
  return cc ? 'cc-' + cc[1] : null;
}

// ---------- Gespielte Züge bleiben, wie sie sind
/** Knoten der gespielten Partie im Variantenbaum, samt Anfangsstellung; Index = Halbzug. In älteren Analysen kann die Partie eine Nebenvariante sein. */
export function partieKnoten(N: (Knoten | null)[], ucis: string[]): number[] {
  const out = [0];
  for (const u of ucis) {
    const n = N[out.at(-1)!]?.k.find((c) => N[c]?.u === u);
    if (n === undefined) break;
    out.push(n);
  }
  return out;
}
/** Wie weit nach vorn darf der Zug an Stelle i rücken? Vor einen gespielten Zug nicht. */
export function vorderster(k: number[], i: number, fest: ReadonlySet<number>): number {
  return fest.has(k[i]) ? 0 : k.findIndex((c) => fest.has(c)) + 1;
}

// ---------- Review aus Werten, die schon da sind (Lichess-Analyse oder im Hintergrund nachgerechnet)
/** Rechenzeit 0 = nicht vom Review gerechnet. undefined, solange Werte fehlen oder die Hauptlinie nicht die Partie ist. */
export function reviewAus(g: GameEntry, N: (Knoten | null)[]): ReviewDaten | undefined {
  if (!ganzBewertet(g)) return undefined;
  const { uci, fens } = nachspielen(g.moves);
  const linie = hauptlinie(N);
  if (N[0]?.f !== fens[0] || !uci.every((u, i) => N[linie[i + 1]]?.u === u)) return undefined;
  const cp: Record<number, number> = {};
  for (let ply = 0; ply <= uci.length; ply++) {
    let w = cpNach(g, ply);
    if (ply === uci.length) {
      const p = stellung(fens[ply]);
      if (p.isCheckmate()) w = p.turn === 'white' ? -10000 : 10000;
      else if (p.isEnd()) w = 0;
    }
    if (w !== null) cp[linie[ply]] = w;
  }
  return { sek: 0, cp, best: {}, zweit: {} };
}

// ---------- Liste und Filter
/** Reiter im Fenster „Datenbank“ der Analyse */
export type DbTeil = 'partien' | 'gespeichert' | 'weitere';
export interface PartieFilter {
  farbe: '' | 'white' | 'black';
  ergebnis: '' | 'S' | 'R' | 'N';
  eroeffnung: string;
  tempo: string;
  plattform: '' | GameEntry['plattform'];
  /** Veranstaltung selbst hinzugefügter Partien */
  event: string;
  /** Label des Fazitsatzes */
  label: string;
  tage: number;
  nur: '' | 'notiz' | 'fazit';
}
export const FILTER_LEER: PartieFilter = { farbe: '', ergebnis: '', eroeffnung: '', tempo: '', plattform: '', event: '', label: '', tage: 0, nur: '' };
/** Eröffnung ohne Variante, leer wenn unbekannt */
export const familie = (g: GameEntry) => {
  const n = eroeffnungName(g);
  return n === EROEFFNUNG_UNBEKANNT ? '' : n.split(':')[0].trim();
};
/** labels: Label-IDs des Fazitsatzes, null = kein Satz; notiz: Es gibt eine gespeicherte Analyse dazu */
export function passt(g: GameEntry, f: PartieFilter, labels: string[] | null, notiz: boolean, jetzt = Date.now()): boolean {
  return (
    (!f.farbe || g.farbe === f.farbe) &&
    (!f.ergebnis || ownResult(g) === f.ergebnis) &&
    (!f.eroeffnung || familie(g) === f.eroeffnung) &&
    (!f.tempo || tempoVon(g) === f.tempo) &&
    (!f.plattform || g.plattform === f.plattform) &&
    (!f.event || g.meta?.event?.trim() === f.event) &&
    (!f.label || !!labels?.includes(f.label)) &&
    (!f.tage || jetzt - g.zeit_ms <= f.tage * 86400000) &&
    (f.nur !== 'notiz' || notiz) &&
    (f.nur !== 'fazit' || !!labels)
  );
}
/** Woher die Partie kommt; bei selbst hinzugefügten die Veranstaltung */
export const quelleVon = (g: GameEntry, eigen: string) => (g.plattform === 'lichess' ? 'Lichess' : g.plattform === 'chesscom' ? 'Chess.com' : [g.meta?.event, g.meta?.round].filter(Boolean).join(' · ') || eigen);
export type Spalte = 'zeit' | 'gegner' | 'elo' | 'ergebnis' | 'eroeffnung' | 'tempo' | 'zuege' | 'quelle';
const RANG = { S: 0, R: 1, N: 2, '': 3 };
const wert = (g: GameEntry, s: Spalte): string | number =>
  s === 'zeit' ? g.zeit_ms
  : s === 'gegner' ? g.gegner.toLowerCase()
  : s === 'elo' ? (g.gegnerElo ?? 0)
  : s === 'ergebnis' ? RANG[ownResult(g)]
  : s === 'eroeffnung' ? eroeffnungName(g).toLowerCase()
  : s === 'tempo' ? tempoVon(g)
  : s === 'quelle' ? quelleVon(g, '').toLowerCase()
  : plyCount(g);
/** bei Gleichstand die neueste zuerst */
export function sortieren(l: GameEntry[], s: Spalte, ab: boolean): GameEntry[] {
  return l
    .map((g) => ({ g, w: wert(g, s) }))
    .sort((a, b) => (a.w < b.w ? -1 : a.w > b.w ? 1 : 0) * (ab ? -1 : 1) || b.g.zeit_ms - a.g.zeit_ms)
    .map((x) => x.g);
}
