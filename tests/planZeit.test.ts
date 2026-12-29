import { describe, expect, it } from 'vitest';
import { appAktiv, Besuche, MINDEST_SEK } from '../src/lib/plan.svelte';
import { berichtLeer, nurPlan } from '../src/lib/abgleich';

/** n Takte zu 5 s ab Sekunde ab; Eingabe zu festen Sekunden. Summe der gutgeschriebenen Sekunden */
function lauf(b: Besuche, art: 'taktik' | 'analyse', ab: number, takte: number, eingabe: number, partie = '') {
  let sek = 0;
  const partien: Record<string, number> = {};
  for (let i = 1; i <= takte; i++) {
    const g = b.takt(art, partie, (ab + i * 5) * 1000, eingabe * 1000);
    sek += g?.sek ?? 0;
    for (const [k, v] of Object.entries(g?.partien ?? {})) partien[k] = (partien[k] ?? 0) + v;
  }
  return { sek, partien };
}

describe('Trainingsplan: Mindestzeit', () => {
  it('kurz hineinschauen zählt nicht, ab der Mindestzeit zählt alles', () => {
    expect(lauf(new Besuche(), 'taktik', 0, 11, 20).sek).toBe(0);
    expect(lauf(new Besuche(), 'taktik', 0, 12, 20).sek).toBe(MINDEST_SEK);
    expect(lauf(new Besuche(), 'taktik', 0, 20, 20).sek).toBe(100);
  });
  it('nur geöffnet und nichts getan zählt nicht', () => {
    expect(lauf(new Besuche(), 'taktik', 0, 24, 0).sek).toBe(0);
  });
  it('nach langer Pause beginnt die Mindestzeit neu, nach kurzer nicht', () => {
    const b = new Besuche();
    lauf(b, 'taktik', 0, 10, 20);
    expect(lauf(b, 'taktik', 100, 2, 101).sek).toBe(60);
    expect(lauf(b, 'taktik', 1000, 10, 1020).sek).toBe(0);
  });
  it('Zeit je analysierter Partie geht nicht verloren', () => {
    const b = new Besuche();
    lauf(b, 'analyse', 0, 6, 20, 'a');
    expect(lauf(b, 'analyse', 30, 6, 40, 'b')).toEqual({ sek: 60, partien: { a: 30, b: 30 } });
  });
});

it('nur Trainingsplan geändert: keine Meldung', () => {
  expect(nurPlan({ ...berichtLeer(), eintraege: 1, schluessel: ['plan-log'] })).toBe(true);
  expect(nurPlan({ ...berichtLeer(), eintraege: 2, schluessel: ['plan-log', 'games'] })).toBe(false);
  expect(nurPlan({ ...berichtLeer(), karten: 1, schluessel: ['plan-log'] })).toBe(false);
});

it('Zeit läuft nur bei aktiver App: anderes Fenster davor hält sie am PC an', () => {
  const d = (visibilityState: DocumentVisibilityState, fokus: boolean) => ({ visibilityState, hasFocus: () => fokus });
  expect(appAktiv(d('visible', true), true)).toBe(true);
  expect(appAktiv(d('visible', false), true)).toBe(false);
  expect(appAktiv(d('hidden', false), true)).toBe(false);
  // Handy: nur die Sichtbarkeit zählt
  expect(appAktiv(d('visible', false), false)).toBe(true);
  expect(appAktiv(d('hidden', true), false)).toBe(false);
});
