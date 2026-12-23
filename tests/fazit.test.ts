import { beforeEach, describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
  return new Map<string, unknown>();
});
vi.mock('../src/lib/db', () => ({
  get: async (k: string) => structuredClone(m.get(k)),
  set: async (k: string, v: unknown) => void m.set(k, JSON.parse(JSON.stringify(v))),
  del: async (k: string) => void m.delete(k),
  entries: async () => [...m],
  profilWert: async () => undefined,
}));
import * as FZ from '../src/lib/fazit.svelte';
import { zuordnen } from '../src/lib/fazitNachholen';
import { lineKnoten, START } from '../src/lib/analysis';
import { labelStat, teile, verlauf, zeilen } from '../src/lib/fazitStat';
import { FILTER_LEER, eigenesErgebnis, familie, passt, werte } from '../src/lib/analyseFilter';
import { metaAusPartie } from '../src/lib/partieMeta';
import { eintragZusammen } from '../src/lib/abgleich';
import type { Saved } from '../src/lib/analysis';
import type { GameEntry } from '../src/lib/games';

const partie = (id: string, x: Partial<GameEntry> = {}): GameEntry => ({ id, link: '', zeit_ms: new Date(2026, 10, 5, 23, 30).getTime(), farbe: 'white', gegner: 'Gegner', ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5', ...x });
const daten = () => m.get('fazits') as FZ.FazitDaten;
beforeEach(() => m.clear());

describe('Fazitsätze', () => {
  it('behält Labels beim Ändern des Satzes, auch wenn alles gleichzeitig kommt', async () => {
    await Promise.all([FZ.satzSetzen('a', ' Turm aktivieren '), FZ.labelAnlegen('Endspiel', 'a'), FZ.labelAnlegen('endspiel', 'a'), FZ.labelAnlegen('Zeitnot', 'a'), FZ.analyseMerken('a', 'x1')]);
    await FZ.satzSetzen('a', 'Turm früher aktivieren');
    expect(FZ.satzVon('a')).toMatchObject({ text: 'Turm früher aktivieren', analyse: 'x1' });
    expect(FZ.labelsVonSatz(FZ.satzVon('a')).map((l) => l.name)).toEqual(['Endspiel', 'Zeitnot']);
    expect(new Set(FZ.labelListe().map((l) => l.farbe)).size).toBe(2);
  });
  it('legt beim Umbenennen auf einen vorhandenen Namen zusammen', async () => {
    await FZ.satzSetzen('a', 'x');
    await FZ.labelAnlegen('Zeit', 'a');
    await FZ.labelAnlegen('Zeitnot', 'a');
    const zeit = FZ.labelListe().find((l) => l.name === 'Zeit')!.id;
    await FZ.labelUmbenennen(zeit, 'zeitnot');
    expect(FZ.labelsVonSatz(FZ.satzVon('a')).map((l) => l.name)).toEqual(['Zeitnot']);
    expect(daten().saetze.a.labels).toHaveLength(1);
  });
  it('leerer Text löscht, und der Abgleich bringt den Satz nicht zurück', async () => {
    await FZ.satzSetzen('a', 'x');
    const alt = structuredClone(daten());
    alt.saetze.b = { text: 'vom Handy', zeit: 5, seit: 5, labels: [] };
    await new Promise((r) => setTimeout(r, 3));
    await FZ.satzSetzen('a', '  ');
    expect(FZ.satzVon('a')).toBeUndefined();
    const [neu, n] = eintragZusammen('fazits', daten(), alt) as [FZ.FazitDaten, number];
    expect(n).toBe(1);
    expect(neu.saetze.a.weg).toBe(1);
    expect(neu.saetze.b.text).toBe('vom Handy');
  });
  it('tauscht den Satz im Kommentar aus und behält Übriges', () => {
    expect(FZ.imKommentar(undefined, undefined, 'neu')).toBe('neu');
    expect(FZ.imKommentar('Vorwort\nalt', 'alt', 'neu $& $1')).toBe('Vorwort\nneu $& $1');
    expect(FZ.imKommentar('Vorwort', undefined, 'neu')).toBe('Vorwort\nneu');
    expect(FZ.imKommentar('Vorwort\nalt', 'alt', '')).toBe('Vorwort');
  });
});

describe('Sätze aus älteren gespeicherten Analysen', () => {
  const an = (id: string, zuege: string[], c?: string, x: Partial<Saved> = {}): Saved => {
    const knoten = lineKnoten(START, zuege);
    if (c) knoten[0].c = c;
    return { id, name: '', knoten, akt: 0, dreh: false, zeit: 1, ...x };
  };
  it('erkennt die Partie an den Zügen, auch wenn die Analyse weitergeht', () => {
    const l = [an('kurz', ['e2e4'], 'x'), an('alt', ['e2e4', 'e7e5'], 'x'), an('neu', ['e2e4', 'e7e5', 'g1f3'], 'x', { zeit: 2 }), an('ohne', ['e2e4', 'e7e5']), an('hat', ['e2e4', 'e7e5'], 'x', { partie: 'b' })];
    expect(zuordnen(l, [partie('leer', { moves: '' }), partie('d4', { moves: 'd4 d5' }), partie('a')]).map((f) => [f.a.id, f.g.id])).toEqual([['neu', 'a'], ['alt', 'a']]);
  });
  it('lässt vorhandene und gelöschte Sätze stehen', async () => {
    await FZ.satzNachtragen('a', ' alt ', 5000, 'x1');
    await FZ.satzNachtragen('a', 'älter', 4000, 'x2');
    expect(FZ.satzVon('a')).toMatchObject({ text: 'alt', seit: 5000, analyse: 'x1' });
    await FZ.satzSetzen('a', '');
    await FZ.satzNachtragen('a', 'alt', 5000, 'x1');
    expect(FZ.satzVon('a')).toBeUndefined();
  });
});

describe('Auswertung der Labels', () => {
  const s = (labels: string[], x = {}): FZ.Satz => ({ text: 'x', zeit: 1, seit: new Date(2026, 11, 1).getTime(), labels, ...x });
  const l = zeilen(
    { a: s(['L1', 'L2']), b: s(['L1']), c: s([]), d: s(['L1']), e: s(['L1'], { weg: 1 }) },
    { a: partie('a'), b: partie('b', { ergebnis: '1/2-1/2', tempo: 'Rapid', zeit_ms: new Date(2026, 8, 1).getTime() }), c: partie('c', { farbe: 'black' }) },
  );
  it('zählt je Label nach Ergebnis und rechnet Punkte nur aus Partien mit Ergebnis', () => {
    const r = labelStat(l, ['L2', 'L1'], 'ergebnis');
    expect(r.map((x) => [x.id, x.n, x.punkte])).toEqual([['L1', 3, 75], ['L2', 1, 100], ['', 1, 0]]);
    expect(r[0].teile).toEqual({ S: 1, R: 1, '': 1 });
    expect(teile(l, 'ergebnis')).toEqual(['S', 'R', 'N', '']);
    expect(teile(l, 'tempo')).toEqual(['Blitz', 'Rapid', '']);
  });
  it('Verlauf lässt leere Monate nicht weg', () => {
    const v = verlauf(l, ['L1', 'L2']);
    expect(v.monate).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(v.werte).toEqual({ L1: [1, 0, 1, 1], L2: [0, 0, 1, 0] });
  });
});

describe('Partiedaten und Filter', () => {
  it('füllt Spieler, Wertung, Ergebnis und Ortsdatum', () => {
    const g = partie('a', { farbe: 'black', gegnerElo: 1700, eigeneElo: 1650, tc: '180+2' });
    expect(metaAusPartie(g, 'Ich')).toEqual({ event: 'Blitz', site: 'Lichess', date: '2026-11-05', white: 'Gegner', black: 'Ich', whiteElo: '1700', blackElo: '1650', result: '1-0', timeControl: '180+2', farbe: 'black' });
    expect(metaAusPartie(partie('b', { ergebnis: '*', tc: '-', plattform: 'chesscom' }), 'Ich')).not.toHaveProperty('result');
  });
  const a = (meta: Saved['meta'], x: Partial<Saved> = {}): Saved => ({ id: 'x', name: '', knoten: [], akt: 0, dreh: false, zeit: 1000, meta, ...x });
  it('filtert nach eigenem Ergebnis, Eröffnung, Zeitraum, Review und Fazit', () => {
    const x = a({ farbe: 'black', result: '0-1', opening: 'Sizilianisch: Najdorf', date: '2026-12-01', tags: 'Liga, Opfer' });
    const jetzt = new Date('2026-12-23').getTime();
    const p = (f: object, labels: string[] | null = null, y = x) => passt(y, { ...FILTER_LEER, ...f }, labels, jetzt);
    expect(eigenesErgebnis(x)).toBe('S');
    expect(eigenesErgebnis(a({ result: '0-1' }))).toBe('');
    expect(familie(x)).toBe('Sizilianisch');
    expect(p({ ergebnis: 'S', eroeffnung: 'Sizilianisch', tage: 30, tag: 'Opfer' })).toBe(true);
    expect(p({ ergebnis: 'N' })).toBe(false);
    expect(p({ tage: 30 }, null, a({}))).toBe(false);
    expect(p({ nur: 'review' })).toBe(false);
    expect(p({ nur: 'review' }, null, a({}, { review: { sek: 1, cp: { 0: 1 } } }))).toBe(true);
    expect(p({ nur: 'fazit' })).toBe(false);
    expect(p({ nur: 'fazit', label: 'L1' }, ['L1'])).toBe(true);
    expect(p({ label: 'L2' }, ['L1'])).toBe(false);
    expect(werte([x, x, a({})], (y) => [familie(y)])).toEqual([['Sizilianisch', 2]]);
  });
});
