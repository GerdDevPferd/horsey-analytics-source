import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { abweichungen, eroeffnungen, schwaechsteEroeffnung, teuersterZug, weitereFehler, wiederholteZuege } from '../src/lib/erstesErgebnis';
import { buildIndex } from '../src/lib/games';
import { epd } from '../src/lib/trainer';
import { parseFile } from '../src/lib/pgntree';
import type { LoadedRep } from '../src/lib/repertoires';

const uci = (sans: string) => {
  const pos = Chess.default();
  return sans.split(' ').map((s) => {
    const m = parseSan(pos, s)!;
    pos.play(m);
    return makeUci(m);
  });
};
const partie = (sans: string, w = true, e: number | null = 1) => ({ w, z: uci(sans), t: 0, e });
const rep = (zuege: string, color: 'white' | 'black') => ({ name: 'x', color, file: { path: 'x.pgn' }, games: parseFile(`[Event "x"]\n\n${zuege} *\n`) }) as unknown as LoadedRep;
const nach = (sans: string) => {
  const pos = Chess.default();
  for (const s of sans.split(' ')) pos.play(parseSan(pos, s)!);
  return epd(pos);
};

describe('Erstes Ergebnis', () => {
  const weiss = rep('1. e4 e5 2. Nf3 Nc6 3. Bb5 (3. Bc4) 3... Nf6 4. O-O', 'white');

  it('zählt nur, wer zuerst abweicht, und nennt die häufigste Stelle', () => {
    const r = abweichungen(
      [partie('e4 e5 Nf3 Nc6 d4'), partie('e4 e5 Nf3 Nc6 d4 exd4'), partie('e4 e5 Nf3 Nc6 Bc4'), partie('e4 c5 Nf3'), partie('d4 d5'), partie('e4 e5', false)],
      buildIndex([weiss]),
    );
    expect([r.partien, r.zuerst]).toEqual([5, 3]); // Schwarz hat kein Repertoire und zählt nicht
    expect([r.haeufigste!.san, r.haeufigste!.n, r.haeufigste!.gesamt, r.haeufigste!.besser.map((b) => b.san)]).toEqual(['d4', 2, 3, ['Bb5', 'Bc4']]);
  });
  it('Rochade steht im Repertoire', () => {
    expect(abweichungen([partie('e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4')], buildIndex([weiss])).zuerst).toBe(0);
  });
  it('Eröffnungen ohne Varianten, mit Punkten', () => {
    const tab = { [nach('e4 c5')]: 'Sicilian Defense', [nach('e4 c5 Nf3 d6')]: 'Sicilian Defense: Modern', [nach('e4 e5')]: "King's Pawn Game" };
    expect(eroeffnungen([partie('e4 c5 Nf3 d6 d4'), partie('e4 c5 c3', true, 0), partie('e4 e5 Nf3', true, null), partie('e4 c5 Nf3', false)], 'white', tab)).toEqual([
      { name: 'Sicilian Defense', n: 2, punkte: 50 },
      { name: "King's Pawn Game", n: 1, punkte: null },
    ]);
  });
  it('schwächste Eröffnung nur bei genug Partien und klarem Abstand', () => {
    const tab = { [nach('e4 c5')]: 'Sicilian Defense', [nach('d4 d5')]: "Queen's Pawn Game" };
    const viele = (n: number, siege: number, zug: string) => Array.from({ length: n }, (_, i) => partie(zug, false, i < siege ? 1 : 0));
    const sizi = viele(40, 24, 'e4 c5 Nf3');
    expect(schwaechsteEroeffnung([...sizi, ...viele(31, 10, 'd4 d5 c4')], tab)).toEqual({ name: "Queen's Pawn Game", n: 31, punkte: 32, farbe: 'black', schnitt: 48 });
    expect(schwaechsteEroeffnung([...sizi, ...viele(10, 1, 'd4 d5 c4')], tab)).toBeNull();
    expect(schwaechsteEroeffnung([...sizi, ...viele(31, 16, 'd4 d5 c4')], tab)).toBeNull();
  });
  it('findet den Zug mit dem größten Gesamtverlust und rechnet ihn nach', async () => {
    const spiele = [...Array(3)].flatMap(() => [partie('e4 e5 Qh5 Nc6 Bc4 g6'), partie('e4 e5 f3 d5', false)]);
    const zuege = wiederholteZuege(spiele);
    // ohne den ersten Zug von Weiß und ohne die Züge der Gegner
    expect(zuege.map((s) => s.san).sort()).toEqual(['Bc4', 'Qh5', 'd5', 'e5']);
    const qh5 = nach('e4 e5 Qh5');
    const bc4 = nach('e4 e5 Qh5 Nc6 Bc4');
    // Bc4 sieht nur bei kurzer Rechnung schlecht aus
    const bewerten = async (fen: string, ms: number) => {
      const e = fen.split(' ').slice(0, 4).join(' ');
      const p = (k: string) => k.split(' ').slice(0, 2).join(' ') === e.split(' ').slice(0, 2).join(' ');
      return { cp: p(qh5) ? -150 : p(bc4) && ms < 500 ? -900 : 0, best: 'a2a3' };
    };
    const weisse = zuege.filter((s) => s.farbe === 'white');
    const r = await teuersterZug(weisse, bewerten, () => {});
    expect([r!.san, r!.n, r!.besser[0].san]).toEqual(['Qh5', 3, 'a3']);
    expect(await teuersterZug(weisse, async () => ({ cp: 10, best: 'a2a3' }), () => {})).toBeNull();
  });
  it('weitere Fehler fürs Start-Repertoire: nur gründlich bestätigte, keine Ungenauigkeiten, nicht noch einmal den teuersten', async () => {
    const z = wiederholteZuege([...Array(3)].flatMap(() => [partie('e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6')])).filter((s) => s.farbe === 'white');
    const von = (san: string) => z.find((s) => s.san === san)!;
    // nach Bc4 klar schlechter, nach Qf3 leicht schlechter, nach Qh5 nur in der kurzen Rechnung
    const bewerten = async (fen: string, ms: number) => {
      const brett = (k: string) => fen.startsWith(k.split(' ').slice(0, 2).join(' '));
      return { cp: brett(nach('e4 e5 Qh5 Nc6 Bc4')) ? -300 : brett(nach('e4 e5 Qh5 Nc6 Bc4 g6 Qf3')) ? -70 : brett(nach('e4 e5 Qh5')) && ms < 500 ? -900 : 0, best: 'a2a3' };
    };
    const leer = { teuer: null, bestaetigt: [], verdacht: [] };
    expect((await weitereFehler(leer, z, bewerten)).map((s) => s.san)).toEqual(['Bc4']);
    const teuer = { ...von('Bc4'), verlust: 25 };
    expect(await weitereFehler({ teuer, bestaetigt: [teuer], verdacht: [] }, [von('Qf3')], bewerten)).toEqual([]);
  });
});
