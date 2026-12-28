import { describe, expect, it } from 'vitest';
import { adresse, KOPF, TEILE, url } from '../src/lib/adressen';
import { HILFE } from '../src/lib/hilfe';

describe('Adressen', () => {
  it('macht alte deutsche Adressen englisch und lässt englische stehen', () => {
    const paare = [
      ['#trainer/spielen', '#trainer/play'],
      ['#games/tab-fazit', '#games/tab-takeaways'],
      ['#games/partie-AbC-12', '#games/game-AbC-12'],
      ['#analysis/partien', '#analysis/games'],
      ['#analysis/partie-cc-12/5', '#analysis/game-cc-12/5'],
      ['#positions/selten', '#positions/rare'],
      ['#hilfe/ueber', '#help/about'],
      ['#hilfe', '#help'],
      ['#suche', '#search'],
      ['#log/daten', '#log/data'],
    ];
    for (const [alt, neu] of paare) {
      expect(url(alt)).toBe(neu);
      expect(url(neu)).toBe(neu);
      expect(adresse(neu)).toBe(alt);
      expect(adresse(alt)).toBe(alt);
    }
  });
  it('rührt anderes nicht an', () => {
    for (const h of ['', '#start', '#trainer', '#report', '#games/filter-w-Italian%2FGame', '#access_token=a/b&state=c', '#trainer/constructor']) {
      expect(url(h)).toBe(h);
      expect(adresse(h)).toBe(h);
    }
  });
  it('ist in jedem Bereich eindeutig', () => {
    const hilfe = HILFE.map((x) => x.a);
    for (const [k, m] of [['', KOPF], ...Object.entries(TEILE)] as [string, Record<string, string>][]) {
      const namen = Object.values(m);
      expect(new Set(namen).size, k).toBe(namen.length);
      const intern = k === 'hilfe' ? hilfe : Object.keys(m);
      for (const n of namen) if (m[n] !== n) expect(intern, `${k}: ${n}`).not.toContain(n);
    }
    expect(Object.keys(TEILE.hilfe).filter((a) => !hilfe.includes(a))).toEqual([]);
  });
});
