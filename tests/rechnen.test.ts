import { describe, expect, it } from 'vitest';
import { fideAus, gesamt } from '../src/lib/fideSchaetzung';
import { spaltenZeilen } from '../src/lib/notation';
import { trainerZusammen } from '../src/lib/abgleich';
import { HILFE } from '../src/lib/hilfe';
import type { TrainerData } from '../src/lib/trainer';

describe('FIDE-Schätzung', () => {
  it('trifft die Stützpunkte und schätzt dazwischen, aber nicht außerhalb', () => {
    expect(fideAus('lichess', 'classical', 1800)?.wert).toBe(1680);
    expect(fideAus('lichess', 'classical', 1950)?.wert).toBe(1810);
    expect(fideAus('lichess', 'classical', 1000)).toEqual({ wert: null, zuNiedrig: true });
    expect(gesamt([]).wert).toBeNull();
  });
});

describe('Notation in Spalten', () => {
  it('Variante unterbricht die Zeile', () => {
    type N = { s: string; k: N[]; ply: number };
    const n = (s: string, ply: number, ...k: N[]): N => ({ s, k, ply });
    const start = n('', 0, n('e4', 1, n('e5', 2, n('Nf3', 3)), n('c5', 2)));
    const z = spaltenZeilen(start, { kids: (x) => x.k, weissAmZug: (x) => x.ply % 2 === 0, nummer: (x) => Math.floor(x.ply / 2) + 1, kom: () => '' });
    expect(z.map((x) => (x.art === 'z' ? `${x.nr} ${x.w?.s ?? '…'} ${x.b?.s ?? '…'}` : `(${x.vars.map((v) => v.s)})`))).toEqual(['1 e4 e5', '(c5)', '2 Nf3 …']);
  });
});

describe('Abgleich der Lernstände', () => {
  const stand = (karten: TrainerData['karten'], mehr = {}): TrainerData => ({ karten, tag: { datum: '2026-12-22', neu: 1, richtig: 1, falsch: 0 }, ...mehr });
  it('je Karte gewinnt die zuletzt geübte', () => {
    const a = stand({ x: { zuletzt: 10, intervall: 1 }, y: { zuletzt: 50, intervall: 5 } });
    trainerZusammen(a, stand({ x: { zuletzt: 20, intervall: 3 }, y: { zuletzt: 40, intervall: 2 }, z: { zuletzt: 1 } }));
    expect([a.karten.x.intervall, a.karten.y.intervall, 'z' in a.karten]).toEqual([3, 5, true]);
  });
  it('nach dem Zurücksetzen kommen alte Karten nicht wieder', () => {
    const a = stand({}, { zurueckgesetzt: 100 });
    trainerZusammen(a, stand({ x: { zuletzt: 20 }, 'taktik|1': { zuletzt: 20 } }));
    expect(Object.keys(a.karten)).toEqual(['taktik|1']);
  });
});

describe('Hilfe', () => {
  it('jeder Eintrag hat Deutsch und Englisch, jeder innere Verweis ein Ziel', () => {
    const ziele = new Set(HILFE.map((a) => a.a));
    for (const a of HILFE)
      for (const x of [a.de, a.en]) {
        expect(x.t && x.h, a.a).toBeTruthy();
        for (const m of x.h.matchAll(/href='#([\w-]+)'/g)) expect(ziele, `${a.a} → ${m[1]}`).toContain(m[1]);
      }
  });
});
