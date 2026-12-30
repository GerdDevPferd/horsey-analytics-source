// Endspielschule: alle Kapitel. Texte eigene Formulierungen (Leon 13.12.: nichts vom Vorbild übernehmen).
// Aufbau jeder Lektion (Leon 30.12.): Vorübungen mit je einem Gedanken, dann ausspielen von leicht nach schwer.
// Geprüft mit scripts/pruefe_endspiele.py (Tablebase bis 5 Steine, darüber Stockfish).
import { MATT } from './endspiel/matt';
import { TURM } from './endspiel/turm';
import { DAME } from './endspiel/dame';
import { FIGUREN } from './endspiel/figuren';
import { BAUERN } from './endspiel/bauern';
import type { Kapitel, Lektion } from './endspiel/typen';

export type { Bild, Kapitel, Lektion, T, Uebung } from './endspiel/typen';

export const KAPITEL: Kapitel[] = [MATT, BAUERN, TURM, DAME, FIGUREN];

export function alleLektionen(): { k: Kapitel; l: Lektion }[] {
  return KAPITEL.flatMap((k) => k.lektionen.map((l) => ({ k, l })));
}
