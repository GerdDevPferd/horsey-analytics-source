// Auswertung › Zeit: Sieges- und Niederlagenserien
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { serien } from '../src/lib/serien';
import type { GameEntry } from '../src/lib/games';

/** S/R/N je Partie, eine Minute Abstand, abwechselnd Weiß und Schwarz */
const folge = (s: string, x: Partial<GameEntry> = {}): GameEntry[] =>
  [...s].map((e, i) => {
    const farbe = i % 2 ? 'black' : 'white';
    return { id: String(i), link: '', zeit_ms: 1e12 + i * 60000, farbe, gegner: 'x', ergebnis: e === 'R' ? '1/2-1/2' : e === '*' ? '*' : (e === 'S') === (farbe === 'white') ? '1-0' : '0-1', tempo: 'Blitz', plattform: 'lichess', moves: 'e4', ...x };
  });
const kurz = (l: GameEntry[]) => {
  const d = serien(l);
  return d && [d.aktuell, d.siege, d.niederlagen].map((s) => (s ? `${s.n}${s.art} ${s.erste.id}-${s.letzte.id}` : '–'));
};

describe('Serien', () => {
  it('findet die aktuelle und die längsten, unabhängig von der Reihenfolge der Daten', () => {
    const l = folge('SSSNNRSSNNNNS');
    expect(kurz(l)).toEqual(['1S 12-12', '3S 0-2', '4N 8-11']);
    expect(kurz(l.reverse())).toEqual(['1S 12-12', '3S 0-2', '4N 8-11']);
  });
  it('ein Remis beendet beide, bei Gleichstand gilt die neueste', () => {
    expect(kurz(folge('SSRSSR'))).toEqual(['1R 5-5', '2S 3-4', '–']);
  });
  it('überspringt abgebrochene Partien und Fernschach', () => {
    expect(kurz(folge('SS*S'))).toEqual(['3S 0-3', '3S 0-3', '–']);
    expect(serien(folge('SSS', { tempo: 'Correspondence' }))).toBeNull();
    expect(serien([])).toBeNull();
  });
});
