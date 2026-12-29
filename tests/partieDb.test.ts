import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { kompakt, lineKnoten, ohneTote, START, type Knoten } from '../src/lib/analysis';
import { nachspielen } from '../src/lib/durcharbeiten';
import type { GameEntry } from '../src/lib/games';
import * as PD from '../src/lib/partieDb';
import { auswerten, ohneBesten } from '../src/lib/review';
import { search, type TacticsData } from '../src/lib/tactics';

const partie = (x: Partial<GameEntry> = {}): GameEntry => ({ id: 'p', link: '', zeit_ms: 0, farbe: 'white', gegner: 'x', ergebnis: '0-1', tempo: 'Blitz', plattform: 'lichess', moves: 'f3 e5 g4 Qh4#', ...x });

describe('Datenbank der eigenen Partien', () => {
  it('findet die Partie aus Adresse und Link wieder', () => {
    expect(PD.ausAdresse(PD.partieAdresse('cc-12', 7))).toEqual({ id: 'cc-12', ply: 7 });
    expect(PD.ausAdresse('#analysis/partie-AbCd1234')).toEqual({ id: 'AbCd1234' });
    for (const a of ['#analysis', '#analysis/partien', '#games/game-x', '#analysis/game-%E0']) expect(PD.ausAdresse(a)).toBeNull();
    expect(PD.idAusLink('https://lichess.org/AbCd1234/black#12')).toBe('AbCd1234');
    expect(PD.idAusLink('https://lichess.org/AbCd1234wxyz')).toBe('AbCd1234');
    expect(PD.idAusLink('https://www.chess.com/game/live/123456')).toBe('cc-123456');
    expect(PD.idAusLink(undefined)).toBeNull();
  });
  it('hält die gespielten Züge vorn, auch wenn Varianten dazukommen', () => {
    const { uci } = nachspielen('e4 e5 Nf3');
    const N = lineKnoten(START, uci);
    N[1]!.k.unshift(N.push({ f: '', u: 'c7c5', p: 1, k: [] }) - 1); // ältere Analyse: Variante steht vorn
    expect(PD.partieKnoten(N, uci)).toEqual([0, 1, 2, 3]);
    const fest = new Set([0, 1, 2, 3]);
    expect(PD.vorderster([2, 4, 5], 2, fest)).toBe(1); // Variante höchstens hinter die Partie
    expect(PD.vorderster([4, 2], 1, fest)).toBe(0); // die Partie selbst darf ganz nach vorn
    expect(PD.vorderster([4, 5], 1, fest)).toBe(0); // innerhalb einer Variante frei
  });
  it('macht aus fertigen Werten ein Review und verlangt nur an Fehlern beste Züge', () => {
    const g = partie({ evals_lokal: { 1: 0, 2: 0, 3: -10000 } });
    const { uci } = nachspielen(g.moves);
    const N = lineKnoten(START, uci);
    const r = PD.reviewAus(g, N)!;
    expect(r.sek).toBe(0);
    expect(r.cp[4]).toBe(-10000); // Matt steht auf dem Brett
    expect(auswerten(N, r).vollstaendig).toBe(true);
    expect(ohneBesten(N, r)).toEqual([2, 3]);
    expect(PD.reviewAus(partie({ evals_lokal: { 1: 0 } }), N)).toBeUndefined();
    expect(PD.reviewAus(g, lineKnoten(START, uci.slice(0, 2)))).toBeUndefined();
  });
  it('filtert und sortiert', () => {
    const a = partie({ id: 'a', farbe: 'black', gegnerElo: 1500, zeit_ms: 1, opening: 'Italienisch: Pianissimo' });
    const b = partie({ id: 'b', gegnerElo: 1700, zeit_ms: 2 });
    const f = (x: Partial<PD.PartieFilter>, labels: string[] | null = null, notiz = false) => [a, b].filter((g) => PD.passt(g, { ...PD.FILTER_LEER, ...x }, labels, notiz, 10)).map((g) => g.id);
    expect(f({})).toEqual(['a', 'b']);
    expect(f({ ergebnis: 'S' })).toEqual(['a']);
    expect(f({ eroeffnung: 'Italienisch' })).toEqual(['a']);
    expect(f({ nur: 'notiz' })).toEqual([]);
    expect(f({ nur: 'fazit' }, [])).toEqual(['a', 'b']);
    expect(f({ label: 'l1' }, ['l1'])).toEqual(['a', 'b']);
    expect(PD.sortieren([a, b], 'elo', true).map((g) => g.id)).toEqual(['b', 'a']);
    expect(PD.sortieren([a, b], 'tempo', false).map((g) => g.id)).toEqual(['b', 'a']);
  });
  it('lässt die Taktik-Suche eine Partie nur einmal durchrechnen', async () => {
    let einzeln = 0;
    let ganz = 0;
    const deps = {
      ev: async () => (einzeln++, { cp: 0, best: 'e2e4' }) as never,
      bewerten: async (g: GameEntry) => (ganz++, { ...g, evals: Array(8).fill(0) }),
      aborted: () => false,
      progress: () => {},
      save: async () => {},
    };
    const d: TacticsData = { partien: {}, aufgaben: {}, geloescht: {} as never };
    await search([partie({ id: 'neu', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6' }), partie({ id: 'fertig', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6', evals: Array(8).fill(0) })], d, deps);
    expect([ganz, einzeln]).toEqual([1, 0]);
    expect(Object.keys(d.partien).sort()).toEqual(['fertig', 'neu']);
  });
});

describe('Verweise auf gelöschte Züge', () => {
  it('verschwinden beim Laden und beim Verdichten', () => {
    const N = lineKnoten(START, ['e2e4', 'e7e5']) as (Knoten | null)[];
    N[1]!.k.push(3); // gelöscht, Nummer blieb stehen
    N[3] = null;
    expect(kompakt(N, 1).knoten[1].k).toEqual([2]);
    N[0]!.k.push(undefined as never, null as never); // so kam es nach dem Speichern an
    const x = ohneTote({ knoten: N });
    expect(x.knoten[0]!.k).toEqual([1]);
    expect(x.knoten[1]!.k).toEqual([2]);
  });
});
