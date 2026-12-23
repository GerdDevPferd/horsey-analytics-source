import { describe, expect, it } from 'vitest';
import { newTab, pgnText } from '../src/lib/analysis';
import * as Z from '../src/lib/zugbaum';

const baum = (...z: string[]): Z.Baum => {
  const b: Z.Baum = { knoten: newTab().knoten, akt: 0 };
  for (const u of z) expect(Z.spielen(b, u)).toBe(true);
  return b;
};

describe('Zugbaum des Bretts neben dem Buch', () => {
  it('hängt andere Züge als Variante an und legt gleiche nicht doppelt an', () => {
    const b = baum('e2e4', 'e7e5');
    b.akt = 1;
    Z.spielen(b, 'c7c5');
    b.akt = 1;
    Z.spielen(b, 'e7e5');
    expect(b.akt).toBe(2);
    expect(pgnText(b.knoten)).toBe('1. e4 e5 (1... c5)');
    expect(Z.spielen(b, 'e2e4')).toBe(false);
  });
  it('macht eine Variante zur Hauptlinie', () => {
    const b = baum('e2e4', 'e7e5');
    b.akt = 1;
    Z.spielen(b, 'c7c5');
    Z.spielen(b, 'g1f3');
    Z.zurHauptlinie(b);
    expect(pgnText(b.knoten)).toBe('1. e4 c5 (1... e5) 2. Nf3');
    b.akt = 0;
    expect(Z.linienEnde(b)).toBe(4);
  });
  it('löscht samt Folgezügen und nimmt den letzten Zug zurück', () => {
    const b = baum('e2e4', 'e7e5', 'g1f3');
    Z.rueckgaengig(b);
    expect(pgnText(b.knoten)).toBe('1. e4 e5');
    b.akt = 1;
    Z.loeschen(b);
    expect(b.akt).toBe(0);
    expect(b.knoten[0]!.k).toEqual([]);
    Z.rueckgaengig(b);
    Z.loeschen(b);
    expect(b.akt).toBe(0);
  });
});
