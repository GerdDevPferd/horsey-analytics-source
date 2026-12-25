import { describe, expect, it } from 'vitest';
import { fehlend, geladen, reichtNicht, staendeZusammen, type Ladestand } from '../src/lib/ladestand';

const A = 'blitz|0';
/** alle Abschnitte laden; gibt die Partien (Zeiten) aus dem Konto dazu */
function lauf(konto: number[], da: Set<number>, stand: Ladestand | undefined, von: number, alt: number, max = 3, art = A) {
  for (const a of fehlend(stand, von, alt, art)) {
    let l = konto.filter((z) => z > a.nach && z <= (a.vor ?? Infinity)).sort((x, y) => x - y);
    if (!a.nach) l = l.slice(-max);
    l.forEach((z) => da.add(z));
    stand = geladen(stand, a, alt, art, l);
  }
  return stand;
}
const konto = [10, 20, 30, 40, 50, 60];

describe('Ladestand', () => {
  it('erster Lauf ohne Zeitraum, dann früherer Zeitraum: nur das Ältere fehlt', () => {
    const da = new Set<number>();
    let s = lauf(konto, da, undefined, 0, 0);
    expect([...da]).toEqual([40, 50, 60]);
    expect(s).toEqual({ ab: 40, bis: 60, art: A });
    expect(reichtNicht(s, 15, A)).toBe(true);
    expect(fehlend(s, 15, 60, A)).toEqual([{ nach: 60 }, { nach: 14, vor: 39 }]);
    s = lauf(konto, da, s, 15, 60);
    expect([...da].sort()).toEqual([20, 30, 40, 50, 60]);
    expect(s).toEqual({ ab: 15, bis: 60, art: A });
    expect(reichtNicht(s, 15, A)).toBe(false);
  });
  it('alter Bestand mit Lücken (wie bei Leon): einmal alles seit dem Zeitraum', () => {
    const da = new Set([40, 60]);
    const s = lauf(konto, da, undefined, 15, 60);
    expect([...da].sort()).toEqual([20, 30, 40, 50, 60]);
    expect(fehlend(s, 15, 60, A)).toEqual([{ nach: 60 }]);
  });
  it('alter Bestand ohne Zeitraum: nur Neues, der Stand bleibt unbekannt', () => {
    expect(fehlend(undefined, 0, 60, A)).toEqual([{ nach: 60 }]);
    expect(lauf([...konto, 70], new Set(), undefined, 0, 60)).toBeUndefined();
  });
  it('andere Zeitformate: noch einmal laden', () => {
    expect(fehlend({ ab: 15, bis: 60, art: A }, 15, 60, 'bullet|0')).toEqual([{ nach: 14 }]);
  });
  it('Zeitraum ohne Partien wird nicht jedes Mal ganz geladen', () => {
    const s = lauf([], new Set(), undefined, 15, 0);
    expect(reichtNicht(s, 15, A)).toBe(false);
  });
  it('Abgleich: überlappend zusammen, mit Lücke gilt der neuere', () => {
    const l = (ab: number, bis: number) => ({ x: { ab, bis, art: A } });
    expect(staendeZusammen(l(10, 40), l(30, 60))).toEqual(l(10, 60));
    expect(staendeZusammen(l(10, 20), l(30, 60))).toEqual(l(30, 60));
    expect(staendeZusammen(undefined, l(1, 2))).toEqual(l(1, 2));
  });
});
