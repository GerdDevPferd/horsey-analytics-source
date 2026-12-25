import { describe, expect, it } from 'vitest';
import * as P from '../src/lib/pferd';

type Pt = [number, number];
const kurve = ([a, b, c, d]: Pt[], t: number): Pt => [0, 1].map((i) => (1 - t) ** 3 * a[i] + 3 * (1 - t) ** 2 * t * b[i] + 3 * (1 - t) * t * t * c[i] + t ** 3 * d[i]) as Pt;
/** größter Knick (Grad) zwischen zwei Nachbarstücken des Rückens */
function knick(r: Pt[]) {
  const p = Array.from({ length: 41 }, (_, i) => kurve(r, i / 40));
  const w = p.slice(1).map((q, i) => Math.atan2(q[1] - p[i][1], q[0] - p[i][0]));
  return Math.max(...w.slice(1).map((x, i) => Math.abs(Math.atan2(Math.sin(x - w[i]), Math.cos(x - w[i]))) * 57.3));
}

describe('Pferd', () => {
  it('steht in Ruhe genau wie das Logo', () => {
    const b = P.zeichne(90);
    // 50 94 → -16 0, 82 94 → 16 0, Ohr 70 4 → 4 -90, Auge 44 31 → -22 -63
    expect(b.d).toMatch(/^M-16\.00 0\.00L16\.00 0\.00C20\.00 -30\.00 18\.00 -60\.00 4\.00 -90\.00L/);
    expect(b.auge.x).toBeCloseTo(-22);
    expect(b.auge.y).toBeCloseTo(-63);
  });

  it('der Rücken hat in keiner Bewegung eine Ecke (Leon 25.12.)', () => {
    const bew: [string, (t: number) => P.Haltung, number][] = [
      ['sprung', (t) => P.sprung(t, 0, 100), 1.9],
      ['grasen', P.grasen, 4.6],
      ['trab', P.trab, 3],
      ['schauen', P.schauen, 3],
      ['haengt', P.haengt, 5.2],
      ['schauen, Kopf gesenkt', () => ({ richtung: -1, hals: 0.36, nick: 0.12 }), 0.1],
    ];
    for (const [name, f, d] of bew)
      for (let t = 0; t <= d; t += 0.02) {
        const z = f(t);
        if (Math.abs(z.richtung ?? 1) < 0.3) continue; // dreht sich gerade, fast von vorn
        expect(knick(P.zeichne(90, z).ruecken), `${name} bei ${t.toFixed(2)} s`).toBeLessThan(9);
      }
  });

  it('endet still: Endhaltung bleibt, Sprung ist verschwunden', () => {
    expect(P.sprung(P.DAUER.sprung, 0, 50).sprung).toBeLessThan(-1);
    expect(P.zeichne(90, P.grasen(P.DAUER.grasen)).d).toBe(P.zeichne(90).d);
    expect(P.schauen(P.DAUER.schauen).richtung).toBe(-1);
  });

  it('liest den Fortschritt aus dem Text', () => {
    expect(P.anteilAus('Stockfish: 5/20 Partien · noch ca. 3 min')).toBe(0.25);
    expect(P.anteilAus('Stockfish: Stellung 5 von 20 …')).toBe(0.25);
    expect(P.anteilAus('50 of up to 200 games loaded …')).toBe(0.25);
    expect(P.anteilAus('50 von bis zu 200 Partien geladen …')).toBe(0.25);
    expect(P.anteilAus('120 Partien geladen …')).toBeNull();
    expect(P.anteilAus('Lade neue Partien von Lichess …')).toBeNull();
  });
});
