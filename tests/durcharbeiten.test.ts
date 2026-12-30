import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/lib/db', () => {
  const m = new Map();
  return { get: async (k: string) => m.get(k), set: async (k: string, v: unknown) => void m.set(k, v), aendern: async (k: string, f: (x: unknown) => unknown) => void m.set(k, f(structuredClone(m.get(k)))) };
});
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { abweichungRichtig, bewertet, faelleDerPartie, hatRepertoire, nachspielen, werteDerPartie } from '../src/lib/durcharbeiten';
import { lineKnoten, START } from '../src/lib/analysis';
import { bewerten, type ReviewDaten } from '../src/lib/review';
import { vorbereiten, wahl, type Fall, type Vorbereitet } from '../src/lib/blunder';
import { aufgabenHolen, taktikenWaehlen } from '../src/lib/durchAufgaben';
import { loadTactics, taktikAendern, TK_DEFAULTS, type Aufgabe } from '../src/lib/tactics';
import { loadEndgames } from '../src/lib/endgames';
import { wahlSaetze } from '../src/lib/wahlText';
import { mitWerten, type GameEntry } from '../src/lib/games';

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
  const v = (werte: Record<string, number>, x: Partial<Vorbereitet> = {}): Vorbereitet => ({ v: 3, best: 'd2d3', werte, ...x });
  const falle = { u: 'f3e5', p: 0.2, quelle: 'maia' as const, antwort: 'c6e5' };
  const auch = { u: 'a2a3', antwort: null };

  it('stellt guten Zug, Partiezug und Falle zur Wahl, auch einmal den zweitbesten', () => {
    const x = v({ d2d3: 50, e1h1: -150, f3e5: -200, b1c3: 45 }, { falsch: [falle], auchGut: 'b1c3' });
    expect([...wahl(fall(6), x, () => 0.9)!.optionen].sort()).toEqual(['d2d3', 'e1h1', 'f3e5']);
    expect(wahl(fall(6), x, () => 0.9)!.richtig).toBe('d2d3');
    expect(wahl(fall(6), x, () => 0.1)!.richtig).toBe('b1c3');
  });
  it('hat immer drei Züge zur Wahl, ob der Partiezug gut war oder nicht', () => {
    const w = { d2d3: 50, e1h1: 45, f3e5: -200, a2a3: -400 };
    expect(wahl(fall(6), v(w, { falsch: [falle, auch] }))).toMatchObject({ richtig: 'e1h1' });
    expect(wahl(fall(6), v(w, { falsch: [falle, auch] }))!.optionen).toHaveLength(3);
    expect(wahl(fall(6), v({ ...w, e1h1: -300 }, { falsch: [falle, auch] }))!.optionen).toHaveLength(3);
    // zu wenige Züge oder keine Falle neben dem guten Partiezug: keine Aufgabe
    expect(wahl(fall(6), v(w, { falsch: [falle] }))).toBeNull();
    expect(wahl(fall(6), v(w, { falsch: [auch, { ...auch, u: 'h2h3' }] }))).toBeNull();
    expect(wahl(fall(6), v({ ...w, e1h1: -300 }))).toBeNull();
  });
  it('erklärt jeden falschen Zug zur Wahl, nicht nur den ersten', () => {
    const x = v({ d2d3: 50, e1h1: 45, f3e5: -200, a2a3: -400 }, { falsch: [falle, { ...falle, u: 'a2a3', antwort: 'f6e4' }] });
    const text = wahlSaetze(fall(6), x, wahl(fall(6), x)!).join(' ');
    expect(text).toMatch(/xe5/);
    expect(text).toMatch(/a3 \(/);
  });
  it('rechnet Bewertungen für Schwarz aus dessen Sicht', () => {
    const f = fall(7, partie({ farbe: 'black' })); // gespielt Sxe4
    expect(wahl(f, { v: 3, best: 'f8c5', werte: { f8c5: -50, f6e4: 200, a7a6: 300 }, falsch: [{ u: 'a7a6', antwort: null }] })!.richtig).toBe('f8c5');
  });
  const cp: Record<string, number> = { d2d3: 50, e1h1: -150, f3e5: -200, b1c3: 45, a2a3: -400 };
  const ev = async (_: string, __: number, moves?: string[]) => (moves ? { best: moves[0], cp: 0, byMove: Object.fromEntries(moves.map((u) => [u, cp[u] ?? 40])) } : { best: 'd2d3', cp: 50, byMove: {} });
  const menschen = (l: [string, number][]) => async () => l.map(([u, p]) => ({ u, p, quelle: 'maia' as const }));
  it('füllt ohne Maia mit einem anderen falschen Zug auf und holt Fallen später nach', async () => {
    const f = fall(6);
    const ohne = await vorbereiten(f, ev);
    expect(ohne.v).toBeUndefined();
    expect(ohne.falsch).toHaveLength(1);
    expect(ohne.falsch![0].quelle).toBeUndefined();
    expect(wahl(f, ohne)!.optionen).toHaveLength(3);
    const x = await vorbereiten(f, ev, menschen([['e1h1', 0.4], ['b1c3', 0.3], ['f3e5', 0.2], ['a2a3', 0.01]]));
    expect(x).toMatchObject({ v: 3, auchGut: 'b1c3', falsch: [{ u: 'f3e5', p: 0.2 }] });
    expect(x.werte).not.toHaveProperty('a2a3');
  });
  it('ergänzt neben einem guten Partiezug mit nur einer Falle einen zweiten falschen Zug', async () => {
    const f = fall(6, partie({ id: 'gut' }));
    const gut: typeof ev = async (a, b, moves) => {
      const r = await ev(a, b, moves);
      if (moves?.includes('e1h1')) r.byMove.e1h1 = 48;
      return r;
    };
    const x = await vorbereiten(f, gut, menschen([['e1h1', 0.4], ['f3e5', 0.2], ['a2a3', 0.01]]));
    expect(x.falsch!.map((y) => [y.u, !!y.quelle])).toEqual([['f3e5', true], ['a2a3', false]]);
    expect(wahl(f, x)).toMatchObject({ richtig: 'e1h1' });
  });
});

