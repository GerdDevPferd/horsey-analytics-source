import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from 'chessops/fen';
import { adresse, url } from '../src/lib/adressen';
import { lineKnoten } from '../src/lib/analysis';
import { istLinie, linieAdresse, linieAus } from '../src/lib/stellungsLink';

const zuege = (s: string, start = INITIAL_FEN) => lineKnoten(start, s.split(' ')).slice(1).map((k) => k.u!);

describe('Stellung als Link', () => {
  it('bleibt für immer gleich: verschickte Links müssen weiter stimmen', () => {
    // Bricht dieser Test, ändern sich alte Links. Dann nicht die Erwartung anpassen, sondern die Kodierung zurück.
    const ucis = zuege('e2e4 e7e5 g1f3 b8c6 f1b5 a7a6');
    expect(linieAdresse({ start: INITIAL_FEN, ucis, dreh: false })).toBe('#analysis/line-NINPHG/w');
    expect(linieAus('#analysis/line-NINPHG/w')).toEqual({ start: INITIAL_FEN, ucis, dreh: false });
  });
  it('führt hin und zurück: Rochade, en passant, Umwandlung, Farbe unten', () => {
    const s = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1 g8f6 d2d4 e5d4 e4e5 d7d5 e5d6 d4d3 d6c7 d3c2 c7d8n c2b1q';
    const ucis = zuege(s);
    expect(ucis).toHaveLength(18);
    const a = linieAdresse({ start: INITIAL_FEN, ucis, dreh: true })!;
    expect(istLinie(a)).toBe(true);
    expect(linieAus(a)).toEqual({ start: INITIAL_FEN, ucis, dreh: true });
    expect(a.length).toBeLessThan(40);
    // die Adresszeile lässt den Link, wie er ist
    expect(url(a)).toBe(a);
    expect(adresse(a)).toBe(a);
  });
  it('nimmt andere Anfangsstellungen, auch mit über 63 möglichen Zügen', () => {
    // 218 mögliche Züge
    const start = 'R6R/3Q4/1Q4Q1/4Q3/2Q4Q/Q4Q2/pp1Q4/kBNN1KB1 w - - 0 1';
    for (const u of ['b1a2', 'e5a5', 'd7d8', 'h8a8', 'h8h7', 'h8g8']) {
      const x = { start, ucis: lineKnoten(start, [u]).slice(1).map((k) => k.u!), dreh: false };
      expect(linieAus(linieAdresse(x)!)).toEqual(x);
    }
    expect(linieAdresse({ start, ucis: ['h8h7'], dreh: false })).toMatch(/line-___?./);
    expect(linieAus(linieAdresse({ start, ucis: [], dreh: false })!)).toEqual({ start, ucis: [], dreh: false });
  });
  it('zeigt bei beschädigten Links nichts statt einer falschen Stellung', () => {
    const a = linieAdresse({ start: INITIAL_FEN, ucis: zuege('e2e4 e7e5 g1f3'), dreh: false })!;
    for (const x of [a.slice(0, -1), a.slice(0, -2), a.slice(0, -3), a + 'x', '#analysis/line-9/w', '#analysis/line-_/w', '#analysis/line-A/9.9/w', '#analysis/line-A%20/w', '#analysis']) expect(linieAus(x), x).toBeNull();
    expect(linieAdresse({ start: INITIAL_FEN, ucis: ['e2e5'], dreh: false })).toBeNull();
  });
});
