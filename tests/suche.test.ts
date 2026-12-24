import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OPTIONEN, REITER, passt } from '../src/lib/ziele';
import { KOPF, TEILE, url } from '../src/lib/adressen';

const lies = (p: string) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

describe('Suche für alles', () => {
  it('kennt jede Option aus Settings.svelte in der richtigen Gruppe', () => {
    let gruppe = '';
    const fehlt: string[] = [];
    let n = 0;
    const quelle = lies('views/Settings.svelte').replace(/class="lab">\s*\{t/g, 'class="lab">{t');
    for (const zeile of quelle.split('\n')) {
      gruppe = /id="g-(\w+)"/.exec(zeile)?.[1] ?? gruppe;
      const k = /class="lab">\{t\('([\w.]+)'\)/.exec(zeile)?.[1];
      if (!k) continue;
      n++;
      if (!OPTIONEN[gruppe]?.some(([x]) => x === k)) fehlt.push(`${gruppe}: ${k}`);
    }
    expect(n).toBeGreaterThan(40);
    expect(fehlt).toEqual([]);
  });

  it('kennt jeden Reiter und nur englische Adressen', () => {
    const da = REITER.map((z) => z.hash);
    for (const h of da) expect(url(h)).toBe(h);
    const soll = [
      ...Object.values(TEILE.trainer).filter((x) => x !== 'progress').map((x) => '#trainer/' + x),
      ...Object.values(TEILE.games).map((x) => '#games/' + x),
      ...Object.values(TEILE.positions).map((x) => '#positions/' + x),
      ...Object.values(KOPF).map((x) => '#' + x),
    ];
    expect(soll.filter((h) => !da.includes(h))).toEqual([]);
  });

  it('hat für jeden Namen einen deutschen und einen englischen Text', () => {
    const texte = lies('lib/i18n.svelte.ts');
    const keys = [...REITER.map((z) => z.k), ...Object.values(OPTIONEN).flat().map(([k]) => k), ...Object.keys(OPTIONEN).map((g) => 'op.g.' + g)];
    for (const k of new Set(keys)) expect(texte.match(new RegExp(`['"]${k.replace(/\./g, '\\.')}['"]:`, 'g'))?.length, k).toBe(2);
  });

  it('bewertet Treffer: genauer Name vor Wortanfang vor anderen Wörtern', () => {
    expect(passt('generator', 'Generator')).toBeGreaterThan(passt('generator', 'Repertoire-Generator'));
    expect(passt('dreh', 'Brett drehen')).toBeGreaterThan(0);
    expect(passt('drehen brett', 'Brett drehen')).toBeGreaterThan(0);
    expect(passt('loschen', 'Alle meine Daten löschen')).toBeGreaterThan(0);
    expect(passt('dunkel', 'Design', 'dunkel hell')).toBeGreaterThan(0);
    expect(passt('dunkel brett', 'Design', 'dunkel hell')).toBe(0);
  });
});
