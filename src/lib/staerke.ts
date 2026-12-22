// Ungefähre Spielstärke: Rule-Bot und Maia starten damit auf einer passenden Stufe. Früher eine Frage im Willkommen,
// seit Leon 22.12. aus dem Rating der geladenen Partien, änderbar unter Optionen › Trainer.
import { stufeFuerElo } from '../../packages/regel-engine/src/engine';
import type { GameEntry } from './games';

export const STAERKEN: [number, string][] = [
  [700, 'wk.st1'],
  [1200, 'wk.st2'],
  [1600, 'wk.st3'],
  [2000, 'wk.st4'],
  [2300, 'wk.st5'],
];
export function staerkeLesen(): number | null {
  try {
    return Number(localStorage.getItem('spielstaerke')) || null;
  } catch {
    return null;
  }
}
/** Stufe, in die ein Rating fällt (die Grenzen stehen in den Texten wk.st1–wk.st5) */
export const staerkeFuer = (elo: number) => (elo < 1000 ? 700 : elo < 1400 ? 1200 : elo < 1800 ? 1600 : elo < 2200 ? 2000 : 2300);

/** gewaehlt: ausdrücklich eingestellt – dann gelten die passenden Stufen auch, wenn schon welche gewählt waren */
export function staerkeMerken(s: number | null, gewaehlt = false) {
  try {
    if (s === null) return localStorage.removeItem('spielstaerke');
    localStorage.setItem('spielstaerke', String(s));
    // Rule-Bot etwas unter der eigenen Stärke beginnen
    if (gewaehlt || !localStorage.getItem('sp-stufe')) localStorage.setItem('sp-stufe', String(stufeFuerElo(s - 150)));
    if (gewaehlt || !localStorage.getItem('sp-maia')) localStorage.setItem('sp-maia', String(Math.max(1100, Math.min(1900, Math.round(s / 200) * 200 - 100))));
  } catch { /* egal */ }
}
export function staerkeAusPartien(partien: GameEntry[]) {
  if (staerkeLesen()) return;
  const neu = partien.filter((g) => g.eigeneElo).sort((a, b) => b.zeit_ms - a.zeit_ms)[0];
  if (neu) staerkeMerken(staerkeFuer(neu.eigeneElo!));
}
