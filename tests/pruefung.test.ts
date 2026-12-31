// Fehler aus der Prüfung vom 30.12.: Abstände im Trainer, Remis im Endspiel, Löschen während der Suche, Beginn der Partie, Phasen
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/lib/options.svelte', () => ({ opt: {} }));
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { rate, trEinst, type Card, type TrainerData } from '../src/lib/trainer';
import * as ES from '../src/lib/endgames';
import * as TK from '../src/lib/tactics';
import { beginn } from '../src/lib/spielzeiten';
import { zuegeSammeln } from '../src/lib/fehlerKarte';
import { auswerten } from '../src/lib/review';
import { lineKnoten, START } from '../src/lib/analysis';
import { gewinnchance } from '../src/lib/gewinn';
import type { GameEntry } from '../src/lib/games';

afterEach(() => {
  trEinst.faktor = 1;
  vi.unstubAllGlobals();
});

describe('Abstände mit Faktor', () => {
  const folge = (f: number, n = 6, x: object = {}) => {
    trEinst.faktor = f;
    const d = { karten: { k: { intervall: 0, ease: 2.5, ...x } }, tag: { datum: '', neu: 0, richtig: 0, falsch: 0 } } as TrainerData;
    // jedes Mal am fälligen Tag, vorher bliebe der Abstand
    return Array.from({ length: n }, () => ((d.karten.k.faellig = 0), rate(d, { key: 'k' } as Card, 3)));
  };
  it('kürzer und länger beziehen sich auf den normalen Abstand', () => {
    expect(folge(1)).toEqual([1, 3, 8, 20, 50, 125]);
    expect(folge(0.5)).toEqual([1, 2, 4, 10, 25, 63]);
    expect(folge(2)).toEqual([2, 6, 16, 40, 100, 250]);
  });
  it('festgefahrene Karten wachsen wieder', () => expect(folge(0.5, 3, { intervall: 2 })).toEqual([2, 4, 10]));
  it('nach einem Fehler beginnt es von vorn', () => expect(folge(0.5, 2, { intervall: 0, basis: 50 })).toEqual([1, 2]));
});

it('Remis durch Wiederholung bleibt nicht für den nächsten Versuch gemerkt', async () => {
  const fen = '8/8/8/8/3k4/8/8/K6R w - - 0 1';
  vi.stubGlobal('fetch', async () => Response.json({ category: 'win', dtm: 5 }));
  const ev = async () => ({ cp: 900, best: null, byMove: {}, lines: [] }) as never;
  const k = fen.split(' ').slice(0, 4).join(' ');
  expect(await ES.lage(fen, 'w', ev, [k, k, k])).toMatchObject({ lage: 'remis', quelle: 'ende' });
  expect((await ES.lage(fen, 'w', ev, [k])).lage).toBe('gewinn');
  expect((await ES.lage(fen, 'w', ev, [k, k, k])).lage).toBe('remis');
});

it('Suche: Was währenddessen gelöscht, zurückgeholt oder importiert wurde, gilt', () => {
  const a = (id: string) => ({ id }) as TK.Aufgabe;
  const d: TK.TacticsData = { partien: { neu: 1 }, aufgaben: { weg: a('weg'), bleibt: a('bleibt'), neu: a('neu') }, geloescht: { zurueck: a('zurueck') } };
  TK.zusammenfuehren(d, { partien: { alt: 1 }, aufgaben: { bleibt: a('bleibt'), zurueck: a('zurueck'), import: a('import') }, geloescht: { weg: a('weg') } });
  expect(Object.keys(d.aufgaben).sort()).toEqual(['bleibt', 'import', 'neu', 'zurueck']);
  expect(Object.keys(d.geloescht)).toEqual(['weg']);
  expect(d.partien).toEqual({ neu: 1, alt: 1 });
});

it('Chess.com nennt das Ende: Der Beginn folgt aus den Uhren', () => {
  const g = { plattform: 'chesscom', zeit_ms: 10_000_000, tc: '600+5', moves: 'e4 e5 Nf3 Nc6', uhr: [590, 580, 400, 300] } as GameEntry;
  expect(beginn(g)).toBe(10_000_000 - (1200 + 20 - 700) * 1000);
  expect(beginn({ ...g, plattform: 'lichess' })).toBe(10_000_000);
  expect(beginn({ ...g, uhr: null })).toBeLessThan(10_000_000);
});

it('Review und Auswertung teilen dieselbe Partie gleich ein', () => {
  const sans = 'd4 e6 Nf3 Be7 Bf4 d6 e3 c5 Be2 cxd4 exd4 Nf6 c3 O-O Bg5 d5 Bf4 b6 Bc7 Bb7 Bxd8 Rxd8 Ne5 Nbd7 Nxd7 Rxd7 O-O Ne4 f3 Nf6 Bd3 Ne8 Bc2 Nd6 Qd3 g6'.split(' ');
  const pos = Chess.default();
  const ucis = sans.map((s) => {
    const m = parseSan(pos, s)! as { from: number; to: number };
    const u = 'abcdefgh'[m.from & 7] + ((m.from >> 3) + 1) + 'abcdefgh'[m.to & 7] + ((m.to >> 3) + 1);
    pos.play(m);
    return u;
  });
  const N = lineKnoten(START, ucis);
  const review = auswerten(N, { sek: 1, cp: Object.fromEntries(N.map((_, i) => [i, 0])) }).zuege.map((z) => z.phase);
  const auswertung = zuegeSammeln([{ moves: sans.join(' '), farbe: 'white', evals: sans.map(() => 0) } as unknown as GameEntry]).map((z) => z.phase);
  expect(review).toHaveLength(sans.length);
  expect(auswertung).toEqual(review);
  expect(new Set(review)).toEqual(new Set(['eroeffnung', 'mittelspiel']));
});

it('Gewinnchance: Mitte, Spiegelung, Grenze', () => {
  expect(gewinnchance(0)).toBe(50);
  expect(gewinnchance(150) + gewinnchance(-150)).toBeCloseTo(100);
  expect(gewinnchance(5000, 1000)).toBe(gewinnchance(1000));
});