describe('Taktiken und Endspiele der Partie', () => {
  const matt2 = { partie: 'p', art: 'verpasst', farbe: 'white', matt: true, wert0: 1000, fen: '2r3k1/5ppp/8/nn6/8/8/4RPPP/4R1K1 w - - 0 1', loesung: ['e2e8', 'c8e8', 'e1e8'] };
  const auf = (id: string, halbzug: number, x = {}) => ({ ...matt2, id, halbzug, ...x }) as unknown as Aufgabe;
  it('zeigt alle Taktiken der Partie der Reihe nach, aber keine doppelten Einzüger', () => {
    const einzug = { fen: '6k1/5ppp/8/nn6/8/8/4RPPP/4R1K1 w - - 0 1', loesung: ['e2e8'] };
    const l = [auf('c', 30), auf('a', 10), auf('b', 20, einzug), auf('d', 40, einzug), auf('x', 5, { partie: 'andere' }), auf('g', 50, { art: 'gegner' })];
    const d = { partien: {}, aufgaben: Object.fromEntries(l.map((a) => [a.id, a])), geloescht: {} };
    const ids = (s = TK_DEFAULTS) => taktikenWaehlen(d, s, 'p', new Set([10, 20])).map((a) => a.id);
    expect(ids()).toEqual(['a', 'c', 'd', 'g']);
    expect(ids({ ...TK_DEFAULTS, arten: ['gegner'] })).toEqual(['g']);
  });
  it('nimmt die Werte der Review nur, wenn keiner fehlt', () => {
    expect(mitWerten(partie({ moves: 'e4 e5', evals_lokal: { 1: 5, 2: 6 } })).evals).toEqual([5, 6]);
    expect(mitWerten(partie({ moves: 'e4 e5 Nf3', evals_lokal: { 1: 5 } })).evals).toBeUndefined();
  });
  it('sucht jede Partie nur einmal, behält Fremdes und speichert bei Abbruch nichts', async () => {
    const lokal = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, 0]));
    let n = 0;
    const ev = async () => (n++, { cp: 0, best: null, byMove: {}, lines: [] }) as never;
    await taktikAendern((d) => void Object.assign(d, { partien: { andere: 1 }, aufgaben: { x: auf('x', 5, { partie: 'andere' }) } }));
    expect(await aufgabenHolen(partie({ evals_lokal: lokal }), new Set(), ev, () => true)).toBeNull();
    expect((await loadTactics()).partien).toEqual({ andere: 1 });
    expect(await aufgabenHolen(partie({ evals_lokal: lokal }), new Set(), ev, () => false)).toEqual({ taktik: [], endspiel: [], neu: true });
    expect(Object.keys((await loadTactics()).partien).sort()).toEqual(['andere', 'p']);
    expect((await loadTactics()).aufgaben.x).toBeTruthy();
    expect('p' in (await loadEndgames()).partien).toBe(true);
    expect((await aufgabenHolen(partie({ evals_lokal: lokal }), new Set(), ev, () => false))!.neu).toBe(false);
    expect(n).toBe(0); // alle Werte kamen aus der Review
  });
});
