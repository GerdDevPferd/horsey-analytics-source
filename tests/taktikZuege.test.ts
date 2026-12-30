import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { andererZug, endeErgaenzen, isBlunder, kuerzen, search, visible, TK_DEFAULTS, type Aufgabe, type Eval, type TacticsData } from '../src/lib/tactics';
import type { GameEntry } from '../src/lib/games';

// Leons Aufgabe vom 30.12.: Nach Lxc5+ Tb6 gewinnen Kxe4 und Lxb6 gleich leicht
const START = '8/k7/8/2pK4/1r2p3/4B3/5P2/8 w - - 0 1';
const NACH = '8/k7/1r6/2BK4/4p3/8/5P2/8 w - - 1 2';
const aufgabe = (x: Partial<Aufgabe> = {}): Aufgabe => ({
  id: 'x:10', partie: 'x', link: '', gegner: 'G', zeit: 1, tempo: 'Blitz', farbe: 'white', art: 'gefunden', gegner_fand: null, gespielt: '', gespielt_uci: '',
  fen0: START, letzter: '', fen: START, loesung: ['e3c5', 'b4b6', 'd5e4', 'a7b8', 'c5b6'], loesung_san: ['Bxc5+', 'Rb6', 'Kxe4', 'Kb8', 'Bxb6'],
  matt: false, wert: 800, wert0: 500, halbzug: 10, motive: ['lang'], ...x,
});
/** Bewertungen aus Sicht von Weiß */
const ev = (byMove: Record<string, number>): Eval => async () => ({ cp: 0, best: null, byMove });

describe('anderer Zug als in der Lösung', () => {
  const urteil = (l: number, z: number, x: Partial<Aufgabe> = {}) => andererZug(ev({ d5e4: l, c5b6: z }), aufgabe(x), NACH, 'd5e4', 'c5b6');
  it('gewinnt er genauso, zählt er – auch wenn Stockfish beim einen Zug schon ein fernes Matt sieht', async () => {
    expect(await urteil(823, 823)).toBe('gleich');
    expect(await urteil(9981, 823)).toBe('gleich');
    expect(await urteil(9981, 823, { matt: true })).toBe('gleich');
  });
  it('Leons zweites Beispiel: gxf3 ist Matt in 9, h1D steht bei −11 (gemessen)', async () => {
    const x = aufgabe({ farbe: 'black', loesung: ['h5h4', 'e2d3', 'h4h3', 'g2g3', 'h3h2', 'f2f3', 'g4f3'] });
    expect(await andererZug(ev({ g4f3: -9991, h2h1q: -1099 }), x, '8/1p2k3/pP6/P2P4/6p1/3K1PP1/7p/8 b - - 0 1', 'g4f3', 'h2h1q')).toBe('gleich');
  });
  it('verdirbt er den Gewinn oder lässt viel liegen, bleibt er falsch', async () => {
    expect(await urteil(823, 0)).toBe('falsch');
    expect(await urteil(230, 150)).toBe('falsch');
    expect(await urteil(1500, 250)).toBe('falsch');
  });
  it('rechnet aus Sicht der Seite, die löst', async () => {
    expect(await urteil(-800, -750, { farbe: 'black' })).toBe('gleich');
    expect(await urteil(-800, 750, { farbe: 'black' })).toBe('falsch');
  });
  it('kurzes Matt gesucht: anderer Gewinn ist kein Fehler, aber auch nicht die Lösung', async () => {
    expect(await urteil(9998, 900, { matt: true })).toBe('gewinnt');
    expect(await urteil(9998, 9997, { matt: true })).toBe('gleich');
  });
  it('ohne Bewertung gilt nur die Lösung', async () => {
    expect(await andererZug(ev({}), aufgabe(), NACH, 'd5e4', 'c5b6')).toBe('falsch');
  });
});

describe('Lösung kürzen', () => {
  it('endet beim eigenen Zug davor und bleibt bei „Streng“ sichtbar', () => {
    const k = kuerzen(aufgabe(), 2);
    expect([k.loesung, k.loesung_san]).toEqual([['e3c5'], ['Bxc5+']]);
    expect(k.motive).toContain('kurz');
    const d = (a: Aufgabe): TacticsData => ({ partien: {}, aufgaben: { [a.id]: a }, geloescht: {} });
    expect(visible(d(k), TK_DEFAULTS)).toHaveLength(1);
    expect(visible(d({ ...k, gekuerzt: undefined }), { ...TK_DEFAULTS, blunder: false })).toHaveLength(0);
  });
  it('lässt erste Züge, Matt-Aufgaben und importierte Rätsel in Ruhe', () => {
    for (const [a, s] of [[aufgabe(), 0], [aufgabe({ matt: true }), 2], [aufgabe({ partie: 'import' }), 2]] as const) expect(kuerzen(a, s)).toBe(a);
  });
});

