// Auswertung › Zeit: Rechnung und das Nachholen der Uhrzeiten
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import * as ZN from '../src/lib/zeitnutzung';
import { fetchChesscomUhren, fetchExtras, type GameEntry } from '../src/lib/games';
import { openPlies } from '../src/lib/batch.svelte';
import { eintragZusammen } from '../src/lib/abgleich';

const partie = (x: Partial<GameEntry> = {}): GameEntry => ({ id: 'a', link: '', zeit_ms: Date.UTC(2026, 10, 5), farbe: 'white', gegner: 'x', ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5 Nf3 Nc6 Bb5 a6', tc: '100+2', uhr: [100, 100, 90, 95, 60, 90], ...x });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Zeitnutzung', () => {
  it('vergleicht die Restzeit aus deiner Sicht', () => {
    expect(ZN.uhrNach(partie(), 3)).toEqual({ ich: 60, er: 90 });
    expect(ZN.uhrNach(partie({ farbe: 'black' }), 3)).toEqual({ ich: 90, er: 60 });
    expect(ZN.uhrNach(partie(), 4)).toBeNull();
    const k = ZN.restzeit(Array.from({ length: 6 }, () => partie()));
    expect(k).toHaveLength(3);
    expect(k[2]).toMatchObject({ zug: 3, n: 6, ich: 60, er: 90, ichP: 60, erP: 90 });
  });
  it('zählt Fernschach und Partien ohne Uhr nicht', () => {
    expect([partie(), partie({ tc: '-' }), partie({ uhr: null }), partie({ tc: '1/86400' }), partie({ tc: '600' })].map(ZN.hatUhr)).toEqual([true, false, false, false, true]);
  });
  it('rechnet Punkte nach Uhrstand', () => {
    const knapp = { uhr: [100, 100, 90, 95, 50, 90] };
    const l = [partie(knapp), partie({ ...knapp, ergebnis: '0-1' }), partie({ ...knapp, farbe: 'black' }), partie({ uhr: [100, 100, 90, 95, 80, 90], ergebnis: '1/2-1/2' })];
    expect(ZN.punkteNachUhr(l, 3)).toEqual([{ stand: 'weniger', n: 2, punkte: 50 }, { stand: 'gleich', n: 1, punkte: 50 }, { stand: 'mehr', n: 1, punkte: 0 }]);
  });
  it('findet Denkpausen erst nach dem Repertoire und nicht beim eigenen Abweichen', () => {
    const c = (halbzuege: number, status: 'ende' | 'abweichung') => ({ check: { halbzuege, status } as GameEntry['check'] });
    // 3.Lb5: 90 → 60 mit 2 s Zugabe = 32 s
    expect(ZN.pausen([partie(c(4, 'ende'))])).toMatchObject([{ ply: 4, san: 'Bb5', sek: 32, anteil: 32, verlust: null }]);
    expect(ZN.pausen([partie(c(4, 'abweichung'))])).toEqual([]);
    expect(ZN.pausen([partie(c(5, 'ende'))])).toEqual([]);
    expect(ZN.pausen([partie({ ...c(4, 'ende'), evals: [0, 0, 0, 0, -300, -300] })])[0].verlust).toBeGreaterThan(15);
  });
  it('weist die Zeit im Repertoire getrennt aus', () => {
    const g = partie({ check: { halbzuege: 4, status: 'ende' } });
    expect(ZN.zeitTeile([g, partie()])).toEqual([
      { teil: 'rep', n: 1, ich: 12, er: 7, ichPartie: 12, erPartie: 7 },
      { teil: 'danach', n: 1, ich: 32, er: 7, ichPartie: 32, erPartie: 7 },
    ]);
    expect(ZN.pausen([g], 'rep')).toMatchObject([{ ply: 2, sek: 12 }]);
    expect(ZN.pausen([partie()], 'rep')).toEqual([]);
  });
  it('listet Niederlagen auf Zeit in besserer Stellung, auch mit Schwarz, und lässt die Schlussstellung bewerten', () => {
    const v = { ergebnis: '0-1', aufZeit: true };
    const l = [partie({ ...v, id: 'gut', evals_lokal: { 6: 400 } }), partie({ ...v, id: 'schlecht', evals_lokal: { 6: -400 } }), partie({ ...v, id: 'offen' }), partie({ id: 's', aufZeit: true, ergebnis: '1-0', farbe: 'black', evals_lokal: { 6: -400 } }), partie({ aufZeit: true })];
    const z = ZN.zeitenden(l);
    expect(z.besser.map((x) => x.g.id)).toEqual(['gut', 's']);
    expect([z.gewonnen, z.verloren, z.offen]).toEqual([1, 4, 1]);
    expect(openPlies(l[2])).toEqual([6]);
    expect(openPlies(l[0])).toEqual([]);
    expect(openPlies(partie())).toEqual([]);
  });
  it('nimmt beim Abgleich zweier Geräte die vorhandenen Uhrzeiten', () => {
    const [ohne, mit] = [partie(), partie({ aufZeit: true })];
    delete ohne.uhr;
    const [neu] = eintragZusammen('games', { partien: { a: ohne } }, { partien: { a: mit } });
    expect((neu as { partien: Record<string, GameEntry> }).partien.a).toMatchObject({ uhr: mit.uhr, aufZeit: true });
  });
});

describe('Uhrzeiten nachholen', () => {
  const alt = (x: Partial<GameEntry>) => {
    const g = partie(x);
    delete g.uhr;
    return g;
  };
  it('Lichess: Hundertstel werden Sekunden, Fehlendes wird nicht noch einmal gefragt', async () => {
    vi.stubGlobal('fetch', async (u: string) => {
      expect(u).toContain('clocks=true');
      return new Response(JSON.stringify({ id: 'a', status: 'outoftime', winner: 'black', clock: { initial: 180, increment: 2 }, clocks: [18003, 17950] }) + '\n');
    });
    const l = [alt({ id: 'a' }), alt({ id: 'weg' })];
    await fetchExtras(l, '');
    expect(l[0]).toMatchObject({ uhr: [180, 180], aufZeit: true, tc: '180+2' });
    expect(l[1].uhr).toBeNull();
  });
  it('Chess.com: nur die nötigen Monate; bei einem Fehler bleibt der Rest offen', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const rufe: string[] = [];
    let status = 200;
    vi.stubGlobal('fetch', async (u: string) => {
      rufe.push(u.slice(-7));
      if (status !== 200) return new Response('', { status });
      return Response.json({ games: [{ url: 'https://www.chess.com/game/live/7', white: { result: 'timeout' }, black: { result: 'win' }, pgn: '[Result "0-1"]\n\n1. e4 {[%clk 0:02:59.9]} 1... e5 {[%clk 0:03:00]} 0-1' }] });
    });
    const l = [alt({ id: 'cc-7', plattform: 'chesscom', zeit_ms: Date.UTC(2026, 10, 15) })];
    status = 403;
    await fetchChesscomUhren('Ich', l);
    expect(l[0].uhr).toBeUndefined();
    status = 200;
    await fetchChesscomUhren('Ich', l);
    expect(l[0]).toMatchObject({ uhr: [180, 180], aufZeit: true });
    expect(rufe).toEqual(['2026/11', '2026/11']);
  });
});
