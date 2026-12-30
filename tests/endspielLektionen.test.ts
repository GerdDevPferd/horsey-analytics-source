import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSquare } from 'chessops/util';
import { alleLektionen } from '../src/lib/endspielLektionen';
import * as S from '../src/lib/endspielSchule';

const alle = alleLektionen().flatMap(({ l }) => l.uebungen.map((u, i) => ({ l, u, i, wo: S.uebungId(l, i) })));
const lektion = (id: string) => alleLektionen().find((x) => x.l.id === id)!.l;
const uebung = (id: string) => S.finde(id)!.u;

describe('Aufbau der Lektionen', () => {
  it('jede beginnt mit Vorübungen und wird stufenweise schwerer', () => {
    for (const { l } of alleLektionen()) {
      const st = l.uebungen.map((u) => u.stufe ?? 2);
      expect(st[0], l.id).toBe(1);
      expect(st, l.id).toContain(2);
      expect([...st].sort(), l.id).toEqual(st);
    }
  });
  it('jeder Schritt ist vollständig, in beiden Sprachen', () => {
    for (const { u, wo } of alle) {
      Chess.fromSetup(parseFen(u.fen).unwrap()).unwrap();
      for (const x of [u.text, u.auftrag, u.schluss, ...(u.antworten ?? []), ...(u.folge ?? []).map((f) => f.t)]) if (x) expect(x.de && x.en, wo).toBeTruthy();
      const art = S.artVon(u);
      if (art === 'felder') expect(u.richtig?.length && u.richtig.every((f) => parseSquare(f) !== undefined) && u.auftrag, wo).toBeTruthy();
      if (art === 'wahl') expect(u.antworten?.[u.loesung!] && u.auftrag && u.schluss, wo).toBeTruthy();
      if (art === 'folge') expect(u.folge?.[0].t, wo).toBeTruthy();
    }
  });
  it('Ids sind eindeutig, und der alte Fortschritt zeigt auf dieselben Stellungen', () => {
    expect(new Set(alle.map((x) => x.wo)).size).toBe(alle.length);
    for (const { wo, u } of alle) expect(S.finde(wo)?.u, wo).toBe(u);
    // Ids aus der ersten Fassung (Nummern), je Kapitel eine
    expect(uebung('matt-ls#0').fen).toBe('7k/8/5K2/5N2/8/8/8/2B5 w - - 0 1');
    expect(uebung('bauer-quadrat#1').fen).toBe('8/8/3k4/7P/8/8/8/K7 w - - 0 1');
    expect(uebung('turm-lucena#2').fen).toBe('1K6/1P6/2k5/8/8/8/r7/5R2 w - - 0 1');
    expect(uebung('dame-turm#2').fen).toBe('3k4/3r4/8/3K4/8/8/8/7Q w - - 0 1');
    expect(uebung('figur-gleich#0').fen).toBe('K7/8/P7/8/k1B5/7b/8/8 w - - 0 1');
  });
});

describe('Geführte Zugfolgen', () => {
  it('lassen sich alle von Anfang bis Ende durchspielen', () => {
    for (const { l, u, wo } of alle.filter((x) => x.u.art === 'folge')) {
      let s = S.neuerLauf(l, u);
      for (const [n, f] of u.folge!.entries()) {
        const st = S.folgeStand(u, s);
        expect(st.nr, wo).toBe(n);
        expect(st.zug, `${wo} ${f.z}`).toBeTruthy();
        s = { ...s, zuege: [...s.zuege, st.zug!] };
        const a = S.folgeStand(u, s).antwort;
        expect(!!a, `${wo} ${f.a}`).toBe(!!f.a);
        if (a) s = { ...s, zuege: [...s.zuege, a] };
      }
      expect(() => S.brett(s), wo).not.toThrow();
    }
  });
});

describe('Fortschritt', () => {
  it('Fragen kommen nicht zur Wiederholung, Zugfolgen und Spiele schon', () => {
    const f = S.vermerkeSchritt({}, 'bauer-quadrat#ecken', uebung('bauer-quadrat#ecken'), true, 3);
    expect(f['bauer-quadrat#ecken'].geschafft).toBe(1);
    expect(S.faellige(f, Date.now() + 1e12)).toEqual([]);
    const g = S.vermerkeSchritt({}, 'turm-lucena#bruecke', uebung('turm-lucena#bruecke'), true, 3);
    expect(S.faellige(g, Date.now() + 1e12)).toEqual(['turm-lucena#bruecke']);
  });
  it('„Weitermachen“ führt zum ersten offenen Schritt', () => {
    const l = lektion('matt-ls');
    expect(S.naechsterSchritt({}, l)).toBe(0);
    let d = S.vermerke({}, S.uebungId(l, 0), true, 3);
    d = S.vermerke(d, S.uebungId(l, 2), true, 3);
    expect(S.naechsterSchritt(d, l)).toBe(1);
  });
  it('„Matt in n“ gilt als verpasst, sobald es nicht mehr rechtzeitig geht', async () => {
    const l = lektion('matt-dame');
    const s = S.neuerLauf(l, { ...uebung('matt-dame#matt1') });
    expect(s.extra?.matt).toBe(1);
    s.zuege = ['g1g2'];
    const alt = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ category: 'loss', dtm: -8, moves: [] }))) as typeof fetch;
    try {
      await S.pruefe(s, async () => null as never);
    } finally {
      globalThis.fetch = alt;
    }
    expect([s.ende, s.grund]).toEqual(['verpasst', 'zuLang']);
  });
});
