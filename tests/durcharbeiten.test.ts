import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/lib/db', () => {
  const m = new Map();
  return { get: async (k: string) => m.get(k), set: async (k: string, v: unknown) => void m.set(k, v) };
});
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { abweichungRichtig, bewertet, faelleDerPartie, hatRepertoire, nachspielen, werteDerPartie } from '../src/lib/durcharbeiten';
import { lineKnoten, START } from '../src/lib/analysis';
import { bewerten, type ReviewDaten } from '../src/lib/review';
import { vorbereiten, wahl, type Fall, type Vorbereitet } from '../src/lib/blunder';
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

describe('Besserer Zug mit Fallen', () => {
  const fall = (ply: number, g = partie()): Fall => {
    const v = nachspielen(g.moves);
    return { id: g.id + ':' + ply, partie: g, ply, uci: v.uci, san: v.san, fens: v.fens, vor: 50, nach: 30 };
  };
  // Stellung nach 1.e4 e5 2.Sf3 Sc6 3.Lc4 Sf6, gespielt 0-0 (e1h1)
  const v = (werte: Record<string, number>, x: Partial<Vorbereitet> = {}): Vorbereitet => ({ v: 2, best: 'd2d3', werte, ...x });
  const falle = { u: 'f3e5', p: 0.2, quelle: 'maia' as const, antwort: 'c6e5' };

  it('stellt guten Zug, Partiezug und Falle zur Wahl, auch einmal den zweitbesten', () => {
    const x = v({ d2d3: 50, e1h1: -150, f3e5: -200, b1c3: 45 }, { falle, auchGut: 'b1c3' });
    expect([...wahl(fall(6), x, () => 0.9)!.optionen].sort()).toEqual(['d2d3', 'e1h1', 'f3e5']);
    expect(wahl(fall(6), x, () => 0.9)!.richtig).toBe('d2d3');
    expect(wahl(fall(6), x, () => 0.1)!.richtig).toBe('b1c3');
  });
  it('war der Partiezug gut, ist er die richtige Antwort; ohne Falle keine Aufgabe', () => {
    const w = { d2d3: 50, e1h1: 45, f3e5: -200 };
    expect(wahl(fall(6), v(w, { falle }))).toMatchObject({ richtig: 'e1h1' });
    expect(wahl(fall(6), v({ ...w, a2a3: -400 }, { falle, falle2: 'a2a3' }))!.optionen).toHaveLength(3);
    expect(wahl(fall(6), v(w))).toBeNull();
  });
  it('rechnet Bewertungen für Schwarz aus dessen Sicht', () => {
    const f = fall(7, partie({ farbe: 'black' })); // gespielt Sxe4
    expect(wahl(f, { v: 2, best: 'f8c5', werte: { f8c5: -50, f6e4: 200 } })!.richtig).toBe('f8c5');
  });
  it('sucht Falle und zweiten guten Zug unter den Zügen, die Menschen spielen, und ergänzt alte Einträge', async () => {
    const cp: Record<string, number> = { d2d3: 50, e1h1: -150, f3e5: -200, b1c3: 45, a2a3: -400 };
    const ev = async (_: string, __: number, moves?: string[]) => (moves ? { best: moves[0], cp: 0, byMove: Object.fromEntries(moves.map((u) => [u, cp[u]])) } : { best: 'd2d3', cp: 50, byMove: {} });
    const f = fall(6);
    expect((await vorbereiten(f, ev)).falle).toBeUndefined();
    const m = async () => [{ u: 'e1h1', p: 0.4 }, { u: 'b1c3', p: 0.3 }, { u: 'f3e5', p: 0.2 }, { u: 'a2a3', p: 0.01 }].map((x) => ({ ...x, quelle: 'maia' as const }));
    const x = await vorbereiten(f, ev, m);
    expect(x).toMatchObject({ v: 2, auchGut: 'b1c3', falle: { u: 'f3e5', p: 0.2 } });
    expect(x.werte).not.toHaveProperty('a2a3');
  });
});
