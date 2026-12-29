import { describe, expect, it } from 'vitest';
import { Chess, normalizeMove } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { alsPgn, einstMigrieren, erzeugen, STD, VORGABEN, type Abhaengig, type Einst, type GKnoten } from '../src/lib/generator';
import type { ExplorerResult } from '../src/lib/explorer.svelte';

type Zug = [san: string, partien: number, ausbeuteWeiss: number];
const epd = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
function nach(zuege: string) {
  const p = Chess.default();
  for (const s of zuege.split(' ').filter(Boolean)) p.play(parseSan(p, s)!);
  return p;
}
/** kleine Datenbank: Zugfolge → Züge mit Partien und Ausbeute */
function datenbank(d: Record<string, Zug[]>): Abhaengig['explore'] {
  const m = new Map<string, ExplorerResult>();
  for (const [weg, zuege] of Object.entries(d)) {
    const p = nach(weg);
    const moves = zuege.map(([san, n, a]) => ({ san, uci: makeUci(normalizeMove(p, parseSan(p, san)!)), white: Math.round(n * a), draws: 0, black: n - Math.round(n * a) }));
    const s = (f: 'white' | 'black') => moves.reduce((x, y) => x + y[f], 0);
    m.set(epd(makeFen(p.toSetup())), { white: s('white'), draws: 0, black: s('black'), moves } as unknown as ExplorerResult);
  }
  return async (fen) => m.get(epd(fen)) ?? null;
}
/** jede Stellung: die ersten zwei legalen Bauernzüge, 60 % / 40 % */
const immerZwei: Abhaengig['explore'] = async (fen) => {
  const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const ucis: string[] = [];
  for (const [von, ziele] of p.allDests()) {
    if (!p.board.pawn.has(von)) continue;
    for (const zu of ziele) if (ucis.length < 2) ucis.push(makeUci({ from: von, to: zu }));
  }
  const n = [600, 400];
  return { white: 500, draws: 0, black: 500, moves: ucis.map((uci, i) => ({ uci, san: uci, white: n[i] / 2, draws: 0, black: n[i] / 2 })) } as unknown as ExplorerResult;
};
const einst = (x: Partial<Einst>): Einst => ({ ...STD, vorausschau: 1, ...x });
const eigene = (k: GKnoten): GKnoten[] => k.kinder.flatMap((c) => [...(c.eigen && c.info ? [c] : []), ...eigene(c)]);
const tiefen = (k: GKnoten, t = 0): number[] => (k.kinder.length ? k.kinder.flatMap((c) => tiefen(c, t + (c.eigen ? 1 : 0))) : [t]);

describe('sparsam mit Datenbank-Abfragen', () => {
  const alle = datenbank({
    '': [['e4', 60000, 0.56], ['d4', 30000, 0.55], ['a4', 100, 0.4]],
    'e4': [['e5', 5000, 0.5]],
    'd4': [['d5', 5000, 0.5]],
    'a4': [['e5', 5000, 0.4]],
  });
  const gefragt = async (sf: Record<string, number>, gruendlich = false) => {
    const liste: string[] = [];
    const e = einst({ modus: 'abdeckung', tiefe: 2, vorausschau: 2, minGewinn: 0, gruendlich });
    await erzeugen(e, { explore: (f) => (liste.push(epd(f)), alle(f)), sf: async (f) => sf[epd(f)] ?? 0.5 });
    return (weg: string) => liste.includes(epd(makeFen(nach(weg).toSetup())));
  };
  const w = (weg: string) => epd(makeFen(nach(weg).toSetup()));
  it('fragt für abgeschlagene Kandidaten nicht nach', async () => {
    const f = await gefragt({ [w('e4')]: 0.55, [w('d4')]: 0.58, [w('a4')]: 0.35 });
    expect(f('e4')).toBe(true);
    expect(f('d4 d5')).toBe(true); // knapp dahinter: Vorausschau
    expect(f('a4')).toBe(false);
  });
  it('„gründlich“ prüft alle Kandidaten', async () => {
    const f = await gefragt({ [w('e4')]: 0.55, [w('d4')]: 0.58, [w('a4')]: 0.35 }, true);
    expect(f('a4')).toBe(true);
    expect(f('a4 e5')).toBe(true);
  });
});

