import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { abweichungRichtig, bewertet, faelleDerPartie, hatRepertoire, nachspielen, werteDerPartie } from '../src/lib/durcharbeiten';
import { lineKnoten, START } from '../src/lib/analysis';
import { bewerten, type ReviewDaten } from '../src/lib/review';
import type { GameEntry } from '../src/lib/games';

const partie = (x: Partial<GameEntry> = {}): GameEntry => ({ id: 'p', link: '', zeit_ms: 0, farbe: 'white', gegner: 'x', ergebnis: '0-1', tempo: 'Blitz', plattform: 'chesscom', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 O-O Nxe4 Re1 Nd6 Bb3 Be7', ...x });
const cps = (l: number[]): ReviewDaten => ({ sek: 1, cp: Object.fromEntries(l.map((x, i) => [i, x])) });

describe('Partie durcharbeiten', () => {
  it('schreibt Review-Werte je Halbzug an die Partie, auch nach der Rochade, und kappt Matt', () => {
    const g = partie();
    const { uci } = nachspielen(g.moves);
    const w = werteDerPartie(g, lineKnoten(START, uci), cps([20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 9998]));
    expect(Object.keys(w)).toHaveLength(12);
    expect(w[1]).toBe(21);
    expect(w[12]).toBe(1000);
  });
  it('hört auf, wo die Hauptlinie des Bretts nicht mehr die Partie ist', () => {
    const g = partie();
    const { uci } = nachspielen(g.moves);
    const N = lineKnoten(START, [...uci.slice(0, 4), 'f1b5']);
    expect(Object.keys(werteDerPartie(g, N, cps([0, 1, 2, 3, 4, 5])))).toEqual(['1', '2', '3', '4']);
    expect(werteDerPartie(g, lineKnoten('8/8/8/8/8/k7/8/K6R w - - 0 1', []), cps([0]))).toEqual({});
  });
  it('trennt Blunder und kleinere Fehler, auch bei Partien ohne Lichess-Analyse', () => {
    const lokal = Object.fromEntries([20, 20, 20, 20, 20, 20, -120, -120, -500, -500, -500, -500].map((x, i) => [i + 1, x]));
    const g = partie({ evals_lokal: lokal });
    expect(bewertet(g, 12)).toBe(true);
    expect(bewertet(partie({ evals_lokal: { 1: 0, 5: 0 } }), 12)).toBe(false);
    const f = faelleDerPartie(g);
    expect(f.besser.map((x) => x.ply)).toEqual([6]);
    expect(f.blunder.map((x) => x.ply)).toEqual([8]);
  });
  it('wertet den geratenen Abweichungspunkt', () => {
    expect(abweichungRichtig({ status: 'abweichung', halbzuege: 4 }, 4)).toBe(true);
    expect(abweichungRichtig({ status: 'neuerung', halbzuege: 5 }, 4)).toBe(false);
    expect(abweichungRichtig({ status: 'neuerung', halbzuege: 5 }, null)).toBe(false);
    expect(abweichungRichtig({ status: 'ende', halbzuege: 8 }, null)).toBe(true);
    expect(hatRepertoire(partie({ check: { status: 'nicht_im_rep', halbzuege: 0 } }))).toBe(false);
    expect(hatRepertoire(partie({ check: { status: 'abweichung', halbzuege: 0 } }))).toBe(true);
  });
  it('bewertet nur offene Stellungen und lässt sich unterbrechen', async () => {
    const N = lineKnoten(START, nachspielen('f3 e5 g4 Qh4#').uci);
    let n = 0;
    const ev = async () => (n++, { cp: 5, best: n === 6 ? null : 'a2a3', lines: [{ cp: 5 }, { cp: 1 }] });
    let d: ReviewDaten | undefined;
    expect(await bewerten(N, undefined, 1, ev, () => n >= 2, (x) => (d = x))).toBe(false);
    expect(await bewerten(N, d, 1, ev, () => false, (x) => (d = x))).toBe(true);
    expect(n).toBe(6);
    expect(d!.cp[4]).toBe(-10000);
  });
});
