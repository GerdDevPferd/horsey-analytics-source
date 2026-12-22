import { describe, expect, it, vi } from 'vitest';
import type { GameEntry } from '../src/lib/games';

vi.hoisted(() => {
  // Browser-Teile, die beim Laden der Module gebraucht werden
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
const { nutzenBisher, part1, spanne, winChance } = await import('../src/lib/prognose');

describe('Spanne', () => {
  it('gleiche Werte haben keine Streuung, wenige Partien keine Spanne', () => {
    const l = Array(50).fill(3);
    expect(spanne(50, (nr) => nr.reduce((a, i) => a + l[i], 0) / 50)).toEqual([3, 3]);
    expect(spanne(4, () => 1)).toBeNull();
  });
  it('entspricht ungefähr ±1,96 Standardfehlern und wird mit mehr Partien enger', () => {
    const breite = (n: number) => {
      const [a, b] = spanne(n, (nr) => nr.reduce((s, i) => s + (i % 2), 0) / n)!;
      return b - a;
    };
    expect(breite(100)).toBeGreaterThan(0.15);
    expect(breite(100)).toBeLessThan(0.24);
    expect(breite(1600)).toBeLessThan(breite(100) / 3);
  });
});

/** 40 Partien mit Weiß, die Hälfte gewonnen; cp = Stockfish am Repertoire-Ende */
const partien = (cp: number, farbe = 'white') =>
  Array.from({ length: 40 }, (_, i) => ({
    id: `${farbe}${i}`,
    farbe,
    tempo: 'Blitz',
    ergebnis: i % 2 ? '1-0' : '0-1',
    check: { status: 'ende', halbzuege: 10 },
    evals: Array(20).fill(cp),
  })) as unknown as GameEntry[];
const enden = (l: GameEntry[], wert: number) => Object.fromEntries(l.map((g) => [g.id, wert]));

describe('Nutzen bisher', () => {
  it('Ausbeute am Repertoire-Ende gegen die Ausbeute des Ratingbereichs in der Grundstellung', () => {
    const l = partien(50);
    const r = nutzenBisher(part1(l, enden(l, 56)), 0.52);
    const alle = r.rows[0];
    expect(r.mitDb).toBe(true);
    expect([alle.n, alle.nDb]).toEqual([40, 40]);
    expect(alle.pkt).toBeCloseTo(4);
    // 50 % Punkte statt 46 %: 400·log10(…) ≈ 28 Elo
    expect(alle.elo).toBeCloseTo(27.9, 0);
    expect(alle.spanne![0]).toBeLessThanOrEqual(alle.elo);
    expect(alle.spanne![1]).toBeGreaterThanOrEqual(alle.elo);
  });
  it('mit Schwarz zählt die Ausbeute von Schwarz', () => {
    const l = partien(0, 'black');
    expect(nutzenBisher(part1(l, enden(l, 48)), 0.52).rows[0].pkt).toBeCloseTo(0);
  });
  it('ohne Datenbank zählt Stockfish gegen die Grundstellung', () => {
    const r = nutzenBisher(part1(partien(120)));
    expect(r.mitDb).toBe(false);
    expect(r.rows[0].nDb).toBe(0);
    expect(r.rows[0].pkt).toBeCloseTo(winChance(120, true) - winChance(20, true));
  });
  it('Partien ohne Datenbank-Wert zählen gemischt über Stockfish', () => {
    const l = partien(20);
    const r = nutzenBisher(part1(l, enden(l.slice(0, 20), 56)), 0.52).rows[0];
    expect([r.n, r.nDb]).toEqual([40, 20]);
    expect(r.pkt).toBeCloseTo(2);
  });
});
