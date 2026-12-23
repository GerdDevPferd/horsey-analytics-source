// Filter im Fenster „Gespeicherte Analysen“ (Leon 23.12.)
import { tagListe, type Saved } from './analysis';

export interface AnalyseFilter {
  farbe: '' | 'white' | 'black';
  /** aus eigener Sicht: Sieg, Remis, Niederlage */
  ergebnis: '' | 'S' | 'R' | 'N';
  eroeffnung: string;
  event: string;
  tag: string;
  /** Label des Fazitsatzes */
  label: string;
  /** nur aus den letzten … Tagen (Datum der Partie, sonst des Speicherns) */
  tage: number;
  nur: '' | 'review' | 'fazit';
}
export const FILTER_LEER: AnalyseFilter = { farbe: '', ergebnis: '', eroeffnung: '', event: '', tag: '', label: '', tage: 0, nur: '' };
export const filterAn = (f: AnalyseFilter) => Object.values(f).some(Boolean);

/** Eröffnung ohne Variante („Sizilianisch: Najdorf“ → „Sizilianisch“) */
export const familie = (a: Saved) => (a.meta?.opening ?? '').split(':')[0].trim();
export function eigenesErgebnis(a: Saved): '' | 'S' | 'R' | 'N' {
  const { result, farbe } = a.meta ?? {};
  if (result === '1/2-1/2') return 'R';
  if (!farbe || (result !== '1-0' && result !== '0-1')) return '';
  return (result === '1-0') === (farbe === 'white') ? 'S' : 'N';
}
const zeitVon = (a: Saved) => (a.meta?.date ? new Date(a.meta.date + 'T12:00').getTime() : a.zeit * 1000);

/** labels: Label-IDs des Fazitsatzes zu dieser Analyse, null = kein Satz */
export function passt(a: Saved, f: AnalyseFilter, labels: string[] | null, jetzt = Date.now()): boolean {
  return (
    (!f.farbe || a.meta?.farbe === f.farbe) &&
    (!f.ergebnis || eigenesErgebnis(a) === f.ergebnis) &&
    (!f.eroeffnung || familie(a) === f.eroeffnung) &&
    (!f.event || a.meta?.event?.trim() === f.event) &&
    (!f.tag || tagListe(a.meta).includes(f.tag)) &&
    (!f.label || !!labels?.includes(f.label)) &&
    (!f.tage || jetzt - zeitVon(a) <= f.tage * 86400000) &&
    (f.nur !== 'review' || !!Object.keys(a.review?.cp ?? {}).length) &&
    (f.nur !== 'fazit' || !!labels)
  );
}
/** vorkommende Werte mit Anzahl, häufigste zuerst */
export function werte(l: Saved[], f: (a: Saved) => string[]): [string, number][] {
  const m = new Map<string, number>();
  for (const a of l) for (const x of f(a)) if (x) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