describe('Untergrenze der Gewinnchance', () => {
  // g4 hat die beste Ausbeute, ist laut Stockfish aber schlecht
  const explore = datenbank({ '': [['e4', 60000, 0.52], ['Nf3', 35000, 0.52], ['g4', 5000, 0.65]] });
  const sf = async (fen: string) => (fen.includes('6P1') ? 0.35 : 0.52);
  const basis = { modus: 'abdeckung', tiefe: 1 } as const;

  it.each(Object.keys(VORGABEN))('Vorgabe %s nimmt keinen Zug unter 45 %%', async (v) => {
    const e = einst({ ...basis, gewichte: { ...STD.gewichte, ...VORGABEN[v] } });
    const r = await erzeugen(e, { explore, sf });
    expect(r.wurzel.kinder.map((k) => k.san)).not.toContain('g4');
    expect(r.wurzel.kinder).toHaveLength(1);
  });
  it('ohne Untergrenze gewinnt die Ausbeute', async () => {
    const e = einst({ ...basis, minGewinn: 0, gewichte: { ...STD.gewichte, ...VORGABEN.ueberraschung } });
    expect((await erzeugen(e, { explore, sf })).wurzel.kinder[0].san).toBe('g4');
  });
  it('erreicht kein Zug die Grenze, bleiben nur die fast besten', async () => {
    const e = einst({ ...basis, gewichte: { ...STD.gewichte, ...VORGABEN.ueberraschung } });
    const r = await erzeugen(e, { explore, sf: async (fen) => (fen.includes('6P1') ? 0.3 : 0.4) });
    expect(r.wurzel.kinder[0].san).not.toBe('g4');
  });
  it('Stockfishs bester Zug ist Kandidat, auch wenn er selten ist', async () => {
    const db = datenbank({ '': [['a3', 60000, 0.5], ['h3', 35000, 0.5], ['a4', 900, 0.5], ['h4', 900, 0.5], ['b3', 900, 0.5], ['f3', 900, 0.5], ['e4', 10, 0.5]] });
    const r = await erzeugen(einst(basis), { explore: db, sf: async (fen) => (fen.includes('4P3') ? 0.54 : 0.4), sfBeste: async () => ['e2e4'] });
    expect(r.wurzel.kinder[0].san).toBe('e4');
  });
  it('gilt auch für Schwarz (Stockfish rechnet aus Sicht von Weiß)', async () => {
    const db = datenbank({ e4: [['e5', 50000, 0.52], ['f6', 50000, 0.35]] });
    const r = await erzeugen(einst({ ...basis, farbe: 'black', start: 'e4', gewichte: { ...STD.gewichte, ...VORGABEN.praktisch } }), { explore: db, sf: async (fen) => (fen.includes('5p2') ? 0.7 : 0.53) });
    expect(eigene(r.wurzel)[0].san).toBe('e5');
  });
});

