import { expect, it } from 'vitest';
import { logZusammen } from '../src/lib/plan.svelte';

const T = '2026-12-25';
const eins = (a: object, b: object) => logZusammen({ [T]: { x: a } }, { [T]: { x: b } });

it('entferntes Häkchen bleibt weg, egal wer zusammenführt', () => {
  const an = { fertig: true, z: 1 };
  const aus = { z: 2 };
  expect(eins(an, aus)[0][T].x.fertig).toBeFalsy();
  expect(eins(an, aus)[1]).toBe(1);
  expect(eins(aus, an)[0][T].x.fertig).toBeFalsy();
  expect(eins(aus, an)[1]).toBe(0);
  expect(eins(aus, { fertig: true, z: 3 })[0][T].x.fertig).toBe(true);
});
it('Häkchen von vor der Umstellung (ohne Zeit) lässt sich entfernen', () => {
  expect(eins({ fertig: true }, { z: 2 })[0][T].x.fertig).toBeFalsy();
});
it('eingetragene Minuten lassen sich senken', () => {
  expect(eins({ sek: 1800, z: 1 }, { sek: 600, z: 2 })[0][T].x.sek).toBe(600);
});
it('gemessene Zeit: weiter das Größere', () => {
  expect(eins({ sek: 100 }, { sek: 60, fertig: true })[0][T].x).toEqual({ sek: 100, fertig: true });
});
