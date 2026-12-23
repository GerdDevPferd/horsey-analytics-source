// Auswertung › Fazit: Labels der Fazitsätze zählen und vergleichen
import { ownResult, type GameEntry } from './games';
import { TEMPO_REIHE, tempoVon } from './lc';
import type { Satz } from './fazit.svelte';

export interface FazitZeile {
  id: string;
  satz: Satz;
  /** fehlt, wenn die Partie nicht (mehr) geladen ist */
  g?: GameEntry;
  /** Datum der Partie, sonst des Eintrags */
  zeit: number;
}
export type Nach = 'ergebnis' | 'farbe' | 'tempo';

export function zeilen(saetze: Record<string, Satz>, partien: Record<string, GameEntry>): FazitZeile[] {
  return Object.entries(saetze)
    .filter(([, s]) => !s.weg)
    .map(([id, satz]) => ({ id, satz, g: partien[id], zeit: partien[id]?.zeit_ms || satz.seit }))
    .sort((a, b) => b.zeit - a.zeit);
}

export const teilVon = (z: FazitZeile, nach: Nach): string =>
  !z.g ? '' : nach === 'ergebnis' ? ownResult(z.g) : nach === 'farbe' ? z.g.farbe : tempoVon(z.g);
const FEST: Record<Exclude<Nach, 'tempo'>, string[]> = { ergebnis: ['S', 'R', 'N'], farbe: ['white', 'black'] };
/** die Abschnitte der Balken in fester Reihenfolge */
export function teile(l: FazitZeile[], nach: Nach): string[] {
  const da = new Set(l.map((z) => teilVon(z, nach)));
  const reihe = nach === 'tempo' ? [...da].filter((x) => x && x !== '?').sort((a, b) => (TEMPO_REIHE[a] ?? 9) - (TEMPO_REIHE[b] ?? 9)) : FEST[nach];
  return [...reihe, ...(da.has('') || da.has('?') ? [''] : [])];
}

export interface LabelStat {
  /** '' = ohne Label */
  id: string;
  n: number;
  teile: Record<string, number>;
  /** Punkte in Prozent der Partien mit Ergebnis */
  punkte: number | null;
}
/** Ein Satz mit mehreren Labels zählt bei jedem davon. */
export function labelStat(l: FazitZeile[], ids: string[], nach: Nach): LabelStat[] {
  const eine = (id: string, z: FazitZeile[]): LabelStat => {
    const t: Record<string, number> = {};
    for (const x of z) {
      const k = teilVon(x, nach);
      const s = k === '?' ? '' : k;
      t[s] = (t[s] ?? 0) + 1;
    }
    const erg = z.map((x) => (x.g ? ownResult(x.g) : '')).filter(Boolean);
    return { id, n: z.length, teile: t, punkte: erg.length ? (100 * erg.reduce((a, r) => a + (r === 'S' ? 1 : r === 'R' ? 0.5 : 0), 0)) / erg.length : null };
  };
  const out = ids.map((id) => eine(id, l.filter((z) => z.satz.labels.includes(id)))).sort((a, b) => b.n - a.n);
  const ohne = l.filter((z) => !z.satz.labels.some((x) => ids.includes(x)));
  return ohne.length ? [...out, eine('', ohne)] : out;
}

/** Monate vom ersten bis zum letzten Satz (höchstens die letzten 12), je Label die Zahl der Sätze */
export function verlauf(l: FazitZeile[], ids: string[]): { monate: string[]; werte: Record<string, number[]> } {
  if (!l.length) return { monate: [], werte: {} };
  const m = (ms: number) => {
    const d = new Date(ms);
    return d.getFullYear() * 12 + d.getMonth();
  };
  const alle = l.map((z) => m(z.zeit));
  const bis = alle.reduce((a, b) => Math.max(a, b));
  const von = Math.max(alle.reduce((a, b) => Math.min(a, b)), bis - 11);
  const monate = Array.from({ length: bis - von + 1 }, (_, i) => `${Math.floor((von + i) / 12)}-${String(((von + i) % 12) + 1).padStart(2, '0')}`);
  const werte = Object.fromEntries(ids.map((id) => [id, monate.map(() => 0)]));
  for (const z of l) {
    const i = m(z.zeit) - von;
    if (i >= 0) for (const id of z.satz.labels) if (werte[id]) werte[id][i]++;
  }
  return { monate, werte };
}
