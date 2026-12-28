import { describe, expect, it } from 'vitest';
import { folge, inhaltSetzen, spalteAn, spalteSetzen, verschieben } from '../src/lib/startseite';

const w = (start_aus: string[] = [], start_folge: string[] = []) => ({ start_aus, start_folge });

describe('Startseite nach Wunsch', () => {
  it('zeigt ohne Einstellung alle Spalten in der alten Reihenfolge', () => {
    expect(folge(w())).toEqual(['trainer', 'rep', 'games', 'daten']);
    expect(folge(w()).every((s) => spalteAn(w(), s))).toBe(true);
  });

  it('verträgt unbekannte, doppelte und fehlende Spalten', () => {
    expect(folge(w([], ['games', 'weg', 'games', 'trainer']))).toEqual(['games', 'trainer', 'rep', 'daten']);
  });

  it('verschiebt um einen Platz und bleibt am Rand stehen', () => {
    expect(verschieben(w(), 'games', -1)).toEqual(['trainer', 'games', 'rep', 'daten']);
    expect(verschieben(w(), 'trainer', -1)).toEqual(['trainer', 'rep', 'games', 'daten']);
    expect(verschieben(w(), 'daten', 1)).toEqual(['trainer', 'rep', 'games', 'daten']);
  });

  it('merkt sich beim Ausblenden die Auswahl der Inhalte', () => {
    let aus = inhaltSetzen(w(), 'rep', 'neue', false);
    aus = spalteSetzen(w(aus), 'rep', false);
    expect(spalteAn(w(aus), 'rep')).toBe(false);
    expect(spalteSetzen(w(aus), 'rep', true)).toEqual(['rep.neue']);
  });

  it('blendet die Spalte mit dem letzten Inhalt aus und holt dann alle zurück', () => {
    let aus = inhaltSetzen(w(), 'daten', 'rating', false);
    expect(spalteAn(w(aus), 'daten')).toBe(true);
    aus = inhaltSetzen(w(aus), 'daten', 'sicherungen', false);
    expect(spalteAn(w(aus), 'daten')).toBe(false);
    expect(spalteSetzen(w(aus), 'daten', true)).toEqual([]);
  });
});
