// Leon 25.12.: Ein Monat, bei dem Chess.com mit einem Fehler antwortet, fehlte still.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { fetchAccountChesscom } from '../src/lib/derive';
import { fetchChesscom } from '../src/lib/games';

const partie = (i: number, monat: number) => ({
  url: 'https://www.chess.com/game/live/' + monat + i,
  rules: 'chess',
  time_class: 'blitz',
  end_time: Date.UTC(2026, monat - 1, 10) / 1000 + i,
  white: { username: 'Ich', result: 'win' },
  black: { username: 'er', result: 'resigned' },
  pgn: '[Event "x"]\n[Result "1-0"]\n\n1. e4 e5 1-0',
});
/** Antworten je Monat der Reihe nach; die letzte bleibt */
function chesscom(antworten: Record<string, number[]>, jeMonat = 3) {
  const rufe: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/archives')) return Response.json({ archives: Object.keys(antworten).map((m) => `https://api.chess.com/pub/player/ich/games/2026/${m}`) });
    const m = url.slice(-2);
    rufe.push(m);
    const l = antworten[m];
    const status = l.length > 1 ? l.shift()! : l[0];
    if (!status) throw new TypeError('Failed to fetch');
    return status === 200 ? Response.json({ games: Array.from({ length: jeMonat }, (_, i) => partie(i, +m)) }) : new Response('', { status });
  });
  return rufe;
}
const laden = async (anzahl = 1000) => {
  const p = fetchAccountChesscom('Ich', { anzahl, tempi: ['blitz'], von: '', bis: '' }, new AbortController().signal, () => {}, async () => {});
  p.catch(() => {});
  await vi.runAllTimersAsync();
  return p;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Chess.com: Monate, die nicht sofort kommen', () => {
  it('fragt nach 429 und nach einem Abbruch noch einmal', async () => {
    chesscom({ '01': [200], '02': [429, 0, 200], '03': [200] });
    const a = await laden();
    expect(a.spiele.length).toBe(9);
    expect(a.fehlend).toBeUndefined();
    expect(a.begrenzt).toBe(false);
  });
  it('nennt einen Monat, der gar nicht kommt, und lädt die anderen', async () => {
    chesscom({ '01': [200], '02': [429], '03': [200] });
    const a = await laden();
    expect(a.spiele.length).toBe(6);
    expect(a.fehlend).toEqual(['2026-02']);
  });
  it('meldet einen Fehler, wenn kein Monat kommt', async () => {
    chesscom({ '01': [503], '02': [0] });
    await expect(laden()).rejects.toThrow('2026-01');
  });
  it('hört bei der Grenze auf und sagt es', async () => {
    const rufe = chesscom({ '01': [200], '02': [200], '03': [200] });
    const a = await laden(4);
    expect(a.spiele.length).toBe(4);
    expect(a.begrenzt).toBe(true);
    expect(rufe).toEqual(['03', '02']);
  });
  const check = async (von: number, bis?: number) => {
    const da: number[] = [];
    const p = fetchChesscom('Ich', von, (g) => da.push(new Date(g.zeit_ms).getUTCMonth() + 1), undefined, bis);
    p.catch(() => {});
    await vi.runAllTimersAsync();
    return { da, p };
  };
  it('Partien-Check: übergibt, was da ist, und meldet den fehlenden Monat', async () => {
    chesscom({ '01': [200], '02': [429], '03': [200] });
    const { da, p } = await check(Date.UTC(2026, 0, 1));
    await expect(p).rejects.toMatchObject({ monate: ['2026-02'] });
    expect(da.length).toBe(6);
  });
  it('Partien-Check: lädt einen älteren Abschnitt nach', async () => {
    const rufe = chesscom({ '01': [200], '02': [200], '03': [200], '04': [200] });
    const { da, p } = await check(Date.UTC(2026, 1, 1), Date.UTC(2026, 2, 10) + 1000);
    await p;
    expect(da).toEqual([3, 3, 2, 2, 2]);
    expect(rufe).not.toContain('04');
  });
});
