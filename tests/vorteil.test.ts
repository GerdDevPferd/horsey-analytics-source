import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => void Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) }));
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import * as V from '../src/lib/vorteil';
import * as GG from '../src/lib/gegner';
import { auslosen, geschaerft } from '../src/lib/maia';
import { eintragZusammen } from '../src/lib/abgleich';
import type { EvalResult } from '../src/lib/engine';
import type { GameEntry } from '../src/lib/games';

const kurve = (...cp: number[]) => cp.map((x, i) => ({ ply: 2 * i, cp: x }));
const pos = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const erg = (best: string, cp: number, byMove: Record<string, number> = {}): EvalResult => ({ best, cp, byMove, lines: [] });

describe('Stellungen finden', () => {
  it('beginnt einen Zug nach Beginn des Vorteils und nennt den Fehler', () => {
    const p = V.phaseFinden(kurve(20, 30, 250, 260, 180, 300, 0, -50))!;
    expect([p.start.ply, p.letzter.ply, p.danach?.ply]).toEqual([6, 10, 12]);
  });
  it('lässt einen einzelnen verpassten Schlag weg', () => {
    expect(V.phaseFinden(kurve(0, 500, 0, 10))).toBeNull();
    expect(V.phaseFinden(kurve(0, 500, 400, 10))).toBeNull();
    expect(V.phaseFinden([])).toBeNull();
    expect(V.phaseFinden(kurve(150, 150, 150, 150))).toBeNull();
  });
  it('nimmt die letzte passende Phase und kennt Vorteile bis zum Schluss', () => {
    expect(V.phaseFinden(kurve(250, 250, 250, 0, 300, 0))!.start.ply).toBe(2);
    expect(V.phaseFinden(kurve(0, 250, 300, 400))!.danach).toBeNull();
  });
  it('geht höchstens 15 Züge vor das Ende der Phase und meidet längst entschiedene Stellungen', () => {
    expect(V.phaseFinden(kurve(...Array(40).fill(300), 0))!.start.ply).toBe(2 * 25);
    expect(V.phaseFinden(kurve(...Array(6).fill(1000), 0))).toBeNull();
  });

  const partie = (farbe: 'white' | 'black', ergebnis: string, evals: number[] | null): GameEntry =>
    ({ id: 'x' + farbe + ergebnis, link: '', zeit_ms: 5, farbe, gegner: 'g', ergebnis, tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3 d6', evals }) as GameEntry;
  it('liest die Lichess-Analyse aus Sicht des Spielers', () => {
    const e = partie('black', '1/2-1/2', [30, -300, -300, -300, -310, -300, -300, -300, 0, 0]);
    // vor den schwarzen Zügen: 30, −300, −310, −300, 0
    expect(V.kurveAus(e).map((x) => x.cp)).toEqual([-30, 300, 310, 300, -0]);
    const a = V.aufgabeAus(e, V.kurveAus(e))!;
    expect(a.fen.split(' ')[1]).toBe('b');
    expect(a).toMatchObject({ halbzug: 5, cp: 310, punkte: 0.5, phase: 'mittelspiel', fehler: { halbzug: 7, san: 'Bc5', vorher: 300 } });
  });
  it('durchsucht nur nicht gewonnene Partien und jede nur einmal', () => {
    const evals = Array(10).fill(300);
    const d: V.VorteilDaten = { partien: {}, aufgaben: {}, geloescht: [] };
    const l = [partie('white', '1-0', evals), partie('white', '0-1', evals), partie('white', '1/2-1/2', null)];
    expect(V.ausAnalysen(l, d)).toBe(1);
    expect(V.ausAnalysen(l, d)).toBe(0);
    expect(V.offene(l, d).ohne.length).toBe(1);
  });
});

describe('Gegner', () => {
  it('schärft: quadriert und normiert', () => {
    expect(geschaerft([{ p: 0.6 }, { p: 0.2 }, { p: 0.2 }]).map((z) => +z.p.toFixed(3))).toEqual([0.818, 0.091, 0.091]);
  });
  it('lost nach Wahrscheinlichkeit aus, auch wenn die Summe nicht 1 ist', () => {
    const z = [{ n: 1, p: 0.3 }, { n: 2, p: 0.1 }];
    expect(auslosen(z, () => 0.7)!.n).toBe(1);
    expect(auslosen(z, () => 0.8)!.n).toBe(2);
    expect(auslosen([], () => 0.5)).toBeUndefined();
  });
  it('erkennt grobe Patzer', () => {
    expect(GG.istPatzer(0, -80)).toBe(false);
    expect(GG.istPatzer(0, -200)).toBe(true);
    expect(GG.istPatzer(-300, -400)).toBe(false);
    expect(GG.istPatzer(-300, -600)).toBe(true);
    expect(GG.istPatzer(-1500, -1900)).toBe(false);
    expect(GG.istPatzer(-600, -9998)).toBe(true); // läuft ins Matt
    expect(GG.istPatzer(-9990, -9999)).toBe(true); // Matt in 1 statt in 10
    expect(GG.istPatzer(-9990, -9994)).toBe(false);
  });
  const tb = (...m: [string, string, number?][]) => ({ moves: m.map(([uci, category, dtm]) => ({ uci, category, dtm: dtm ?? null })) });
  it('hält mit der Tablebase das Ergebnis und kommt beim Gewinnen voran', () => {
    expect(GG.tbAuswahl(tb(['a', 'draw'], ['b', 'win'], ['c', 'cursed-win']))).toEqual({ lage: 'remis', zuege: ['a', 'c'] });
    expect(GG.tbAuswahl(tb(['a', 'loss', -10], ['b', 'loss', -30], ['c', 'draw']))).toEqual({ lage: 'gewinn', zuege: ['a'] });
    expect(GG.tbAuswahl(tb(['a', 'win', 9], ['b', 'win', 3]))).toEqual({ lage: 'verlust', zuege: null });
    expect(GG.tbAuswahl(tb(['a', 'unknown'], ['b', 'win']))).toBeNull();
    expect(GG.tbAuswahl(null)).toBeNull();
  });
  const start = pos('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  const maia = async () => [{ uci: 'g7g5', p: 0.7 }, { uci: 'e7e5', p: 0.3 }];
  it('streicht Maias Patzer, auch mit Schwarz', async () => {
    const ev = async (_f: string, _ms: number, zuege?: string[]) => (zuege ? erg('c7c5', 30, { c7c5: 30, e7e5: 35, g7g5: 400 }) : erg('c7c5', 30));
    for (const r of [0, 0.5, 0.99]) expect((await GG.gegnerZug(start, { maia, ev, tb: async () => null, zufall: () => r }))!.uci).toBe('e7e5');
  });
  it('muss deinen Fehler nicht finden, stellt selbst aber nichts ein', () => {
    const k = [{ uci: 'normal', p: 0.6 }, { uci: 'patzer', p: 0.3 }, { uci: 'taktik', p: 0.1 }];
    const werte = { normal: 20, patzer: -500, taktik: 600 };
    const wer = (vorher?: number) => GG.ohnePatzer(k, 'taktik', werte, true, vorher).map((z) => z.uci);
    expect(wer(0)).toEqual(['normal', 'taktik']);
    expect(wer()).toEqual(['taktik']);
    expect(wer(700)).toEqual(['taktik']);
  });
  it('spielt ohne Maia mit Stockfish weiter', async () => {
    const z = await GG.gegnerZug(start, { maia: async () => Promise.reject(new Error('offline')), ev: async () => erg('c7c5', 30), tb: async () => null });
    expect(z).toMatchObject({ uci: 'c7c5', cp: -30, ohneMaia: true });
  });
  it('fragt bis 7 Steine die Tablebase und lässt Maia unter den haltenden Zügen wählen', async () => {
    const p = pos('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1');
    const z = await GG.gegnerZug(p, {
      maia: async () => [{ uci: 'e8d8', p: 0.8 }, { uci: 'e8e7', p: 0.2 }],
      ev: async () => erg('e8e7', 0),
      tb: async () => tb(['e8d8', 'win'], ['e8e7', 'draw'], ['e8f7', 'draw']),
    });
    expect(z).toMatchObject({ uci: 'e8e7', tb: 'remis' });
  });
});

describe('Partie', () => {
  const a = { id: 'p:4', fen: '4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1', farbe: 'white' } as V.Aufgabe;
  it('Stand: Tablebase geht vor, knapp Gewonnenes ist kein Grund aufzugeben', () => {
    expect(V.standAus({ tb: 'remis', cp: -500 })).toBe(0);
    expect(V.standAus({ tb: 'verlust', cp: -50 })).toBe(V.KLAR);
    expect(V.standAus({ cp: -950 })).toBe(950);
  });
  it('nennt den Zug, nach dem der Vorteil weg war', () => {
    const l = V.neuerLauf(a);
    expect(V.verschenkt({ ...l, stand: { 0: 300, 1: 300, 3: 250 } })).toBeNull();
    expect(V.verschenkt({ ...l, stand: { 0: 300, 1: 300, 3: 50, 5: 20 } })).toBe(2);
    expect(V.verschenkt({ ...l, stand: { 0: 300, 1: 50, 3: 250 } })).toBeNull();
    expect(V.verschenkt({ ...l, stand: { 0: 40, 1: 50 } })).toBeNull();
  });
  it('gibt erst nach drei klar verlorenen Zügen auf und nur, wenn eingeschaltet', () => {
    const l = { ...V.neuerLauf({ ...a, fen: '4k3/4p3/8/8/8/8/4P3/R3K3 w - - 0 1' }), zuege: ['a1a2', 'e8d8', 'a2a3'] };
    expect(V.pruefeEnde({ ...l, stand: { 1: 950, 3: 950 } }, true).ende).toBe('');
    expect(V.pruefeEnde({ ...l, stand: { 1: 950, 3: 950, 5: 950 } }, true)).toEqual({ ende: 'gewonnen', grund: 'gegner_auf' });
    expect(V.pruefeEnde({ ...l, stand: { 1: 950, 3: 950, 5: 950 } }, false).ende).toBe('');
  });
  it('dreifache Wiederholung ist remis, zwei noch nicht', () => {
    const l = V.neuerLauf({ ...a, fen: '4k3/4p3/8/8/8/8/4P3/R3K3 w - - 0 1' });
    const runde = ['a1a2', 'e8d8', 'a2a1', 'd8e8'];
    expect(V.pruefeEnde({ ...l, zuege: runde }, true).ende).toBe('');
    expect(V.pruefeEnde({ ...l, zuege: [...runde, ...runde] }, true)).toEqual({ ende: 'remis', grund: 'wiederholung' });
  });
  it('Uhr: liest die Wahl; abgelaufen heißt verloren, gegen den König allein remis', () => {
    expect(V.UHREN.map(V.uhrAus)).toEqual([null, { start: 60000, plus: 2000 }, { start: 180000, plus: 2000 }, { start: 300000, plus: 3000 }]);
    expect(V.zeitAus(V.neuerLauf(a)).ende).toBe('remis');
    expect(V.zeitAus(V.neuerLauf({ ...a, fen: '4k3/4p3/8/8/8/8/4P3/R3K3 w - - 0 1' }))).toEqual({ ende: 'verloren', grund: 'zeit' });
  });
  it('nimmt eigene Züge samt Stand zurück', () => {
    const l = { ...V.neuerLauf(a), zuege: ['a1a2', 'e8d8', 'a2a3', 'd8c8'], stand: { 0: 300, 1: 300, 3: 0 } };
    expect(V.letzterEigener(l)).toBe(2);
    expect(V.letzterEigener({ ...l, zuege: l.zuege.slice(0, 3) })).toBe(2);
    expect(V.letzterEigener(V.neuerLauf(a))).toBe(-1);
    expect(V.zurueckVor(l, 2)).toMatchObject({ zuege: ['a1a2', 'e8d8'], stand: { 0: 300, 1: 300 }, zurueck: 1 });
  });
  it('vermerkt Ergebnisse und ordnet: fällig, neu, später', () => {
    const d: V.VorteilDaten = { partien: {}, aufgaben: { [a.id]: a }, geloescht: [] };
    const x = V.abschluss(d, { ...V.neuerLauf(a), ende: 'gewonnen' }).aufgaben[a.id];
    expect(x).toMatchObject({ versuche: 1, geschafft: 1, sterne: 3, box: 1, fen: a.fen });
    const l = [{ ...x, id: 'spaeter' }, { ...a, id: 'neu', zeit: 1 }, { ...x, id: 'faellig', faellig: 1 }];
    expect(V.reihenfolge(l).map((y) => y.id)).toEqual(['faellig', 'neu', 'spaeter']);
  });
  it('Suche und Abgleich behalten den Lernstand', () => {
    const geuebt = { ...a, zeit: 7, versuche: 2, zuletzt: 9 };
    const d: V.VorteilDaten = { partien: { p: 1 }, aufgaben: { [a.id]: { ...a, zeit: 7 }, weg: { ...a, id: 'weg' } }, geloescht: [] };
    V.zusammenfuehren(d, { partien: {}, aufgaben: { [a.id]: geuebt }, geloescht: ['weg'] });
    expect(d.aufgaben).toEqual({ [a.id]: geuebt });
    for (const k of ['vorteil', 'endgames']) {
      const [neu] = eintragZusammen(k, { aufgaben: { [a.id]: { ...a, zeit: 7 } } }, { aufgaben: { [a.id]: geuebt } }) as [V.VorteilDaten, number];
      expect(neu.aufgaben[a.id].versuche, k).toBe(2);
    }
  });
});
