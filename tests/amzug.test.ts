// Buchleser: Seite am Zug und Blickrichtung eines Diagramms
import { describe, expect, it } from 'vitest';
import { amZugFinden, hinweise, untenFinden, volleFen, zeichenFinden, zifferSicht, type Textstueck } from '../src/lib/amZug';
import type { Grau } from '../src/lib/brettSuche';

const HOCH = 0.06;
/** Zeilen über (y < 0) oder unter (y > 1) dem Brett */
const zeile = (str: string, y: number, x = 0): Textstueck => ({ str, x, y, w: str.length * 0.025, h: HOCH });
const ENGLISCH = 'rnbqkb1r/pp1ppppp/5n2/2p5/2PP4/8/PP2PPPP/RNBQKBNR';
const zug = (fen: string, ...t: Textstueck[]) => amZugFinden(fen, t, 1, null);

describe('Seite am Zug aus dem Text', () => {
  const FEN = '6k1/5ppp/8/8/8/8/5PPP/3R2K1';
  it.each([
    ['White to move', 'w'],
    ['Black to play and draw', 'b'],
    ['White to make his 32nd move.', 'w'],
    ['Weiß am Zug gewinnt.', 'w'],
    ['Schwarz am Zug', 'b'],
    ["After White's 15th move", 'b'],
    ['Weiß setzt in 2 Zügen matt', 'w'],
  ])('%s', (text, soll) => expect(zug(FEN, zeile(text, 1.1))).toEqual({ zug: soll, sicher: true }));
  it('eine andere Stellung im Fließtext zählt nicht', () => {
    expect(zug(FEN, zeile('(mit Schwarz am Zug!)', -0.1)).sicher).toBe(false);
    expect(zug(FEN, zeile('Die Stellung ist gewonnen, auch Weiß am Zug hätte hier nichts Besseres', 1.1)).sicher).toBe(false);
  });
  it('beide Seiten genannt: unsicher', () => expect(zug(FEN, zeile('A) Weiß am Zug', 1.1), zeile('B) Schwarz am Zug', 1.2)).sicher).toBe(false));
  it('ohne Hinweis: unsicher', () => expect(zug(FEN)).toEqual({ zug: null, sicher: false }));
});

describe('Seite am Zug aus den Zügen', () => {
  it('letzter Zug darüber', () => expect(zug(ENGLISCH, zeile('1.d4 Nf6 2.c4 c5', -0.1))).toEqual({ zug: 'w', sicher: true }));
  it('Figurensymbole und Nummer mit Punkten', () => expect(zug(ENGLISCH, zeile('2.c4 c5', -0.1), zeile('3.♘f3', 1.1))).toEqual({ zug: 'w', sicher: true }));
  it('nächster Zug darunter', () => {
    const vor = 'rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR';
    expect(zug(vor, zeile('2...c5 greift das Zentrum an', 1.1))).toEqual({ zug: 'b', sicher: true });
    expect(zug(vor, zeile('2. ... c5', 1.1))).toEqual({ zug: 'b', sicher: true });
  });
  it('unmöglicher Zug zählt nicht', () => expect(zug(ENGLISCH, zeile('3.Qh8', 1.1)).zug).toBe(null));
  it('nur erwähnter Zug: Vermutung, aber unsicher', () => expect(zug(ENGLISCH, zeile('Auch gut wäre hier 3.Sf3', 1.1))).toEqual({ zug: 'w', sicher: false }));
  it('Alternative zum letzten Zug stört nicht', () => expect(zug(ENGLISCH, zeile('1.d4 Nf6 2.c4 c5', -0.1), zeile('Statt 2...e6 greift', 1.1))).toEqual({ zug: 'w', sicher: true }));
});

