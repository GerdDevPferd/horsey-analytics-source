import { describe, expect, it } from 'vitest';
import { answer, buildCards, counts, preview, queue, queueAll, rate, type TrainerData } from '../src/lib/trainer';
import { anteile, haeufigkeiten, rangSetzen } from '../src/lib/haeufigkeit';
import { parseFile } from '../src/lib/pgntree';
import type { ExplorerResult } from '../src/lib/explorer.svelte';

const PGN = '1. e4 a6 (1... e5 2. Nf3 Nc6 3. Bb5) (1... c5 2. Nc3) 2. d4 *';
const datei = (pgn = PGN) => ({ name: 'Weiß', color: 'white' as const, games: parseFile(pgn) });
const leer = (): TrainerData => ({ karten: {}, tag: { datum: '2026-12-22', neu: 0, richtig: 0, falsch: 0 } });
const res = (m: Record<string, number>) => ({ white: Object.values(m).reduce((a, b) => a + b, 0), draws: 0, black: 0, moves: Object.entries(m).map(([uci, n]) => ({ uci, white: n, draws: 0, black: 0 })) }) as unknown as ExplorerResult;
const loesungen = (keys: string[], karten: ReturnType<typeof buildCards>) => keys.map((k) => karten.get(k)!.loesung[0]);

describe('häufige Stellungen zuerst', () => {
  const nachE4 = res({ a7a6: 1, e7e5: 60, c7c5: 39 });
  const db = async (p: { fullmoves: number; turn: string }) => (p.fullmoves === 1 && p.turn === 'black' ? nachE4 : null);

  it('ordnet neue Stellungen nach der Datenbank', async () => {
    const karten = buildCards([datei()]);
    expect(loesungen(queue(leer(), karten, 20), karten)).toEqual(['e2e4', 'd2d4', 'g1f3', 'f1b5', 'b1c3']);
    rangSetzen(karten, await haeufigkeiten([datei()], { db, eigene: async () => null }));
    expect(loesungen(queue(leer(), karten, 20), karten)).toEqual(['e2e4', 'g1f3', 'f1b5', 'b1c3', 'd2d4']);
    expect(loesungen(queueAll(leer(), karten), karten)[1]).toBe('g1f3');
    expect(loesungen(queue(leer(), karten, 2), karten)).toEqual(['e2e4', 'g1f3']);
  });
  it('eigene Partien verschieben die Anteile', async () => {
    expect(anteile(['a7a6', 'e7e5'], res({ a7a6: 1, e7e5: 99 }), res({ a7a6: 70 }))[0]).toBeCloseTo((70 + 0.3) / 100);
    const karten = buildCards([datei()]);
    const eigene = async (p: { fullmoves: number; turn: string }) => (p.fullmoves === 1 && p.turn === 'black' ? res({ a7a6: 300 }) : null);
    rangSetzen(karten, await haeufigkeiten([datei()], { db, eigene }));
    expect(loesungen(queue(leer(), karten, 2), karten)).toEqual(['e2e4', 'd2d4']);
  });
  it('ohne Zahlen gleich verteilt, eigene Startstellung ans Ende', async () => {
    expect(anteile(['a', 'b'], null, null)).toEqual([0.5, 0.5]);
    const mitFen = '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *';
    const p = await haeufigkeiten([datei(mitFen)], { db: async () => null, eigene: async () => null });
    expect([...p.values()]).toEqual([0]);
  });
  it('Fällige kommen vor den neuen', async () => {
    const karten = buildCards([datei()]);
    rangSetzen(karten, await haeufigkeiten([datei()], { db, eigene: async () => null }));
    const d = leer();
    const d4 = [...karten.values()].find((c) => c.loesung[0] === 'd2d4')!;
    d.karten[d4.key] = { intervall: 1, faellig: 1 };
    expect(loesungen(queue(d, karten, 20), karten)[0]).toBe('d2d4');
  });
});

describe('Wiederholung', () => {
  it('Zugumstellungen ergeben eine Karte', () => {
    const k = buildCards([datei('1. d4 Nf6 (1... e6 2. c4 Nf6 3. Nc3) 2. c4 e6 3. Nc3 *')]);
    expect([...k.values()].filter((c) => c.loesung.includes('b1c3'))).toHaveLength(1);
  });
  it('richtig verlängert den Abstand, falsch setzt zurück', () => {
    const karte = [...buildCards([datei()]).values()][0];
    const d = leer();
    expect(answer(d, karte, 'e2e4')).toBe(true);
    expect(rate(d, karte, 3)).toBe(1);
    d.karten[karte.key].faellig = 0; // der fällige Tag ist da
    expect(rate(d, karte, 3)).toBe(3);
    d.karten[karte.key].faellig = 0;
    const p = preview(d.karten[karte.key]);
    expect(p[2]).toBeLessThan(p[3]);
    expect(p[3]).toBeLessThan(p[4]);
    expect(answer(d, karte, 'd2d4')).toBe(false);
    expect(d.karten[karte.key].intervall).toBe(0);
  });
  it('Neue pro Tag begrenzt, negativ = alle', () => {
    const k = buildCards([datei()]);
    expect(queue(leer(), k, 3)).toHaveLength(3);
    expect(queue(leer(), k, -1)).toHaveLength(5);
    expect(counts(leer(), k, 3)).toMatchObject({ total: 5, due: 0, newToday: 3 });
  });
});

it('gelernt zählt nur zuletzt Richtiges und nennt, was aus Partien kam (Leon 30.12.)', () => {
  const k = new Map(['a', 'b', 'c', 'd', 'e'].map((x) => [x, { key: x } as Card]));
  const d = leer();
  const T = Math.floor(Date.now() / 1000) - 60;
  d.karten = {
    a: { intervall: 3, zuletzt: 5 + T, faellig: 9e9 },
    b: { intervall: 0, zuletzt: 5 + T, falsch: 1, faellig: 0 },
    c: { intervall: 1, zuletzt: 7 + T, faellig: 9e9, partie: { t: 7 + T, ok: true } },
    d: { intervall: 1, zuletzt: 9 + T, faellig: 9e9, partie: { t: 7 + T, ok: true } }, // danach im Trainer geübt
  };
  expect(counts(d, k, 20)).toMatchObject({ total: 5, learned: 3, ausPartien: 1, due: 1 });
});

