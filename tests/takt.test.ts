import { describe, expect, it } from 'vitest';
import * as TK from '../src/lib/lichessTakt';
import { parallel } from '../src/lib/parallel';

/** nachgebautes Lichess: bremst ab der (max+1)-ten Abfrage in 60 s */
function lauf(minuten: number, max: number, start = TK.taktNeu()) {
  let t = start;
  let jetzt = 1_000_000;
  const ende = jetzt + minuten * 60_000;
  const angekommen: number[] = [];
  let bremsen = 0;
  while (jetzt < ende) {
    const w = TK.warten(t, jetzt, false);
    if (w > 0) {
      jetzt += w;
      continue;
    }
    t = TK.gefragt(t, jetzt);
    angekommen.push(jetzt);
    if (angekommen.filter((z) => z > jetzt - 60_000).length > max) {
      bremsen++;
      t = TK.gebremst(t, jetzt);
    }
    jetzt += 100;
  }
  return { t, n: angekommen.length, bremsen };
}

describe('Takt für die Lichess-Datenbank', () => {
  it('bleibt unter der beobachteten Grenze und nutzt sie trotzdem aus', () => {
    const r = lauf(60, 38);
    expect(r.bremsen).toBeLessThanOrEqual(1);
    expect(r.n / 60).toBeGreaterThan(28);
  });
  it('passt sich einer strengeren Grenze an', () => {
    const r = lauf(60, 20);
    expect(r.bremsen).toBeLessThanOrEqual(3);
    expect(r.t.grenze).toBeLessThanOrEqual(24);
  });
  it('wird schneller, wenn Lichess mehr zulässt', () => {
    expect(lauf(120, 1000).t.grenze).toBeGreaterThan(TK.GRENZE_STD + 5);
  });
  it('hält dem Brett Abfragen frei und pausiert nach einer Bremse', () => {
    let t = TK.taktNeu();
    let j = 1_000_000;
    while (TK.warten(t, j, false) < 1000) t = TK.gefragt(t, (j += 200));
    expect(TK.warten(t, j + 200, false)).toBeGreaterThan(1000);
    expect(TK.warten(t, j + 200, true)).toBe(0);
    t = TK.gebremst(t, j);
    expect(TK.warten(t, j + 200, true)).toBeGreaterThan(50_000);
  });
});

describe('parallel', () => {
  it('höchstens k gleichzeitig, alle in der Reihenfolge der Liste', async () => {
    let an = 0;
    let max = 0;
    const begonnen: number[] = [];
    await parallel([...Array(20).keys()], 4, () => false, async (x) => {
      begonnen.push(x);
      max = Math.max(max, ++an);
      await new Promise((r) => setTimeout(r, x % 3));
      an--;
    });
    expect(max).toBe(4);
    expect(begonnen).toEqual([...Array(20).keys()]);
  });
  it('Fehler und Abbruch beginnen nichts Neues', async () => {
    let n = 0;
    await expect(parallel([...Array(20).keys()], 2, () => false, async () => {
      n++;
      await Promise.resolve();
      throw new Error('x');
    })).rejects.toThrow('x');
    expect(n).toBe(2);
    n = 0;
    await parallel([...Array(20).keys()], 2, () => n >= 5, async () => void n++);
    expect(n).toBeLessThanOrEqual(6);
  });
});
