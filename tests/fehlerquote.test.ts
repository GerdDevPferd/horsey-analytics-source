import { describe, expect, it, vi } from 'vitest';
import { antwortenBewerten, quoteVon } from '../src/lib/fehlerquote';
import type { ExplorerResult } from '../src/lib/explorer.svelte';

vi.mock('../src/lib/options.svelte', () => ({ opt: {} }));
vi.mock('../src/lib/lichess.svelte', () => ({ lichess: {}, lichessBereit: Promise.resolve() }));

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SCHWARZ = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const db = (...z: [string, number][]) => {
  const n = z.reduce((s, [, x]) => s + x, 0);
  return { white: n, draws: 0, black: 0, moves: z.map(([uci, x]) => ({ uci, san: uci, white: x, draws: 0, black: 0 })) } as ExplorerResult;
};
const erg = (byMove: Record<string, number>, best: string) => ({ cp: byMove[best], best, byMove, lines: [] });

describe('Fehlerquote je Zug', () => {
  it('zählt die Partien mit klar schlechteren Antworten', async () => {
    const q = await quoteVon(START, db(['e2e4', 700], ['f2f3', 200], ['g2g4', 100]), async () => ({ best: 30, je: { e2e4: 30, f2f3: -90, g2g4: -200 } }));
    expect(q).toMatchObject({ n: 1000, zug: 'f3' });
    expect(q!.q).toBeCloseTo(0.3);
    expect(q!.anteil).toBeCloseTo(0.2);
  });
  it('rechnet für Schwarz am Zug mit umgekehrtem Vorzeichen', async () => {
    const q = await quoteVon(SCHWARZ, db(['e7e5', 800], ['g7g5', 200]), async () => ({ best: 30, je: { e7e5: 30, g7g5: 200 } }));
    expect(q!.q).toBeCloseTo(0.2);
  });
  it('sagt bei wenigen Partien nichts', async () => {
    expect(await quoteVon(START, db(['e2e4', 60]), async () => ({ best: 30, je: { e2e4: 30 } }))).toBeNull();
  });
  it('mischt fertige und eigene Werte nicht: der Verlust zählt innerhalb einer Rechnung', async () => {
    // Stockfish sieht alles 40 cp besser als Lichess; f3 ist trotzdem genau 120 cp schlechter als e4
    const rechnen = vi.fn(async () => erg({ e2e4: 70, f2f3: -50 }, 'e2e4'));
    const w = await antwortenBewerten(START, ['e2e4', 'f2f3'], erg({ e2e4: 30, d2d4: 28 }, 'e2e4'), rechnen);
    expect(w).toMatchObject({ best: 30, je: { e2e4: 30, f2f3: -90 } });
    expect(rechnen).toHaveBeenCalledTimes(1);
  });
  it('hat Lichess alle Antworten, rechnet Stockfish nicht', async () => {
    const rechnen = vi.fn();
    expect((await antwortenBewerten(START, ['e2e4'], erg({ e2e4: 30 }, 'e2e4'), rechnen))!.best).toBe(30);
    expect(rechnen).not.toHaveBeenCalled();
  });
});
