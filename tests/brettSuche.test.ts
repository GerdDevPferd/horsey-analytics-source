import { describe, expect, it } from 'vitest';
import { bretterFinden, felderBild, FELD, type Grau } from '../src/lib/brettSuche';
import { erkennen, lernen } from '../src/lib/diagramm';

/** Seite mit Textzeilen und Brettern zeichnen */
function seite(W: number, H: number, bretter: { x: number; y: number; k: number; art: 'grau' | 'schraffur'; blass?: number }[]): Grau {
  const g = new Float32Array(W * H).fill(1);
  let z = 7;
  const zufall = () => (z = (z * 48271) % 2147483647) / 2147483647;
  for (let y = 20; y < H - 20; y += 16)
    for (let x = 20; x < W - 20; ) {
      const b = 2 + Math.floor(zufall() * 5);
      const an = zufall() < 0.6;
      if (an) for (let j = 0; j < 9; j++) for (let i = 0; i < b && x + i < W; i++) g[(y + j) * W + x + i] = 0.1;
      x += b + 1;
    }
  for (const { x, y, k, art, blass = 0.35 } of bretter) {
    const n = Math.round(8 * k);
    for (let j = -12; j < n + 12; j++) for (let i = -12; i < n + 12; i++) g[(y + j) * W + x + i] = 1;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const c = Math.floor(i / k);
        const r = Math.floor(j / k);
        if ((r + c) % 2) g[(y + j) * W + x + i] = art === 'grau' ? 1 - blass : (i + j) % 5 < 2 ? 0.1 : 1;
        // ein paar „Figuren“ (dunkle Flecken mitten im Feld)
        if ((r * 5 + c * 3) % 7 === 0 && Math.hypot(i / k - c - 0.5, j / k - r - 0.5) < 0.33) g[(y + j) * W + x + i] = 0;
      }
  }
  return { g, W, H };
}
const nah = (a: number, b: number, d: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(d);

describe('Bretter auf der Buchseite', () => {
  it('findet blasse Bretter ohne Rahmen und schraffierte, sonst nichts', () => {
    const soll = [
      { x: 60, y: 80, k: 20, art: 'grau' as const, blass: 0.12 },
      { x: 330, y: 80, k: 20, art: 'schraffur' as const },
      { x: 60, y: 420, k: 27.5, art: 'schraffur' as const },
    ];
    const b = bretterFinden(seite(620, 800, soll));
    expect(b).toHaveLength(3);
    for (const s of soll) {
      const t = b.find((x) => Math.abs(x.x - s.x) < 10 && Math.abs(x.y - s.y) < 10)!;
      nah(t.x, s.x, 2);
      nah(t.y, s.y, 2);
      nah(t.w, 8 * s.k, 3);
      nah(t.h, 8 * s.k, 3);
    }
  });
  it('nimmt beim Klick das Brett unter dem Punkt, neben einem Brett keins', () => {
    const q = seite(620, 800, [{ x: 60, y: 80, k: 20, art: 'grau' }, { x: 330, y: 80, k: 20, art: 'grau' }]);
    nah(bretterFinden(q, { punkt: { x: 480, y: 90 } })[0].x, 330, 2);
    expect(bretterFinden(q, { punkt: { x: 300, y: 600 } })).toHaveLength(0);
  });
  it('schneidet 64 Felder aus, dunkle und helle an der richtigen Stelle', () => {
    const f = felderBild(seite(300, 300, [{ x: 50, y: 50, k: 25, art: 'grau' }]), { x: 50, y: 50, w: 200, h: 200, schiefX: 0, schiefY: 0 });
    const ecke = (i: number) => f[(i * FELD + 6) * FELD + 6];
    expect(ecke(0)).toBeGreaterThan(0.9); // a8 hell
    expect(ecke(1)).toBeLessThan(0.8); // b8 dunkel
  });
});

describe('Lernen aus Korrekturen', () => {
  const f = felderBild(seite(300, 300, [{ x: 50, y: 50, k: 25, art: 'grau' }]), { x: 50, y: 50, w: 200, h: 200, schiefX: 0, schiefY: 0 });
  it('erkennt eine korrigierte Figur beim nächsten Mal', () => {
    const erg = erkennen(f, {});
    // die Flecken stehen für eine Schrift, die das Netz nicht kennt; hier sollen es Springer sein
    const zeilen = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => ((r * 5 + c * 3) % 7 === 0 ? 'n' : '1')).join('')).join('/');
    const v = lernen(f, zeilen, { ...erg, boardFen: zeilen.replace('n', '1'), unsicher: ['a8'] }, false, {})!;
    const neu = erkennen(f, v).boardFen;
    expect(neu.replace(/\d/g, (d) => '1'.repeat(+d))).toBe(zeilen);
  });
  it('lernt nicht aus einer absichtlich umgebauten Stellung', () => {
    const erg = { boardFen: '8/8/8/8/8/8/8/8', unsicher: [], kopf: false };
    expect(lernen(f, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR', erg, false, {})).toBeNull();
    expect(lernen(f, '8/8/8/8/8/8/8/8', erg, false, {})).toBeNull();
  });
});