describe('Umfang', () => {
  it('Tiefe zählt die Startzüge mit', async () => {
    const x = { modus: 'abdeckung', tiefe: 3, minGewinn: 0 } as const;
    const ohne = await erzeugen(einst(x), { explore: immerZwei });
    expect(Math.max(...tiefen(ohne.wurzel))).toBe(3);
    const mit = await erzeugen(einst({ ...x, start: '1. e4 e5 2. Nf3' }), { explore: immerZwei });
    expect(Math.max(...tiefen(mit.wurzel))).toBe(3);
    expect(eigene(mit.wurzel).length).toBeGreaterThan(0);
  });
  it('vorgegebene Gegnerzüge senken die Wahrscheinlichkeit', async () => {
    const db = datenbank({ e4: [['c5', 200, 0.5], ['e5', 800, 0.5]], 'e4 c5': [['Nf3', 200, 0.5]] });
    const x = { start: 'e4 c5', minGewinn: 0 };
    const r = await erzeugen(einst({ ...x, einsVon: 6 }), { explore: db });
    expect(r.startAnteil).toBeCloseTo(0.2);
    expect(r.stellungen).toBe(1);
    expect((await erzeugen(einst({ ...x, einsVon: 4 }), { explore: db })).stellungen).toBe(0);
  });
  it('Wahrscheinlichkeit: keine Linie unter der Grenze, keine darüber fehlt', async () => {
    const r = await erzeugen(einst({ einsVon: 10, minGewinn: 0 }), { explore: immerZwei });
    const probs: number[] = [];
    const lauf = (k: GKnoten, p: number) => k.kinder.forEach((c) => {
      const q = c.eigen ? p : p * c.info!.anteil!;
      if (c.eigen) probs.push(q);
      lauf(c, q);
    });
    lauf(r.wurzel, 1);
    expect(Math.min(...probs)).toBeGreaterThanOrEqual(0.1);
    // Schichten mit 0,6^a · 0,4^b ≥ 0,1: 1 + 2 + 4 (0,16 ist die seltenste) + 4 (0,216 und dreimal 0,144) + 1 (0,1296)
    expect(probs).toHaveLength(12);
    expect(r.gekappt).toBe(false);
  });
  it('meldet, wenn die Obergrenze Linien abschneidet', async () => {
    const r = await erzeugen(einst({ einsVon: 1000, maxStellungen: 5, minGewinn: 0 }), { explore: immerZwei });
    expect(r.stellungen).toBe(5);
    expect(r.gekappt).toBe(true);
  });
  it('genaue Zahl', async () => {
    const r = await erzeugen(einst({ modus: 'anzahl', anzahl: 9, minGewinn: 0 }), { explore: immerZwei });
    expect(r.stellungen).toBe(9);
    expect(r.gekappt).toBe(false);
  });
  it('Zugumstellung zählt einmal und bekommt denselben Zug', async () => {
    const db = datenbank({
      '': [['d4', 1000, 0.5]],
      d4: [['Nf6', 500, 0.5], ['e6', 500, 0.5]],
      'd4 Nf6': [['c4', 1000, 0.5]],
      'd4 e6': [['c4', 1000, 0.5]],
      'd4 Nf6 c4': [['e6', 1000, 0.5]],
      'd4 e6 c4': [['Nf6', 1000, 0.5]],
      'd4 Nf6 c4 e6': [['Nc3', 1000, 0.5]],
    });
    const r = await erzeugen(einst({ einsVon: 100, minGewinn: 0 }), { explore: db });
    expect(r.stellungen).toBe(4);
    expect(alsPgn(r.wurzel, false, false).match(/Nc3/g)).toHaveLength(2);
  });
});

describe('alte Einstellungen', () => {
  it('bekommen den neuen Umfang und die Untergrenze, behalten den Rest', () => {
    const e = einstMigrieren({ farbe: 'black', start: 'e4 c5', tiefe: 8, modus: 'abdeckung', maxStellungen: 150 });
    expect(e).toMatchObject({ farbe: 'black', start: 'e4 c5', modus: 'wahrscheinlich', einsVon: 1000, tiefe: 5, abdeckung: 50, minGewinn: 45, maxStellungen: 1000, v: 2 });
  });
  it('neue bleiben unverändert', () => {
    const e = { ...STD, tiefe: 7, modus: 'abdeckung' as const, maxStellungen: 200 };
    expect(einstMigrieren(e)).toEqual(e);
  });
});

describe('„schwer für den Gegner“', () => {
  const explore = datenbank({ '': [['e4', 50000, 0.52], ['d4', 50000, 0.52]] });
  const basis = { modus: 'abdeckung', tiefe: 1, minGewinn: 0 } as const;
  const lauf = async (genau: number, antworten: (fen: string) => { n: number; beste: string } | null) => {
    const gefragt: string[] = [];
    const r = await erzeugen(einst({ ...basis, gewichte: { ...STD.gewichte, genau } }), { explore, sf: async () => 0.5, guteAntworten: async (f) => (gefragt.push(f), antworten(f)) });
    return { zug: r.wurzel.kinder[0], gefragt };
  };
  const nachD4 = (fen: string) => fen.includes('/3P4/');
  it('bevorzugt den Zug, nach dem nur eine Antwort gut ist', async () => {
    const r = await lauf(2, (f) => ({ n: nachD4(f) ? 1 : 5, beste: 'a7a6' }));
    expect(r.zug.san).toBe('d4');
    expect(r.zug.info?.gut).toBe(1);
  });
  it('gibt keine Punkte, wenn die gute Antwort nur das Schlagen der gezogenen Figur ist', async () => {
    const r = await lauf(2, (f) => (nachD4(f) ? { n: 1, beste: 'c5d4' } : { n: 3, beste: 'a7a6' }));
    expect(r.zug.san).toBe('e4');
  });
  it('fragt mit Gewicht 0 nicht nach', async () => {
    expect((await lauf(0, () => null)).gefragt).toEqual([]);
  });
});
