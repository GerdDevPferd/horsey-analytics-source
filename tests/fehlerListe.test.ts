import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { haeufigsteFehler } from '../src/lib/fehlerListe';
import { parseFile } from '../src/lib/pgntree';
import type { GameEntry } from '../src/lib/games';
import type { LoadedRep } from '../src/lib/repertoires';

const rep = (name: string, zuege: string, color: 'white' | 'black' = 'white') => ({ name, color, file: { path: name + '.pgn' }, games: parseFile(`[Event "x"]\n\n${zuege} *\n`) }) as unknown as LoadedRep;
let nr = 0;
const partie = (moves: string, mehr: Partial<GameEntry> = {}) => ({ id: 'p' + ++nr, zeit_ms: nr, farbe: 'white', moves, ...mehr }) as GameEntry;
const kurz = (l: ReturnType<typeof haeufigsteFehler>) => l.map((r) => [r.name, r.partien, r.fehler.map((f) => `${f.san} ${f.games.length}/${f.gesamt} ${f.erwartet.map((e) => e.san)}`)]);

describe('Häufigste Fehler je Repertoire', () => {
  const spanisch = rep('Spanisch', '1. e4 e5 2. Nf3 Nc6 3. Bb5');
  const sizi = rep('Sizilianisch', '1. e4 c5 2. Nf3 d6 3. d4');

  it('zählt wiederholte Abweichungen beim passenden Repertoire, einmalige nicht', () => {
    const l = haeufigsteFehler([partie('e4 e5 Nf3 Nc6 Bc4'), partie('e4 e5 Nf3 Nc6 Bc4 Nf6'), partie('e4 e5 Nf3 Nc6 Bb5'), partie('e4 e5 Bc4')], [spanisch, sizi], 10);
    expect(kurz(l)).toEqual([['Spanisch', 4, ['Bc4 2/3 Bb5']], ['Sizilianisch', 0, []]]);
  });
  it('Zugumstellung zurück ins Repertoire ist keine Abweichung', () => {
    const ohne = rep('ohne', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 (3... c6) 4. Nf3 *\n\n[Event "y"]\n\n1. c4 e6 2. d4');
    // 1.d4 e6 2.c4 führt in die Stellung nach 1.c4 e6 2.d4
    expect(haeufigsteFehler([partie('d4 e6 c4'), partie('d4 e6 c4')], [ohne], 10)[0].fehler).toEqual([]);
  });
  it('schlechte Züge nach dem Repertoire-Ende nur ab der eingestellten Stärke', () => {
    const p = () => partie('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 Nxe5', { evals: [20, 20, 20, 20, 20, 20, 20, 20, -150] });
    const l = haeufigsteFehler([p(), p()], [spanisch], 10);
    expect(kurz(l)).toEqual([['Spanisch', 2, ['Nxe5 2/2 ']]]);
    expect(l[0].fehler[0].verlust).toBeCloseTo(15.2, 0);
    expect(haeufigsteFehler([p(), p()], [spanisch], 20)[0].fehler).toEqual([]);
  });
  it('schwarze Partien, Rochade und falsche Farbe', () => {
    const s = rep('Schwarz', '1. e4 e5 2. Nf3 Nf6 3. Bc4 Bc5 4. O-O O-O', 'black');
    const p = () => partie('e4 e5 Nf3 Nf6 Bc4 Bc5 O-O d6', { farbe: 'black' });
    const l = haeufigsteFehler([p(), p()], [s, spanisch], 10);
    expect(kurz(l)).toEqual([['Schwarz', 2, ['d6 2/2 O-O']], ['Spanisch', 0, []]]);
  });
  it('andere Eröffnung im ersten Zug zählt nirgends', () => {
    expect(kurz(haeufigsteFehler([partie('d4 d5'), partie('d4 d5')], [spanisch], 10))).toEqual([['Spanisch', 0, []]]);
  });
});
