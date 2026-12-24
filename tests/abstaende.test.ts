// Feste Abstände (Leon 24.12.): gap und margin nutzen nur die Stufen 4, 8, 16 und 32 px. 1 und 2 px sind für
// Linien und Abstände innerhalb einer Textzeile frei, ab 48 px geht es um Platzierung. Ausdrücke mit calc() usw. zählen nicht.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const ERLAUBT = new Set([0, 1, 2, 4, 8, 16, 32]);
const dateien = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? dateien(join(d, n)) : /\.(svelte|css)$/.test(n) ? [join(d, n)] : []));

it('Abstände nur in festen Stufen', () => {
  const fremd: string[] = [];
  for (const f of dateien('src'))
    for (const [, name, wert] of readFileSync(f, 'utf8').matchAll(/(?<![\w-])((?:row-|column-)?gap|margin(?:-[a-z]+)?)\s*:\s*([^;}"'`{\n]+)/g)) {
      if (wert.includes('(')) continue;
      for (const [, z, e] of wert.matchAll(/(-?\d+(?:\.\d+)?)(px|rem)\b/g)) {
        const px = Math.abs(+z) * (e === 'rem' ? 16 : 1);
        if (px < 48 && !ERLAUBT.has(px)) fremd.push(`${f}: ${name}: ${wert.trim()}`);
      }
    }
  expect(fremd).toEqual([]);
});
