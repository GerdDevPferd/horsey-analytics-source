import { expect, test } from 'vitest';
import * as B from '../src/lib/feedbackBitte';

const TAG = 86_400_000;
test('zählt Zeit und Nutzungstage', () => {
  let x = B.zaehlen(B.zaehlen(B.leer(), 'Mo'), 'Mo');
  expect([x.s, x.tage]).toEqual([2 * B.TAKT, 1]);
  x = B.zaehlen(x, 'Di');
  expect(x.tage).toBe(2);
});
test('fällig nach 20 Minuten oder am dritten Tag, nie nach nur zwei Minuten', () => {
  const f = (s: number, tage: number) => B.faellig({ ...B.leer(), s, tage }, 0);
  expect([f(19 * 60, 2), f(20 * 60, 1), f(3 * 60, 3), f(2 * 60, 9)]).toEqual([false, true, true, false]);
});
test('höchstens zweimal, dazwischen eine Woche, nach Antwort oder Nein nie mehr', () => {
  const x = { ...B.leer(), s: 5000, n: 1, zuletzt: 0 };
  expect([B.faellig(x, 6 * TAG), B.faellig(x, 7 * TAG), B.faellig({ ...x, n: 2 }, 99 * TAG), B.faellig({ ...x, aus: true }, 99 * TAG)]).toEqual([false, true, false, false]);
});