describe('Lösung endet nicht mitten im Abtausch', () => {
  // Leons Aufgabe vom 30.12.: Txe3 Kxe3, danach gewinnen a5 und f4+
  const TURM = '8/1p6/p1p1r3/2Pp1pkp/1P1P4/P3RPP1/5K2/8 b - - 0 1';
  const turm = (x: Partial<Aufgabe> = {}) => aufgabe({ fen: TURM, fen0: TURM, farbe: 'black', loesung: ['e6e3'], loesung_san: ['Rxe3'], ...x });
  /** erste Frage: Antwort von Weiß, zweite: Zug von Schwarz */
  const folge = (...r: Record<string, number>[]): Eval => async () => ({ cp: 0, best: null, byMove: r.shift() ?? {} });
  it('ergänzt den Zug, der den Gewinn zeigt, nur einmal', async () => {
    const neu = await endeErgaenzen(folge({ f2e3: -507 }, { f5f4: -468, a6a5: -507 }), turm());
    expect(neu.loesung).toEqual(['e6e3', 'f2e3', 'a6a5']);
    expect(neu.loesung_san).toEqual(['Rxe3', 'Kxe3', 'a5']);
    expect(isBlunder(neu)).toBe(isBlunder(turm()));
    expect(await endeErgaenzen(folge(), neu)).toBe(neu);
    // f4+ statt a5 gewinnt auch, der Schlusszug bleibt trotzdem in der Aufgabe
    expect(kuerzen(neu, 2)).toBe(neu);
  });
  it('bleibt, wenn der Gegner nicht zurückschlägt oder danach nichts gewinnt', async () => {
    expect((await endeErgaenzen(folge({ f3f4: -705 }), turm())).loesung).toHaveLength(1);
    expect((await endeErgaenzen(folge({ f2e3: 0 }, { a6a5: 0 }), turm())).loesung).toHaveLength(1);
  });
  it('kürzt nach einem Rückschlagen erst hinter dem eigenen Zug', () => {
    const lang = turm({ loesung: ['e6e3', 'f2e3', 'f5f4', 'e3f2', 'f4g3'], loesung_san: ['Rxe3', 'Kxe3', 'f4+', 'Kf2', 'fxg3+'] });
    expect(kuerzen(lang, 2).loesung_san).toEqual(['Rxe3', 'Kxe3', 'f4+']);
    expect(kuerzen(lang, 4).loesung_san).toEqual(['Rxe3', 'Kxe3', 'f4+']);
  });
});

describe('Suche nach Aufgaben', () => {
  // 4…Sd4?? 5.Sxd4: danach je Stellung zwei Züge mit den angegebenen Werten (Sicht der Seite am Zug)
  const moves = 'e4 e5 Nf3 Nc6 Bc4 h6 O-O Nd4 Nxd4 exd4';
  async function suche(erst: [number, number], dann: [number, number]) {
    let n = 0;
    const ev: Eval = async (fen, _ms, _m, mpv) => {
      const q = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      const s = q.turn === 'white' ? 1 : -1;
      const zuege = [...q.allDests()].flatMap(([from, z]) => [...z].map((to) => ({ from, to })));
      const u = (i: number) => 'abcdefgh'[zuege[i].from % 8] + (1 + (zuege[i].from >> 3)) + 'abcdefgh'[zuege[i].to % 8] + (1 + (zuege[i].to >> 3));
      if (mpv === 1) return { cp: 0, best: u(0), byMove: { [u(0)]: 0 } };
      // zuerst: Prüfung der Aufgabe, dann derselbe Zug in der Lösung, danach der zweite eigene Zug
      const [b, z] = n++ < 2 ? erst : dann;
      return { cp: b * s, best: u(0), byMove: { [u(0)]: b * s, [u(1)]: z * s } };
    };
    const g = { id: 'g', link: '', gegner: 'G', zeit_ms: 1, tempo: '', farbe: 'white', moves, evals: [20, 20, 20, 20, 20, 20, 20, 500, 500, 500] } as unknown as GameEntry;
    const d: TacticsData = { partien: {}, aufgaben: {}, geloescht: {} };
    await search([g], d, { ev, aborted: () => false, progress: () => {}, save: async () => {} });
    return Object.values(d.aufgaben)[0];
  }
  it('fernes Matt neben +8 ist kein einziger Zug: die Lösung endet davor', async () => {
    expect((await suche([500, 0], [9981, 823])).loesung).toHaveLength(1);
    expect((await suche([500, 0], [9981, 0])).loesung.length).toBeGreaterThan(1);
  });
  it('fernes Matt neben +8 ergibt gar keine Aufgabe, mit nur einem Gewinnzug eine ohne „Matt“', async () => {
    expect(await suche([9981, 823], [500, 0])).toBeUndefined();
    expect((await suche([9981, 0], [500, 480])).matt).toBe(false);
  });
});

it('Teststellungen passen zusammen', () => {
  const p = Chess.fromSetup(parseFen(START).unwrap()).unwrap();
  for (const u of ['e3c5', 'b4b6']) p.play(parseUci(u)!);
  expect(makeFen(p.toSetup())).toBe(NACH);
});
