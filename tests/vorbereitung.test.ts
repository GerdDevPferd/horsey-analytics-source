import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import * as V from '../src/lib/vorbereitung';
import { parsePgn } from 'chessops/pgn';
import { replay } from '../src/lib/opponent';
import { epd } from '../src/lib/trainer';
import type { DGame } from '../src/lib/derive';

const spiel = (n: number, zuege: string, w = false, e = 1): DGame[] => Array.from({ length: n }, () => ({ w, z: zuege.split(' '), e, t: 1 }));
const key = (zuege: string) => epd(replay(zuege ? zuege.split(' ') : []).pos);
const rep = (o: Record<string, string>) => new Map(Object.entries(o).map(([z, u]) => [key(z), new Set(u.split(' '))]));
const eins = () => 1;
const bau = (v: V.Vorbereitung, spiele: DGame[], r = REP) => V.plan(v, V.zaehle(spiele, false), r, 'white', eins);
const REP = rep({ '': 'e2e4', 'e2e4 c7c5': 'g1f3 c2c3', 'e2e4 e7e5': 'g1f3' });
const wege = (k: V.Karte[]) => k.map((x) => x.weg.join(' '));

describe('Vorbereitung', () => {
  const spiele = [...spiel(6, 'e2e4 c7c5 g1f3 e7e6'), ...spiel(3, 'e2e4 e7e5 g1f3 b8c6'), ...spiel(1, 'e2e4 d7d5'), ...spiel(5, 'd2d4 d7d5', true)];
  it('folgt dem Repertoire, wahrscheinlichste Linie zuerst, und findet Lücken', () => {
    const p = bau(V.leer(), spiele);
    expect(wege(V.uebbar(p))).toEqual(['', 'e2e4 c7c5', 'e2e4 e7e5']);
    expect(V.luecken(p).map((k) => [k.weg.join(' '), +k.p.toFixed(2)])).toEqual([['e2e4 c7c5 g1f3 e7e6', 0.6], ['e2e4 e7e5 g1f3 b8c6', 0.3]]);
    expect(V.uebbar(p)[1].loesung).toEqual(['g1f3', 'c2c3']);
  });
  it('seltene Züge zählen erst ab der Grenze oder wenn sie von Hand ergänzt sind', () => {
    expect(wege(bau({ ...V.leer(), min: 1 }, spiele).karten)).toContain('e2e4 d7d5');
    const v = V.gegnerZug(V.gegnerZug(V.leer(), key('e2e4'), 'd7d5', true), key('e2e4'), 'a7a6', true);
    expect(wege(bau(v, spiele).karten)).toEqual(expect.arrayContaining(['e2e4 d7d5', 'e2e4 a7a6']));
    expect(V.gegnerZug(V.gegnerZug(v, key('e2e4'), 'd7d5', false), key('e2e4'), 'a7a6', false).gegner).toEqual({});
  });
  it('der eigene Zug geht vor und lässt sich zurücknehmen; der Hauptzug braucht keinen Eintrag', () => {
    const k = key('e2e4 c7c5');
    const v = V.zugSetzen(V.leer(), REP, k, 'c2c3', 5);
    expect(bau(v, spiele).karten.find((x) => x.key === k)).toMatchObject({ loesung: ['c2c3'], quelle: 'eigen' });
    expect(v.zeit).toBe(5);
    expect(V.zugSetzen(v, REP, k, 'g1f3').zuege).toEqual({});
    expect(V.zugEntfernen(v, k).zuege).toEqual({});
  });
  it('Zugumstellung ergibt eine Karte mit der Summe der Wahrscheinlichkeiten', () => {
    const r = rep({ '': 'd2d4', 'd2d4 g8f6': 'c2c4', 'd2d4 e7e6': 'c2c4' });
    const p = bau(V.leer(), [...spiel(2, 'd2d4 g8f6 c2c4 e7e6'), ...spiel(2, 'd2d4 e7e6 c2c4 g8f6')], r);
    expect(V.luecken(p).map((k) => k.p)).toEqual([1]);
  });
  it('ohne Repertoire ist die Ausgangsstellung die erste Lücke', () => {
    expect(wege(V.luecken(V.plan(V.leer(), V.zaehle(spiele, false), undefined, 'white', eins)))).toEqual(['']);
  });
  it('Übungsstand gilt nur für den Zug, der geübt wurde', () => {
    const k = bau(V.leer(), spiele).karten[1];
    let v = V.antwort(V.leer(), k, true, 1);
    expect(V.sitzt(v, k)).toBe(true);
    expect(V.sitzt(V.antwort(v, k, false, 2), k)).toBe(false);
    v = V.zugSetzen(v, REP, k.key, 'c2c3');
    expect(V.sitzt(v, bau(v, spiele).karten[1])).toBe(false);
  });
  it('nach einem Fehler kommt die Stellung nach drei anderen wieder', () => {
    expect(V.nachFehler(['a', 'b', 'c', 'd', 'e'], 'a')).toEqual(['b', 'c', 'd', 'a', 'e']);
    expect(V.nachFehler(['a'], 'a')).toEqual(['a']);
  });
  it('PGN enthält alle Linien', () => {
    const g = parsePgn(V.alsPgn(bau(V.leer(), spiele), 'Gegen "X"', 'white'))[0];
    expect(g.headers.get('Orientation')).toBe('white');
    expect(g.moves.children[0].children.map((c) => c.data.san)).toEqual(['c5', 'e5']);
  });
  it('Abgleich: neuere Züge gewinnen, geübt zählt von beiden Geräten, Gelöschtes bleibt weg', () => {
    const s = (r: number, t: number) => ({ u: 'e2e4', r, t });
    const pc = { a: { ...V.leer(), zeit: 10, zuege: { x: 'e2e4' }, stand: { x: s(0, 1) } } };
    const handy = { a: { ...V.leer(), zeit: 5, stand: { x: s(1, 7), y: s(1, 3) } }, b: V.leer() };
    const [z, n] = V.zusammen(pc, handy);
    expect(z.a).toMatchObject({ zuege: { x: 'e2e4' }, stand: { x: s(1, 7), y: s(1, 3) } });
    expect(n).toBe(2);
    expect(V.zusammen(z, handy)[1]).toBe(0);
    const weg = { a: { ...V.leer(), zeit: 20, weg: true } };
    expect(V.zusammen(pc, weg)[0].a).toMatchObject({ weg: true, stand: {} });
    expect(V.zusammen(weg, pc)).toEqual([weg, 0]);
  });
});
