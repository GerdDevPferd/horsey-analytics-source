import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { linienErgebnis, type EngineLine } from '../src/lib/engine';

const z = (u: string, multipv: number, depth: number, cp: number): EngineLine => ({ pv: [u], multipv, depth, cp });
/** Zeilen in der Reihenfolge, wie Stockfish sie meldet */
function lauf(l: EngineLine[], alle: boolean) {
  const plaetze: EngineLine[] = [];
  const je = new Map<string, EngineLine>();
  for (const x of l) (plaetze[x.multipv - 1] = x), je.set(x.pv[0], x);
  return linienErgebnis(plaetze, je, alle);
}
describe('Ergebnis mit mehreren Linien', () => {
  const tiefe9 = [z('a', 1, 9, 20), z('b', 2, 9, -300), z('c', 3, 9, -310)];
  it('verliert keinen Zug, wenn die Zeit mitten in einer Tiefe nach einem Platztausch endet', () => {
    // Tiefe 10: c steht jetzt auf Platz 2, für Platz 3 reichte die Zeit nicht
    const r = lauf([...tiefe9, z('a', 1, 10, 13), z('c', 2, 10, -390)], true);
    expect(r.byMove).toEqual({ a: 13, c: -390, b: -300 });
    expect(r.lines.map((l) => l.u)).toEqual(['a', 'c', 'b']);
  });
  it('nennt ohne Zugauswahl keinen Zug doppelt und nicht mehr Linien als verlangt', () => {
    const r = lauf([z('x', 1, 8, 5), ...tiefe9.slice(0, 2), z('b', 1, 10, 30)], false);
    expect(r.lines.map((l) => l.u)).toEqual(['b', 'a']);
  });
  it('lässt ein vollständiges Ergebnis, wie es ist', () => {
    expect(lauf(tiefe9, true).lines.map((l) => l.cp)).toEqual([20, -300, -310]);
  });
});
