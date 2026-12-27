import { describe, expect, it, vi } from 'vitest';
import type { GameEntry } from '../src/lib/games';

vi.hoisted(() => {
  // Browser-Teile, die beim Laden der Module gebraucht werden
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
const { nutzenBisher, part1, spanne, winChance } = await import('../src/lib/prognose');

describe('Spanne', () => {
  it('gleiche Werte haben keine Streuung, wenige Partien keine Spanne', () => {
    const l = Array(50).fill(3);
    expect(spanne(50, (nr) => nr.reduce((a, i) => a + l[i], 0) / 50)).toEqual([3, 3]);
    expect(spanne(4, () => 1)).toBeNull();
  });
  it('entspricht ungefähr ±1,96 Standardfehlern und wird mit mehr Partien enger', () => {
    const breite = (n: number) => {
      const [a, b] = spanne(n, (nr) => nr.reduce((s, i) => s + (i % 2), 0) / n)!;
      return b - a;
    };
    expect(breite(100)).toBeGreaterThan(0.15);
    expect(breite(100)).toBeLessThan(0.24);
    expect(breite(1600)).toBeLessThan(breite(100) / 3);
  });
});

/** 40 Partien mit Weiß, die Hälfte gewonnen; cp = Stockfish am Repertoire-Ende */
const partien = (cp: number, farbe = 'white') =>
  Array.from({ length: 40 }, (_, i) => ({
    id: `${farbe}${i}`,
    farbe,
    tempo: 'Blitz',
    ergebnis: i % 2 ? '1-0' : '0-1',
    check: { status: 'ende', halbzuege: 10 },
    evals: Array(20).fill(cp),
  })) as unknown as GameEntry[];
const enden = (l: GameEntry[], wert: number) => Object.fromEntries(l.map((g) => [g.id, wert]));

describe('Nutzen bisher', () => {
  it('Ausbeute am Repertoire-Ende gegen die Ausbeute des Ratingbereichs in der Grundstellung', () => {
    const l = partien(50);
    const r = nutzenBisher(part1(l, enden(l, 56)), 0.52);
    const alle = r.rows[0];
    expect(r.mitDb).toBe(true);
    expect([alle.n, alle.nDb]).toEqual([40, 40]);
    expect(alle.pkt).toBeCloseTo(4);
    // 50 % Punkte statt 46 %: 400·log10(…) ≈ 28 Elo
    expect(alle.elo).toBeCloseTo(27.9, 0);
    expect(alle.spanne![0]).toBeLessThanOrEqual(alle.elo);
    expect(alle.spanne![1]).toBeGreaterThanOrEqual(alle.elo);
  });
  it('mit Schwarz zählt die Ausbeute von Schwarz', () => {
    const l = partien(0, 'black');
    expect(nutzenBisher(part1(l, enden(l, 48)), 0.52).rows[0].pkt).toBeCloseTo(0);
  });
  it('ohne Datenbank zählt Stockfish gegen die Grundstellung', () => {
    const r = nutzenBisher(part1(partien(120)));
    expect(r.mitDb).toBe(false);
    expect(r.rows[0].nDb).toBe(0);
    expect(r.rows[0].pkt).toBeCloseTo(winChance(120, true) - winChance(20, true));
  });
  it('Partien ohne Datenbank-Wert zählen gemischt über Stockfish', () => {
    const l = partien(20);
    const r = nutzenBisher(part1(l, enden(l.slice(0, 20), 56)), 0.52).rows[0];
    expect([r.n, r.nDb]).toEqual([40, 20]);
    expect(r.pkt).toBeCloseTo(2);
  });
});

describe('Prognose rechnen', async () => {
  const { compute, emptyData, Aborted } = await import('../src/lib/prognose');
  const G = await import('../src/lib/games');
  const { parsePgn } = await import('chessops/pgn');
  const { Chess } = await import('chessops/chess');
  const { parseFen } = await import('chessops/fen');
  const { makeUci } = await import('chessops/util');
  const idx = G.buildIndex([{ color: 'white', games: parsePgn('1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 (2... Nf6 3. Nxe5) 3. Bb5 *') }] as never);
  const ZUEGE = ['e4 e5 Bc4 Nf6 d3', 'e4 e5 Nf3 Nc6 Bc4 Bc5', 'e4 c5 Nc3 Nc6', 'e4 c5 Nf3 d6 Bc4 Nf6', 'e4 e5 Nf3 Nf6 d3 d6', 'd4 d5 c4', 'e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Bc4 Nc6 d3', 'e4 c5 Nf3 d6 d4 cxd4', 'e4 e5 Nc3 Nf6'];
  const spiele = () =>
    ZUEGE.map((moves, i) => {
      const g = { id: 'p' + i, farbe: 'white', zeit_ms: i, moves, ergebnis: '1-0', tempo: 'Blitz' } as unknown as GameEntry;
      g.check = G.checkGame(g, idx);
      return g;
    });
  const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);
  const zuege = (fen: string) => {
    const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    return [...p.allDests()].flatMap(([from, z]) => [...z].map((to) => makeUci({ from, to })));
  };
  /** Stockfish und Datenbank nachgebaut; warte(n) bestimmt, wie lange die n-te Antwort braucht */
  function attrappe(warte: (n: number) => number) {
    const z = { sf: [] as string[], db: [] as string[], beide: 0 };
    let sfAn = 0;
    let dbAn = 0;
    const ruhe = (n: number) => new Promise((r) => setTimeout(r, warte(n)));
    return {
      z,
      deps: {
        mitDb: true,
        async evalOnce(fen: string, _ms: number, moves?: string[]) {
          z.sf.push(fen + (moves ?? []).join());
          sfAn++;
          if (dbAn) z.beide++;
          await ruhe(z.sf.length);
          sfAn--;
          const l = moves ?? zuege(fen);
          return { cp: (hash(fen) % 200) - 100, best: l[0], byMove: Object.fromEntries(l.map((u) => [u, (hash(fen + u) % 200) - 100])) } as never;
        },
        async fetchStat(fen: string) {
          z.db.push(fen);
          dbAn++;
          if (sfAn) z.beide++;
          await ruhe(z.db.length + 3);
          dbAn--;
          const l = zuege(fen).slice(0, 4);
          return { summe: 4000, zuege: l.map((u) => [u, 400 + (hash(fen + u) % 200), 100, 400]) } as never;
        },
        progress() {},
        aborted: () => false,
        save: async () => {},
      },
    };
  }
  it('das Ergebnis hängt nicht davon ab, welche Antwort zuerst kommt', async () => {
    const a = attrappe(() => 0);
    const b = attrappe((n) => (n * 7) % 5);
    const [x, y] = [await compute(spiele(), idx, emptyData('f'), a.deps), await compute(spiele(), idx, emptyData('f'), b.deps)];
    expect(Object.keys(x.spiele!).length).toBeGreaterThan(4);
    expect(y.spiele).toEqual(x.spiele);
    expect(y.ende).toEqual(x.ende);
  });
  it('fragt keine Stellung doppelt und nutzt Stockfish und Datenbank gleichzeitig', async () => {
    const a = attrappe((n) => n % 3);
    await compute(spiele(), idx, emptyData('f'), a.deps);
    expect(new Set(a.z.sf).size).toBe(a.z.sf.length);
    expect(new Set(a.z.db).size).toBe(a.z.db.length);
    expect(a.z.beide).toBeGreaterThan(5);
  });
  it('Abbrechen und Fehler beenden beide Teile', async () => {
    const a = attrappe(() => 1);
    await expect(compute(spiele(), idx, emptyData('f'), { ...a.deps, aborted: () => a.z.sf.length > 5 })).rejects.toBeInstanceOf(Aborted);
    const b = attrappe(() => 1);
    await expect(compute(spiele(), idx, emptyData('f'), { ...b.deps, fetchStat: async () => Promise.reject(new Error('Lichess: 500')) })).rejects.toThrow('Lichess: 500');
    const n = b.z.sf.length;
    await new Promise((r) => setTimeout(r, 50));
    expect(b.z.sf.length).toBe(n);
  });
});

describe('Grundlage eines Laufs', async () => {
  const { keyText } = await import('../src/lib/batch.svelte');
  it('folgt der Sprache der Ansicht, nicht der beim Rechnen', () => {
    expect(keyText('blitz,rapid|1600,1800')).toBe('Lichess, Blitz, Schnellschach; Elo 1600, 1800');
    expect(keyText('blitz,rapid|1600,1800', true)).toBe('Lichess, Blitz, Rapid; Elo 1600, 1800');
    expect(keyText('blitz|1600|2024-01|', true)).toBe('Lichess, Blitz; Elo 1600; 2024-01 to today');
  });
});
