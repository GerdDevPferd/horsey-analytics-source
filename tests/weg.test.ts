// Gemerkte Wege der Partien und die schnellen Rechnungen dazu müssen dasselbe liefern wie chessops
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { SquareSet } from 'chessops/squareSet';
import { epd, fromFen } from '../src/lib/stellung';
import { wegDer } from '../src/lib/weg';
import { phaseVon } from '../src/lib/phase';
import { checkGame, type GameEntry, type RepIndex } from '../src/lib/games';
import { applyGames, type Card, type TrainerData } from '../src/lib/trainer';

const alt = (p: Position) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');
/** zufällige Partie mit festem Startwert */
function partie(saat: number, n = 160): string {
  let s = saat;
  const zufall = (m: number) => ((s = (s * 1103515245 + 12345) & 0x7fffffff), (s >> 8) % m);
  const pos = Chess.default();
  const sans: string[] = [];
  while (sans.length < n && !pos.isEnd()) {
    const l = [...pos.allDests()].flatMap(([from, z]) => [...z].map((to) => ({ from, to, promotion: pos.board.pawn.has(from) && (to < 8 || to > 55) ? ('queen' as const) : undefined })));
    const m = l[zufall(l.length)];
    sans.push(makeSan(pos, m));
    pos.play(normalizeMove(pos, m));
  }
  return sans.join(' ');
}
const partien = [...Array.from({ length: 40 }, (_, i) => partie(i + 1)), 'e4 a6 e5 d5 exd6 exd6 Nf3 Nf6 Be2 Be7 O-O O-O', 'e4 a6 e5 f5 Qh5+ g6'];

describe('Weg einer Partie', () => {
  it('Stellungen und Züge wie chessops, auch in Etappen gelesen', () => {
    for (const moves of partien) {
      const g = { moves };
      const pos = Chess.default();
      const sans = moves.split(' ');
      sans.forEach((san, i) => {
        expect(epd(pos)).toBe(alt(pos));
        const m = parseSan(pos, san)!;
        if (i % 7 === 0) wegDer(g, i);
        const w = wegDer(g, i + 1);
        expect([w.epds[i], w.roh[i], w.ucis[i]]).toEqual([alt(pos), makeUci(m), makeUci(normalizeMove(pos, m))]);
        pos.play(m);
      });
      expect(wegDer(g, 999).epds.length).toBe(sans.length + 1);
    }
  });
  it('hört beim ersten unlesbaren Zug auf und merkt, wenn sich die Zugfolge ändert', () => {
    const g = { moves: 'e4 e5 Kd5 Nf3' };
    expect(wegDer(g, 10).ucis).toEqual(['e2e4', 'e7e5']);
    g.moves = 'd4';
    expect(wegDer(g, 10).ucis).toEqual(['d2d4']);
  });
  it('Phase: verzahnte Steine wie Feld für Feld gezählt', () => {
    const wert = (y: number, w: number, s: number) =>
      (({ 10: 9 - y, 20: y > 2 ? y : 0, 30: y > 1 ? 2 + y : 0, 40: y > 1 ? 2 + y : 0, 1: 1 + y, 11: 5 + Math.abs(4 - y), 21: 3 + y, 31: 4 + y, 2: y < 6 ? 8 - y : 0, 12: 11 - y, 22: 7, 3: y < 7 ? 10 - y : 0, 4: y < 7 ? 10 - y : 0, 13: 12 - y }) as Record<number, number>)[10 * w + s] ?? 0;
    for (const moves of partien) {
      const pos = Chess.default();
      for (const san of moves.split(' ')) {
        pos.play(parseSan(pos, san)!);
        const b = pos.board;
        const figuren = b.occupied.diff(b.pawn).diff(b.king).size();
        let summe = 0;
        for (let y = 0; y < 7; y++)
          for (let x = 0; x < 7; x++) {
            const f = SquareSet.fromSquare(8 * y + x).with(8 * y + x + 1).with(8 * y + x + 8).with(8 * y + x + 9);
            summe += wert(y + 1, b.white.intersect(f).size(), b.black.intersect(f).size());
          }
        const licht = b.white.intersect(SquareSet.fromRank(0)).size() < 4 || b.black.intersect(SquareSet.fromRank(7)).size() < 4;
        expect(phaseVon(b)).toBe(figuren <= 6 ? 'endspiel' : figuren <= 10 || licht || summe > 150 ? 'mittelspiel' : 'eroeffnung');
      }
    }
  });
});

describe('Abgleich mit dem Repertoire', () => {
  const start = epd(Chess.default());
  const nach = (moves: string) => wegDer({ moves }, 99).epds.at(-1)!;
  const idx: RepIndex = { white: new Map([[start, new Set(['e2e4', 'd2d4'])], [nach('e4'), new Set(['e7e5'])], [nach('e4 e5'), new Set(['g1f3'])], [nach('e4 e5 Nf3'), new Set()]]), black: new Map() };
  const g = (moves: string, farbe = 'white') => checkGame({ moves, farbe } as GameEntry, idx);
  it('kennt Ende, Neuerung, Abweichung und fremde Farbe', () => {
    expect(g('e4 e5 Nf3 Nc6')).toEqual({ status: 'ende', halbzuege: 3, epd: nach('e4 e5 Nf3'), linie: 'e4 e5 Nf3' });
    expect(g('e4 e5')).toMatchObject({ status: 'ende', halbzuege: 2 });
    expect(g('e4 c5')).toMatchObject({ status: 'neuerung', halbzuege: 1, gespielt: 'c5', erwartet: ['e5'], linie: 'e4' });
    expect(g('c4')).toMatchObject({ status: 'abweichung', halbzuege: 0, gespielt: 'c4', erwartet: ['d4', 'e4'], linie: '' });
    expect(g('e4', 'black')).toEqual({ status: 'nicht_im_rep', halbzuege: 0 });
  });
  it('die Zugliste einer Partie gehört ihr allein', () => {
    const a = g('c4');
    a.erwartet!.push('x');
    expect(g('b3').erwartet).toEqual(['d4', 'e4']);
  });
});

it('viele Partien auf einmal: Lernstand des Tages stimmt am Ende', () => {
  const pos = Chess.default();
  const key = 'white|' + epd(pos);
  const karten = new Map([[key, { key, farbe: 'white', start: makeFen(pos.toSetup()), weg: [], loesung: ['e2e4'], kom: '', ordnung: 0 } as unknown as Card]]);
  const d = { karten: { andere: { intervall: 30, ease: 2.5 } }, tag: { datum: '', neu: 0, richtig: 0, falsch: 0 } } as unknown as TrainerData;
  const n = applyGames(d, karten, Array.from({ length: 5 }, (_, i) => ({ id: 'g' + i, zeit_ms: Date.now() - (9 - i) * 864e5, farbe: 'white' as const, moves: 'd4', link: '', check: { status: 'abweichung', halbzuege: 0 } })));
  expect(n).toBeGreaterThan(0);
  expect(Object.values(d.stand_tage as Record<string, unknown>)).toEqual([{ e: 2, es: 1, t: 0, ts: 0 }]);
  expect(fromFen(epd(pos)).turn).toBe('white');
});