describe('Regeln', () => {
  it('wer im Schach steht, ist am Zug', () => expect(zug('4k3/8/8/8/8/8/4R3/4K3')).toEqual({ zug: 'b', sicher: true }));
  it('Schach gegen Zeichen: nachfragen', () => expect(amZugFinden('4k3/8/8/8/8/8/4R3/4K3', [], 1, 'w').sicher).toBe(false));
  it('Zeichen schlägt erwähnte Züge', () => expect(amZugFinden(ENGLISCH, [zeile('Besser war 3...e6', 1.1)], 1, 'w')).toEqual({ zug: 'w', sicher: true }));
  it('Rochaderechte nach Ausgangsfeldern', () => {
    expect(volleFen('r3k2r/8/8/8/8/8/8/R3K1R1', 'w')).toBe('r3k2r/8/8/8/8/8/8/R3K1R1 w Qkq - 0 1');
    expect(volleFen('6k1/8/8/8/8/8/8/R3K2R', 'b')).toBe('6k1/8/8/8/8/8/8/R3K2R b KQ - 0 1');
  });
  it('Hinweise nennen ihre Herkunft', () => expect(hinweise(ENGLISCH, [zeile('2.c4 c5', -0.1), zeile('3.d5', 1.1)], 1, null).map((x) => x.art)).toEqual(['davor', 'danach']));
});

describe('Zeichen und Ziffern im Bild', () => {
  const W = 400;
  const brett = { x: 100, y: 100, w: 200, h: 200 };
  function bild(...malen: ((x: number, y: number) => boolean)[]): Grau {
    const g = new Float32Array(W * W).fill(0.95);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (malen.some((f) => f(x, y))) g[y * W + x] = 0.05;
    return { g, W, H: W };
  }
  const kreis = (cx: number, cy: number, r: number, dick = r) => (x: number, y: number) => Math.hypot(x - cx, y - cy) <= r && Math.hypot(x - cx, y - cy) > r - dick;
  const quadrat = (x0: number, y0: number, a: number, dick = a) => (x: number, y: number) =>
    x >= x0 && x < x0 + a && y >= y0 && y < y0 + a && (x < x0 + dick || x >= x0 + a - dick || y < y0 + dick || y >= y0 + a - dick);
  const dreieck = (x0: number, y0: number, a: number) => (x: number, y: number) => y >= y0 && y < y0 + a && Math.abs(x - x0 - a / 2) <= (a - (y - y0)) / 2;
  it.each([
    ['Kreis hohl', kreis(130, 80, 7.5, 1.6), 'w'],
    ['Kreis voll', kreis(130, 80, 7.5), 'b'],
    ['Quadrat hohl daneben', quadrat(75, 285, 12, 1), 'w'],
    ['Quadrat voll daneben', quadrat(310, 285, 12), 'b'],
    ['Dreieck voll', dreieck(280, 75, 14), 'b'],
  ])('%s', (_, form, soll) => expect(zeichenFinden(bild(form), brett)).toBe(soll));
  it('O in O-O ist kein Zeichen', () => expect(zeichenFinden(bild(kreis(130, 80, 7.5, 1.6), (x, y) => y > 78 && y < 82 && x > 139 && x < 146), brett)).toBe(null));
  it('Zeichen unter dem Brett gehört zum nächsten Diagramm', () => expect(zeichenFinden(bild(kreis(130, 325, 7)), brett)).toBe(null));
  it('Reihenziffern', () => {
    // 1 = schmaler Strich, alle anderen breiter
    const ziffer = (eins: number) => (x: number, y: number) => {
      const r = Math.floor((y - 100) / 25);
      const dy = (y - 100) % 25;
      return r >= 0 && r < 8 && dy >= 8 && dy < 18 && x >= 85 && x < 85 + (r === eins ? 2 : 6);
    };
    expect(zifferSicht(bild(ziffer(7)), brett)).toBe('w');
    expect(zifferSicht(bild(ziffer(0)), brett)).toBe('b');
    expect(zifferSicht(bild(), brett)).toBe(null);
  });
});

describe('Blickrichtung', () => {
  const UM = [...ENGLISCH].reverse().join('');
  it('aus der Stellung', () => {
    expect(untenFinden(ENGLISCH, [], 1, null)).toBe('w');
    expect(untenFinden(UM, [], 1, null)).toBe('b');
  });
  it('Ziffern und Beschriftung gehen vor', () => {
    expect(untenFinden(UM, [], 1, 'w')).toBe('w');
    const ende = '8/8/4k3/8/8/4K3/4P3/8';
    expect(untenFinden(ende, [], 1, null)).toBe('w');
    expect(untenFinden(ende, [zeile('WHITE.', -0.05, 0.4), zeile('BLACK.', 1.08, 0.4)], 1, null)).toBe('b');
  });
});
