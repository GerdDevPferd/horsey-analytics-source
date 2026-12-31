// Wege in der Hilfe und in den Texten („Repertoire › …“) nennen Reiter und Gruppen, die es gibt. Wird etwas verschoben,
// schlägt der Test fehl, bis die Texte mitgezogen sind.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { HILFE } from '../src/lib/hilfe';
import { SPIELEN_HILFE } from '../src/lib/regelErklaerung';

const ZIELE: Record<string, string[]> = {
  Repertoire: ['Editor', 'Werkzeuge', 'Gegner', 'Tools', 'Opponent'],
  Auswertung: ['Überblick', 'Partien', 'Fehler', 'Fazit', 'Neuerungen', 'Bewertung', 'Prognose', 'Stellungen', 'Verlauf', 'Volumen', 'Phasen', 'Zeit', 'Rep.-Check', 'Abdeckung'],
  Insights: ['Overview', 'Games', 'Mistakes', 'Takeaways', 'Novelties', 'Evaluation', 'Forecast', 'Positions', 'Course', 'Volume', 'Phases', 'Time', 'Rep. check', 'Coverage', 'Check games'],
  Optionen: ['Allgemein', 'Trainer', 'Repertoire', 'Auswertung', 'Stockfish', 'Darstellung', 'Tastenkürzel', 'Sicherungskopien der Repertoires', 'Abgleich, alte Daten & App'],
  Settings: ['General', 'Trainer', 'Repertoire', 'Insights', 'Stockfish', 'Appearance', 'Keyboard shortcuts', 'Repertoire backups', 'Sync, old data & app'],
};
const klar = (x: string) => x.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\\n|\s+/g, ' ');

function falsche(text: string): string[] {
  const aus: string[] = [];
  for (const m of klar(text).matchAll(/(Repertoire|Auswertung|Insights|Optionen|Settings) (?:›|→) (.{0,45})/g))
    if (!ZIELE[m[1]].some((z) => m[2].startsWith(z))) aus.push(m[0]);
  return aus;
}

describe('Wege in Hilfe und Texten', () => {
  it('Hilfe', () => {
    for (const a of HILFE) for (const l of ['de', 'en'] as const) expect(falsche(a[l].h), a.a + ' ' + l).toEqual([]);
    for (const l of ['de', 'en'] as const) expect(falsche(SPIELEN_HILFE[l].h)).toEqual([]);
  });
  it('Texte und Datenlisten', () => {
    for (const f of ['src/lib/i18n.svelte.ts', 'src/lib/datenlisten.ts'])
      expect(falsche(fs.readFileSync(f, 'utf8').split('\n').filter((z) => !z.trim().startsWith('//')).join('\n')), f).toEqual([]);
  });
});
