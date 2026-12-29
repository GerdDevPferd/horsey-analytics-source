import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { bilanz, eroeffnungen, gegenDich, haeufigeGegner, monate, partieUrl, tempi, wertungen } from '../src/lib/spieler';
import { accountAusPgn, type DGame } from '../src/lib/derive';
import type { GameEntry } from '../src/lib/games';

const tag = (j: number, m: number, d = 10) => Date.UTC(j, m - 1, d, 12) / 1000;
const spiel = (w: boolean, zuege: string, e: number | null, x: Partial<DGame> = {}): DGame => ({ w, z: zuege.split(' '), e, t: tag(2026, 12), ...x });
// 1. e4 c5, 1. e4 c5 2. Nf3
const TAB = {
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': 'Sicilian Defense',
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -': 'Sicilian Defense: Open',
};

describe('Spielerseite', () => {
  it('zählt Partien ohne Ergebnis nicht in die Punkte', () => {
    expect(bilanz([{ e: 1 }, { e: 0.5 }, { e: 0 }, { e: 0 }, { e: null }])).toEqual({ s: 1, r: 1, v: 2, n: 4, p: 38 });
    expect(bilanz([]).p).toBeNull();
  });
  it('fasst Varianten zur Familie zusammen und nennt Unbekanntes nach den ersten Zügen', () => {
    const l = eroeffnungen([spiel(false, 'e2e4 c7c5', 1), spiel(false, 'e2e4 c7c5 g1f3', 0), spiel(false, 'a2a3 a7a6', 1), spiel(true, 'e2e4 c7c5', 1)], false, TAB);
    expect(l.map((x) => [x.name, x.partien, x.p, x.weg.join(' ')])).toEqual([['Sicilian Defense', 2, 50, 'e2e4 c7c5'], ['1. a3 a6', 1, 100, 'a2a3 a7a6']]);
  });
  it('häufige Gegner ab zwei Partien, Groß- und Kleinschreibung egal', () => {
    const l = haeufigeGegner([spiel(true, 'e2e4', 1, { g: 'Anna' }), spiel(true, 'e2e4', 0, { g: 'anna' }), spiel(true, 'e2e4', 0, { g: 'Bo' }), spiel(true, 'e2e4', 0)]);
    expect(l.map((x) => [x.name, x.partien, x.p])).toEqual([['Anna', 2, 50]]);
  });
  it('Monate lückenlos, Wertung aus der letzten Partie des Monats', () => {
    const gs = [spiel(true, 'e2e4', 1, { t: tag(2026, 12, 20), r: 1520, c: 'blitz' }), spiel(true, 'e2e4', 1, { t: tag(2026, 12, 1), r: 1500, c: 'blitz' }), spiel(true, 'e2e4', 1, { t: tag(2026, 10), r: 1600, c: 'rapid' })];
    const m = monate(gs);
    expect(m.map((x) => x.n)).toEqual([1, 0, 2]);
    expect(m[2].wertung).toEqual({ blitz: 1520 });
    expect(wertungen(gs)).toEqual([{ c: 'blitz', r: 1520 }, { c: 'rapid', r: 1600 }]);
    expect(tempi(gs)).toEqual(['blitz', 'rapid']);
    expect(monate(gs, 2)).toHaveLength(2);
  });
  it('findet deine Partien gegen den Spieler nur auf derselben Plattform', () => {
    const g = (id: string, plattform: string, farbe: string, ergebnis: string) => ({ id, plattform, farbe, ergebnis, gegner: 'RIVALIN', zeit_ms: +id }) as unknown as GameEntry;
    const l = gegenDich({ name: 'Rivalin' }, [g('1', 'lichess', 'white', '1-0'), g('2', 'lichess', 'black', '1-0'), g('3', 'chesscom', 'white', '1-0')]);
    expect(l.map((x) => [x.id, x.e])).toEqual([['2', 0], ['1', 1]]);
  });
  it('Links und Angaben aus einer PGN', () => {
    expect(partieUrl({}, spiel(false, 'e2e4', 1, { id: 'abc' }))).toBe('https://lichess.org/abc/black');
    expect(partieUrl({ plattform: 'chesscom' }, spiel(false, 'e2e4', 1, { id: 'live/1' }))).toBe('https://www.chess.com/game/live/1');
    const a = accountAusPgn('[White "Muster"]\n[Black "?"]\n[WhiteElo "1800"]\n[Result "1-0"]\n\n1. e4 e5 1-0\n', 'Muster');
    expect(a.spiele[0]).toMatchObject({ w: true, e: 1, g: '', r: 1800 });
  });
});
