import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { Abgebrochen, erzeugen, kommentarText, schaetzung, STD, zaehlen, type Abhaengig, type Einst } from '../src/lib/generator';
import { einfuegen, repBaum, varianteHeraus } from '../src/lib/ergaenzen';
import { parseFile, writeFile } from '../src/lib/pgntree';
import type { ExplorerResult } from '../src/lib/explorer.svelte';

const einst = (x: Partial<Einst>): Einst => ({ ...STD, vorausschau: 1, minGewinn: 0, ...x });
/** jede Stellung: zwei Züge, 60 % und 40 %; bevorzugte Züge kommen zuerst */
const LIEBLING = ['e2e4', 'e7e5', 'c7c5', 'g1f3', 'b8c6', 'd7d6', 'd2d4', 'f1b5', 'a7a6'];
const zwei: Abhaengig['explore'] = async (fen) => {
  const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const alle: { from: number; to: number }[] = [];
  for (const [from, ziele] of p.allDests()) for (const to of ziele) alle.push({ from, to });
  const rang = (m: { from: number; to: number }) => (LIEBLING.indexOf(makeUci(m)) + 100) % 100;
  alle.sort((a, b) => rang(a) - rang(b));
  const moves = alle.slice(0, 2).map((m, i) => ({ uci: makeUci(m), san: makeSan(p, m), white: [300, 200][i], draws: 0, black: [300, 200][i] }));
  return { white: 500, draws: 0, black: 500, moves } as unknown as ExplorerResult;
};
const zuege = (pgn: string) => parseFile(pgn);
async function ergaenzt(pgn: string, e: Einst) {
  const games = zuege(pgn);
  const baum = repBaum(games, e.farbe)!;
  const r = await erzeugen(e, { explore: zwei, repertoire: baum });
  einfuegen(baum, r.wurzel, () => '');
  return { r, text: writeFile(games).replace(/^\[(?!FEN).*$/gm, '').replace(/\s+/g, ' ').trim(), games };
}

describe('Repertoire ergänzen', () => {
  const e = einst({ modus: 'abdeckung', tiefe: 2, abdeckung: 100, tiefer: false });
  it('lässt eigene Züge stehen und ergänzt die fehlende Antwort', async () => {
    const { r, text } = await ergaenzt('1. e4 e5 2. Bc4 *', e);
    expect(text).toContain('1. e4 e5');
    expect(text).toContain('2. Bc4');
    expect(text).not.toContain('2. Nf3 Nc6'); // nichts neben dem eigenen 2. Lc4
    expect(text).toMatch(/1\.\.\. c5 2\. \S+/);
    expect(r.stellungen).toBe(1); // nur 1...c5 war neu
    expect(r.vorhanden).toBe(2);
  });
  it('ein vollständiges Repertoire bleibt gleich', async () => {
    const einmal = await ergaenzt('1. e4 e5 2. Bc4 *', e);
    const nochmal = await ergaenzt(writeFile(einmal.games), e);
    expect(nochmal.r.stellungen).toBe(0);
    expect(nochmal.text).toBe(einmal.text);
  });
  it('behält Kommentare, seltene Gegnerzüge und Kapitel mit eigener Startstellung', async () => {
    const { text } = await ergaenzt('1. e4 { mein Text } 1... e5 (1... b6 2. d4) 2. Bc4 *\n\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e3 *\n', e);
    expect(text).toContain('mein Text');
    expect(text).toContain('1... b6 2. d4');
    expect(text).toContain('1. e3');
  });
  it('Obergrenze zählt nur neue Stellungen', async () => {
    const { r } = await ergaenzt('1. e4 e5 2. Bc4 *', einst({ modus: 'anzahl', anzahl: 3 }));
    expect(r.stellungen).toBe(3);
  });
  it('auch für Schwarz', async () => {
    const { text, r } = await ergaenzt('1. e4 c5 *', einst({ farbe: 'black', modus: 'abdeckung', tiefe: 1, abdeckung: 100, tiefer: false }));
    expect(text).toContain('1. e4');
    expect(text).toContain('c5');
    expect(text).not.toContain('1... e5');
    expect(r.stellungen).toBe(1); // Antwort auf den zweiten weißen Zug
  });
});

describe('Beenden', () => {
  it('liefert das bisher Erzeugte ohne unbeantwortete Gegnerzüge', async () => {
    let n = 0;
    const r = await erzeugen(einst({ modus: 'anzahl', anzahl: 500 }), { explore: (f) => (n++, zwei(f)), beenden: () => n > 30 });
    expect(r.beendet).toBe(true);
    expect(r.stellungen).toBeGreaterThan(3);
    expect(zaehlen(r.wurzel).eigene).toBeGreaterThanOrEqual(r.stellungen); // Zugumstellungen stehen zweimal im Baum
    const enden = (k: (typeof r)['wurzel']): boolean => k.kinder.every((c) => (c.kinder.length ? enden(c) : c.eigen));
    expect(enden(r.wurzel)).toBe(true);
  });
  it('wirkt auch, während Lichess pausiert, und Abbrechen verwirft weiterhin', async () => {
    let n = 0;
    let ende = false;
    const explore: Abhaengig['explore'] = async (f) => {
      if (++n > 20) {
        ende = true;
        throw new Abgebrochen();
      }
      return zwei(f);
    };
    const r = await erzeugen(einst({ modus: 'anzahl', anzahl: 500 }), { explore, beenden: () => ende });
    expect(r.beendet).toBe(true);
    expect(r.stellungen).toBeGreaterThan(0);
    n = 0;
    await expect(erzeugen(einst({ modus: 'anzahl', anzahl: 500 }), { explore: (f) => (n++, zwei(f)), abbruch: () => n > 20 })).rejects.toBeInstanceOf(Abgebrochen);
  });
});

describe('Stockfish und Lichess gleichzeitig', () => {
  /** wie in der App: je eine Schlange für Lichess und Stockfish */
  const schlange = (ms: number, z: { t: number }) => {
    let kette: Promise<unknown> = Promise.resolve();
    return <T,>(f: () => Promise<T>) => {
      // gemessene statt eingestellte Wartezeit: auf ausgelasteten Rechnern dauern 4 ms länger
      const p = kette.then(async () => {
        const t0 = performance.now();
        await new Promise((r) => setTimeout(r, ms));
        z.t += performance.now() - t0;
        return f();
      });
      kette = p.catch(() => {});
      return p;
    };
  };
  it('dauert deutlich kürzer als nacheinander und ergibt dasselbe', async () => {
    const e = einst({ modus: 'anzahl', anzahl: 25, vorausschau: 2 });
    const sf = async () => 0.5;
    const ohne = await erzeugen(e, { explore: zwei, sf });
    const z = { t: 0 };
    const li = schlange(4, z);
    const st = schlange(4, z);
    const t0 = performance.now();
    const mit = await erzeugen(e, { explore: (f) => li(() => zwei(f)), sf: () => st(sf) });
    expect(performance.now() - t0).toBeLessThan(z.t * 0.9);
    expect(mit.wurzel).toEqual(ohne.wurzel);
  });
});

describe('Schätzung der Stellungszahl', () => {
  const basis = { tiefer: false, start: '' } as const;
  it.each([
    ['white', 3, 50, 16], ['black', 3, 50, 35], ['white', 5, 50, 343], ['black', 5, 50, 843], ['white', 5, 80, 1560], ['black', 5, 80, 6819], ['white', 6, 80, 11413],
  ] as const)('Abdeckung %s bis Zug %i, %i %%: gezählt %i', (farbe, tiefe, abdeckung, gezaehlt) => {
    const n = schaetzung(einst({ ...basis, modus: 'abdeckung', farbe, tiefe, abdeckung }))!;
    expect(n / gezaehlt).toBeGreaterThan(0.5);
    expect(n / gezaehlt).toBeLessThan(2);
  });
  it('Wahrscheinlichkeit: trifft die Zählung, weniger bei seltener Variante', () => {
    const e = einst({ ...basis, modus: 'wahrscheinlich', farbe: 'white', einsVon: 1000 });
    expect(schaetzung(e)).toBe(638);
    expect(schaetzung(e, 0.1)).toBe(77);
    expect(schaetzung(einst({ modus: 'anzahl' }))).toBeNull();
  });
});

describe('Variante herauslösen', () => {
  it('nimmt die Züge bis dorthin ohne Abzweigungen und alles danach', () => {
    const g = parseFile('[Event "Alt"]\n[Orientation "white"]\n\n1. e4 e5 (1... c5 { Sizilianisch } 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 *')[0];
    const vorher = writeFile([g]);
    const neu = writeFile([varianteHeraus(g, g.moves.children[0].children.length > 1 ? wegZu(g, ['e4', 'c5']) : [], 'Sizi', 'white')]);
    expect(neu).toContain('[Event "Sizi"]');
    expect(neu.split('\n\n')[1].replace(/\s+/g, ' ').trim()).toBe('1. e4 c5 { Sizilianisch } 2. Nf3 ( 2. c3 d5 ) 2... d6 *');
    expect(writeFile([g])).toBe(vorher);
  });
});
function wegZu(g: ReturnType<typeof parseFile>[number], sans: string[]) {
  let n = g.moves as { children: { data: { san: string }; children: unknown[] }[] };
  return sans.map((s) => {
    const i = n.children.findIndex((c) => c.data.san === s);
    n = n.children[i] as typeof n;
    return i;
  });
}
describe('Kommentar', () => {
  it('nennt Anteil und Ausbeute', () => {
    expect(kommentarText({ san: 'e4', uci: 'e2e4', eigen: true, kinder: [], info: { ausbeute: 0.53, anteil: 0.4 } })).toBe('Ausbeute 53%, gespielt 40%');
  });
});
describe('Wenig Partien', () => {
  const maia: Abhaengig['maia'] = async (fen) => {
    const r = (await zwei(fen))!;
    return { zuege: r.moves.map((m, i) => ({ uci: m.uci, p: [0.7, 0.3][i] })), wdl: [0.4, 0.2, 0.4] } as never;
  };
  it('unter 30 Partien schätzt Maia, das steht auch im Kommentar', async () => {
    const duenn: Abhaengig['explore'] = async () => ({ white: 5, draws: 0, black: 5, moves: [] }) as unknown as ExplorerResult;
    const r = await erzeugen(einst({ modus: 'anzahl', anzahl: 2 }), { explore: duenn, maia });
    expect(r.stellungen).toBe(2);
    expect(kommentarText(r.wurzel.kinder[0])).toContain('Maia-Schätzung');
  });
  it('Gegnerzüge von Maia: ihre Anteile zählen', async () => {
    const r = await erzeugen(einst({ modus: 'anzahl', anzahl: 3, gegner: 'maia' }), { explore: zwei, maia });
    expect(r.wurzel.kinder[0].kinder[0].info?.anteil).toBeCloseTo(0.7);
  });
});
