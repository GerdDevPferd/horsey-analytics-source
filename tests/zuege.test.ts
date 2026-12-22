import { beforeAll, expect, it } from 'vitest';
const g = globalThis as Record<string, unknown>;
g.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
let I: typeof import('../src/lib/i18n.svelte');
beforeAll(async () => {
  I = await import('../src/lib/i18n.svelte');
});
it('übersetzt Züge, aber keine Namen', () => {
  I.i18n.lang = 'de';
  I.i18n.enNotation = false;
  expect(I.zeigeZuege('1.Nf3 d5 2.Nbd2 Bxc3+ 3.R1e2 Qh4xe1 e8=Q')).toBe('1.Sf3 d5 2.Sbd2 Lxc3+ 3.T1e2 Dh4xe1 e8=D');
  expect(I.zeigeZuege('Bernd – Rafael, Nachbar')).toBe('Bernd – Rafael, Nachbar');
});
