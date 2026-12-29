import { beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, unknown>();
vi.mock('../src/lib/db', () => ({ get: async (k: string) => kv.get(k), set: async (k: string, v: unknown) => void kv.set(k, v) }));
vi.mock('../src/lib/options.svelte', () => ({ opt: { sf_cloud: true, threads: 0 } }));
vi.mock('../src/lib/beispiel', () => ({ istBeispiel: false }));
vi.mock('../src/lib/log.svelte', () => ({ log: () => {} }));

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// Weiß kann kurz rochieren
const ROCHADE = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
let anfragen: string[] = [];
let antwort: () => { status: number; json?: unknown };
beforeEach(() => {
  vi.resetModules();
  kv.clear();
  anfragen = [];
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('fetch', async (u: string) => {
    anfragen.push(u);
    const a = antwort();
    return { status: a.status, ok: a.status === 200, json: async () => a.json };
  });
});
const pvs = (...m: [string, number][]) => m.map(([moves, cp]) => ({ moves, cp }));
const laden = () => import('../src/lib/cloud');

describe('fertige Bewertungen von Lichess', () => {
  it('Rochade kommt in beiden Schreibweisen richtig an', async () => {
    antwort = () => ({ status: 200, json: { depth: 40, pvs: pvs(['e1h1 f6e4 f1e1', 20], ['d2d3 f8c5', 15]) } });
    const C = await laden();
    const l = await C.cloudLinien(ROCHADE, 2);
    expect(l?.[0].pv.slice(0, 3)).toEqual(['e1g1', 'f6e4', 'f1e1']);
    const b = await C.cloudBewertung(ROCHADE, 2);
    expect(b).toMatchObject({ cp: 20, best: 'e1h1', byMove: { e1h1: 20, d2d3: 15 } });
  });

  it('fragt jede Stellung nur einmal, auch eine unbekannte', async () => {
    antwort = () => ({ status: 404 });
    const C = await laden();
    expect(await C.cloudBewertung(START)).toBeNull();
    expect(await C.cloudBewertung(START)).toBeNull();
    expect(anfragen).toHaveLength(1);
  });

  it('nimmt flache Bewertungen und zu wenige Linien nicht für Berechnungen', async () => {
    antwort = () => ({ status: 200, json: { depth: 15, pvs: pvs(['e2e4', 20]) } });
    let C = await laden();
    expect(await C.cloudBewertung(START)).toBeNull();
    vi.resetModules();
    kv.clear();
    antwort = () => ({ status: 200, json: { depth: 40, pvs: pvs(['e2e4', 20]) } });
    C = await laden();
    expect(await C.cloudBewertung(START, 3)).toBeNull();
    expect((await C.cloudBewertung(START, 1))?.best).toBe('e2e4');
  });

  it('mit vorgegebenen Zügen nur, wenn alle bewertet sind', async () => {
    antwort = () => ({ status: 200, json: { depth: 40, pvs: pvs(['e2e4', 20], ['d2d4', 18]) } });
    const C = await laden();
    expect((await C.cloudBewertung(START, 1, ['d2d4']))?.byMove).toEqual({ d2d4: 18 });
    expect(await C.cloudBewertung(START, 1, ['d2d4', 'a2a4'])).toBeNull();
  });

  it('nach einer Bremse oder einem Netzfehler rechnet Stockfish, ohne zu warten', async () => {
    for (const status of [429, 500]) {
      vi.resetModules();
      kv.clear();
      anfragen = [];
      antwort = () => ({ status });
      const C = await laden();
      const eigene = vi.fn(async () => ({ cp: 1, best: 'a2a3', byMove: {}, lines: [] }));
      const ev = C.mitCloud(eigene);
      expect((await ev(START, 300)).cp).toBe(1);
      expect((await ev(ROCHADE, 300)).cp).toBe(1);
      expect(anfragen).toHaveLength(1);
      expect(eigene).toHaveBeenCalledTimes(2);
    }
  });

  it('hängt Lichess, rechnet Stockfish trotzdem', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    const C = await laden();
    expect(await C.cloudBewertung(START)).toBeNull();
  });

  it('fragt nicht spät in der Partie und nicht bei wenigen Figuren', async () => {
    const C = await laden();
    expect(C.lohnt(START)).toBe(true);
    expect(C.lohnt(START.replace(' 1', ' 35'))).toBe(false);
    expect(C.lohnt('8/8/4k3/8/8/4K3/4P3/8 w - - 0 1')).toBe(false);
  });
});
