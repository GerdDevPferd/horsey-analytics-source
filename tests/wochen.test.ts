// Spielvolumen: die Wochen richten sich nach dem gewählten Zeitraum
import { describe, expect, it } from 'vitest';
import { wochenImZeitraum } from '../src/lib/lc';

const jetzt = new Date(2026, 11, 30, 12);
const tag = (ts: number) => new Date(ts).toLocaleDateString('sv');
describe('wochenImZeitraum', () => {
  it('ohne Zeitraum die letzten 52 Wochen', () => {
    const w = wochenImZeitraum('', '', 'montag', jetzt);
    expect([w.length, tag(w.at(-1)!.ts)]).toEqual([52, '2026-12-28']);
  });
  it('vom ersten bis zum letzten Monat, die angefangene Woche zählt mit', () => {
    const w = wochenImZeitraum('2026-06', '2026-07', 'montag', jetzt);
    expect([tag(w[0].ts), tag(w.at(-1)!.ts), w.length]).toEqual(['2026-06-01', '2026-07-27', 9]);
    expect(tag(wochenImZeitraum('2026-07', '', 'montag', jetzt)[0].ts)).toBe('2026-06-29');
  });
  it('höchstens 52 Wochen, ein Ende in der Zukunft zählt nicht', () => {
    const w = wochenImZeitraum('2020-01', '2027-05', 'montag', jetzt);
    expect([w.length, tag(w.at(-1)!.ts)]).toEqual([52, '2026-12-28']);
  });
});
