// Prüfung vom 31.12.: Zeitlimit, verständliche Meldungen, Ausfall einer Plattform, Änderungen in derselben Sekunde (Safari)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { fehlerText, holen, istNetzFehler, NetzFehler } from '../src/lib/netz';
import { fetchAccount } from '../src/lib/derive';

const quelle = { anzahl: 1000, tempi: ['blitz'], von: '', bis: '' };
const partie = (i: number) => JSON.stringify({ id: 'p' + i, variant: 'standard', players: { white: { user: { name: 'Ich' } }, black: { user: { name: 'er' } } }, moves: 'e4 e5', winner: 'white', status: 'mate', createdAt: 1 }) + '\n';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
/** Strom, der alle `pause` ms ein Stück schickt und nach `n` Stücken verstummt oder endet */
function strom(n: number, pause: number, ende: boolean) {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      if (i >= n) return ende ? c.close() : new Promise<void>(() => {});
      await new Promise((r) => setTimeout(r, pause));
      c.enqueue(new TextEncoder().encode(partie(i++)));
    },
  });
}

describe('holen', () => {
  it('gibt auf, wenn gar keine Antwort kommt', async () => {
    vi.stubGlobal('fetch', (_: string, o: RequestInit) => new Promise((_ok, nein) => o.signal!.addEventListener('abort', () => nein(o.signal!.reason))));
    const p = holen('https://x', {}, 'Lichess', 1000).catch((e) => e);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await p).toMatchObject({ name: 'NetzFehler', zeit: true, dienst: 'Lichess' });
  });
  it('lässt einen langen, laufenden Strom durch und beendet einen verstummten', async () => {
    vi.stubGlobal('fetch', async () => new Response(strom(5, 800, true)));
    const gut = holen('https://x', {}, 'Lichess', 1000).then((r) => r.text());
    await vi.advanceTimersByTimeAsync(5000);
    expect((await gut).trim().split('\n').length).toBe(5);
    vi.stubGlobal('fetch', async () => new Response(strom(3, 100, false)));
    const still = holen('https://x', {}, 'Lichess', 1000).then((r) => r.text()).catch((e) => e);
    await vi.advanceTimersByTimeAsync(3000);
    expect(istNetzFehler(await still)).toBe(true);
  });
  it('gibt einen Abbruch durch den Nutzer als Abbruch weiter', async () => {
    vi.stubGlobal('fetch', (_: string, o: RequestInit) => new Promise((_ok, nein) => o.signal!.addEventListener('abort', () => nein(o.signal!.reason))));
    const ctl = new AbortController();
    const p = holen('https://x', { signal: ctl.signal }).catch((e) => e);
    ctl.abort();
    expect((await p).name).toBe('AbortError');
  });
  it('wartet auch beim Laden von Partien nicht ewig', async () => {
    vi.stubGlobal('fetch', async () => new Response(strom(60, 1, false)));
    const p = fetchAccount('Ich', quelle, '', new AbortController().signal, () => {}, async () => {}).catch((e) => e);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await p).toBeInstanceOf(NetzFehler);
  });
});

describe('fehlerText', () => {
  it('übersetzt die Texte aller drei Browser', () => {
    for (const m of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'Failed to fetch dynamically imported module: https://x/a.js', 'error loading dynamically imported module: https://x/a.js', 'Importing a module script failed.'])
      expect(fehlerText(new TypeError(m), 'Lichess')).toMatch(/Lichess/);
    expect(fehlerText(new DOMException('signal timed out', 'TimeoutError'))).not.toMatch(/signal/);
  });
  it('lässt andere Fehler stehen', () => {
    expect(fehlerText(new Error('Lichess: 500'))).toBe('Lichess: 500');
    expect(istNetzFehler(new DOMException('The operation was aborted', 'AbortError'))).toBe(false);
  });
});

describe('Dateien mit gleichem Zeitstempel', () => {
  // Safari kennt nur ganze Sekunden: zwei Änderungen tragen denselben Stempel
  const datei = (inhalt: string, zeit: number) => ({
    inhalt,
    async getFile() {
      return new File([this.inhalt], 'Weiß.pgn', { lastModified: zeit });
    },
  });
  it('bemerkt eine fremde Änderung und liest das Repertoire neu', async () => {
    const F = await import('../src/lib/files.svelte');
    const { loadAll } = await import('../src/lib/repertoires');
    const h = datei('[Event "A"]\n\n1. e4 *\n', Math.floor(Date.now() / 1000) * 1000);
    const f = { path: 'Weiß.pgn', name: 'Weiß', handle: h, dirHandle: null } as unknown as (typeof F.folder.files)[number];
    F.folder.files = [f];
    const { stand } = await F.readFile(f);
    const zuege = async () => (await loadAll())[0].games.map((g) => [...g.moves.mainline()].map((n) => n.san).join(' ')).join();
    expect(await zuege()).toBe('e4');
    h.inhalt = '[Event "A"]\n\n1. d4 *\n';
    expect(await zuege()).toBe('d4');
    await expect(F.writeFile(f, 'x', stand)).rejects.toBeInstanceOf(F.ChangedOutside);
  });
});
