// Speichern in zwei Fenstern: Jedes hat seine eigene Kopie im Speicher, keines darf die Einträge des anderen verlieren (Fund 12)
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/options.svelte', () => ({ opt: {} }));
const kv = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../src/lib/db', () => ({
  get: async (k: string) => structuredClone(kv.get(k)),
  set: async (k: string, v: unknown) => void kv.set(k, structuredClone(v)),
  aendern: async (k: string, f: (x: unknown) => unknown) => {
    const neu = f(structuredClone(kv.get(k)));
    if (neu !== undefined) kv.set(k, structuredClone(neu));
  },
  GLOBAL: new Set(),
}));
import * as TR from '../src/lib/trainer';
import * as TK from '../src/lib/tactics';
import * as A from '../src/lib/analysis';
import { loadGames, saveGames, type GameEntry } from '../src/lib/games';

const karte = (key: string) => ({ key, farbe: 'white', start: '', weg: [], loesung: ['e2e4'], kom: '', ordnung: 0, datei: 'x' }) as TR.Card;
beforeEach(() => {
  kv.clear();
  vi.useFakeTimers({ now: new Date(2026, 11, 30, 12) });
});

describe('zwei Fenster', () => {
  it('Trainer: Antworten beider Fenster bleiben, bewertete Karten auch', async () => {
    const a = await TR.loadData();
    const b = await TR.loadData();
    for (const k of ['a1', 'a2', 'a3']) TR.answer(a, karte(k), 'e2e4');
    await TR.saveData(a);
    vi.advanceTimersByTime(1000);
    TR.answer(b, karte('b1'), 'e2e4');
    expect(await TR.saveData(b)).toBe(3);
    // a bewertet erst jetzt; b kennt a1 schon ohne Bewertung und speichert danach noch einmal
    vi.advanceTimersByTime(1000);
    TR.rate(a, karte('a1'), 3);
    await TR.saveData(a);
    await TR.saveData(b);
    const d = await TR.loadData();
    expect(Object.keys(d.karten).sort()).toEqual(['a1', 'a2', 'a3', 'b1']);
    expect(d.karten.a1.intervall).toBe(1);
  });
  it('Trainer: Zurücksetzen gilt auch gegen ein Fenster mit dem alten Stand', async () => {
    const a = await TR.loadData();
    TR.answer(a, karte('a1'), 'e2e4');
    await TR.saveData(a);
    vi.advanceTimersByTime(1000);
    await TR.lernstandZuruecksetzen();
    expect((await TR.loadData()).tag.neu).toBe(0);
    await TR.saveData(a);
    expect((await TR.loadData()).karten).toEqual({});
  });
  it('Taktik: Löschen im einen Fenster und Ändern im anderen', async () => {
    await TK.taktikAendern((d) => Object.assign(d.aufgaben, { x: { id: 'x' }, y: { id: 'y' } }));
    await TK.taktikAendern((d) => {
      d.geloescht.x = d.aufgaben.x;
      delete d.aufgaben.x;
    });
    await TK.ersetzen({ id: 'x' } as TK.Aufgabe, { id: 'x', gekuerzt: true } as TK.Aufgabe);
    await TK.ersetzen({ id: 'y' } as TK.Aufgabe, { id: 'y', gekuerzt: true } as TK.Aufgabe);
    expect((await TK.loadTactics()).aufgaben).toEqual({ y: { id: 'y', gekuerzt: true } });
  });
  it('Partien: neue, bewertete und gelöschte aus dem anderen Fenster', async () => {
    const g = (id: string, x = {}) => ({ id, moves: 'e4 e5', ...x }) as unknown as GameEntry;
    const d = { partien: { p: g('p'), weg: g('weg') }, letzte_partie_ms: 5, letzte_cc_ms: 0 };
    await saveGames(d);
    const a = await loadGames();
    const b = await loadGames();
    b.partien.neu = g('neu');
    b.partien.p.evals_lokal = { 1: 20 };
    delete b.partien.weg;
    b.geloescht = { weg: { z: 9, weg: true, g: g('weg') } };
    b.letzte_partie_ms = 9;
    await saveGames(b);
    const p = a.partien.p;
    a.partien.p.evals_lokal = { 2: 30 };
    await saveGames(a);
    const x = await loadGames();
    expect(Object.keys(x.partien).sort()).toEqual(['neu', 'p']);
    expect(x.partien.p.evals_lokal).toEqual({ 1: 20, 2: 30 });
    expect(x.letzte_partie_ms).toBe(9);
    // auch im Speicher des ersten Fensters, mit denselben Objekten
    expect(Object.keys(a.partien).sort()).toEqual(['neu', 'p']);
    expect(a.partien.p).toBe(p);
  });
  it('Analysen: beide bleiben, gelöschte kommen nicht zurück', async () => {
    const an = (id: string, zeit: number) => ({ id, name: id, knoten: [], akt: 0, dreh: false, zeit }) as unknown as A.Saved;
    const t0 = Date.now() / 1000 - 10;
    await A.storeSaved([an('alt', t0)]);
    const a = await A.loadSaved();
    await A.storeSaved([...a, an('b', t0 + 1)]);
    await A.storeSaved([...a, an('a', t0 + 2)]);
    expect((await A.loadSaved()).map((x) => x.id).sort()).toEqual(['a', 'alt', 'b']);
    await A.geloeschtMerken('b');
    await A.storeSaved(a);
    expect((await A.loadSaved()).map((x) => x.id).sort()).toEqual(['a', 'alt']);
  });
});
