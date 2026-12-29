// Auswertung › Zeit: Ergebnisse nach Uhrzeit und Wochentag
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { spielzeiten } from '../src/lib/spielzeiten';
import type { GameEntry } from '../src/lib/games';

let nr = 0;
const partie = (zeit: Date, ergebnis = '1-0', x: Partial<GameEntry> = {}): GameEntry => ({ id: String(nr++), link: '', zeit_ms: zeit.getTime(), farbe: 'white', gegner: 'x', ergebnis, tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5', eigeneElo: 1500, gegnerElo: 1500, ...x });
/** Tag i ab Montag, 5. Januar 2026 */
const am = (i: number, stunde: number, minute = 0) => new Date(2026, 0, 5 + i, stunde, minute);
/** fester Zufall */
const zufall = (s: number) => () => ((s = (s * 48271) % 2147483647) / 2147483647);

describe('Ergebnisse nach Uhrzeit und Wochentag', () => {
  it('ordnet nach Ortszeit ein und zählt Punkte', () => {
    const d = spielzeiten([partie(am(0, 0)), partie(am(0, 2, 59), '0-1'), partie(am(0, 3), '1/2-1/2'), partie(am(6, 23, 59), '0-1', { farbe: 'black' })]);
    expect(d.uhrzeit.map((z) => z.k)).toEqual([0, 3, 6, 9, 12, 15, 18, 21]);
    expect(d.uhrzeit[0]).toMatchObject({ n: 2, s: 1, r: 0, v: 1, punkte: 50, diff: null, auffaellig: false });
    expect(d.uhrzeit[1]).toMatchObject({ n: 1, r: 1, punkte: 50 });
    expect(d.uhrzeit[7]).toMatchObject({ n: 1, s: 1 });
    expect(d.tag.map((z) => [z.k, z.n])).toEqual([[1, 3], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [0, 1]]);
    expect(spielzeiten([], 'sonntag').tag.map((z) => z.k)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it('lässt Fernschach, abgebrochene und selbst hinzugefügte Partien weg', () => {
    expect(spielzeiten([partie(am(0, 5), '1-0', { tempo: 'Correspondence' }), partie(am(0, 5), '*'), partie(am(0, 12), '1-0', { plattform: 'eigen' })]).n).toBe(0);
  });
  it('meldet eine deutlich schlechtere Uhrzeit, aber keinen Zufall', () => {
    const z = zufall(7);
    const bau = (nachts: number) =>
      Array.from({ length: 120 }, (_, i) => [10, 15, 19, 22].flatMap((h) => [0, 20].map((m) => partie(am(i, h, m), z() < (h === 22 ? nachts : 0.5) ? '1-0' : '0-1')))).flat();
    const d = spielzeiten(bau(0.25));
    expect(d.uhrzeit.filter((x) => x.auffaellig).map((x) => x.k)).toEqual([21]);
    expect(d.uhrzeit[7].diff).toBeLessThan(-15);
    let falsch = 0;
    for (let i = 0; i < 40; i++) {
      const e = spielzeiten(bau(0.5));
      if ([...e.uhrzeit, ...e.tag].some((x) => x.auffaellig)) falsch++;
    }
    expect(falsch).toBeLessThanOrEqual(5);
  });
  it('rechnet die Gegnerstärke ein', () => {
    // vormittags nur gegen viel Stärkere: weniger Punkte, aber wie erwartet
    const l = Array.from({ length: 100 }, (_, i) => [partie(am(i, 10), i % 11 === 0 ? '1-0' : '0-1', { gegnerElo: 1914 }), partie(am(i, 19), i % 2 ? '1-0' : '0-1', { gegnerElo: 1514 })]).flat();
    const d = spielzeiten(l);
    expect(d.uhrzeit[3].punkte).toBeLessThan(15);
    expect(Math.abs(d.uhrzeit[3].diff!)).toBeLessThan(2);
    expect(d.uhrzeit.some((x) => x.auffaellig)).toBe(false);
  });
});
