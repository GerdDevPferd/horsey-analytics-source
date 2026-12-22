import { beforeEach, describe, expect, it } from 'vitest';
import { autoAn, autoSetzen, benutzt, direkteReiter, unbenutzt } from '../src/lib/reiterNutzung';

const TAG = 86400000;
beforeEach(() => {
  const m = new Map<string, string>();
  globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
});

describe('selten benutzte Reiter', () => {
  it('erst nach zwei Wochen ohne Nutzung, gezählt ab dem ersten Start', () => {
    const t0 = 1e12;
    expect(unbenutzt('trainer|buch', t0)).toBe(false);
    expect(unbenutzt('trainer|buch', t0 + 13 * TAG)).toBe(false);
    expect(unbenutzt('trainer|buch', t0 + 15 * TAG)).toBe(true);
    benutzt('trainer|buch', t0 + 15 * TAG);
    expect(unbenutzt('trainer|buch', t0 + 16 * TAG)).toBe(false);
  });
  it('der erste Reiter und Häkchen bleiben, Abgewähltes bleibt weg', () => {
    const alle = ['a', 'b', 'c', 'd'];
    expect(direkteReiter(alle, {}, true, () => true)).toEqual(['a']);
    expect(direkteReiter(alle, { b: true }, true, () => true)).toEqual(['a', 'b']);
    expect(direkteReiter(alle, { c: false }, true, () => false)).toEqual(['a', 'b', 'd']);
    expect(direkteReiter(alle, {}, false, () => true)).toEqual(alle);
    expect(direkteReiter(alle, { a: false, b: false, c: false, d: false }, true, () => false)).toEqual(['a']);
  });
  it('lässt sich ausschalten', () => {
    expect(autoAn()).toBe(true);
    autoSetzen(false);
    expect(autoAn()).toBe(false);
  });
});
