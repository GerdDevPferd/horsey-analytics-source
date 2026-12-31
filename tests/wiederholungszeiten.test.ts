// Kommen Trainingskarten zur richtigen Zeit wieder? Funde aus der Prüfung vom 31.12.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/lib/options.svelte', () => ({ opt: {} }));
const speicher = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../src/lib/db', async (orig) => ({
  ...(await orig<object>()),
  get: async (k: string) => structuredClone(speicher.get(k)),
  set: async (k: string, v: unknown) => void speicher.set(k, structuredClone(v)),
  aendern: async (k: string, f: (a: unknown) => unknown) => {
    const neu = f(structuredClone(speicher.get(k)));
    if (neu !== undefined) speicher.set(k, structuredClone(neu));
  },
}));
import * as TR from '../src/lib/trainer';
import * as BL from '../src/lib/blunder';
import * as S from '../src/lib/endspielSchule';
import * as V from '../src/lib/vorteil';
import { inSekunden, inTagen, tageBis } from '../src/lib/faelligkeit';
import { trainerZusammen } from '../src/lib/zusammen';
import { eintragZusammen } from '../src/lib/abgleich';
import { zahlen, type TacticsData } from '../src/lib/tactics';

const TAG = 86400e3;
const jetztS = () => Date.now() / 1000;
const karte = (loesung = ['e2e4'], key = 'white|x') => ({ key, loesung, ordnung: 0, farbe: 'white' }) as TR.Card;
const karten = (c: TR.Card) => new Map([[c.key, c]]);
const leer = (): TR.TrainerData => ({ karten: {}, tag: { datum: '', neu: 0, richtig: 0, falsch: 0 } });
const am = (tag: number, h: number, min = 0) => vi.setSystemTime(new Date(2026, 5, tag, h, min));
const ueben = (d: TR.TrainerData, c: TR.Card, u = c.loesung[0]) => TR.answer(d, c, u) && TR.rate(d, c, 3);

beforeEach(() => {
  speicher.clear();
  vi.useFakeTimers();
  am(1, 20, 30);
});
afterEach(() => {
  TR.trEinst.fehlerSek = 60;
  vi.useRealTimers();
});

describe('Kalendertag', () => {
  it('nach einem Tag zählt der Tag, nicht die Uhrzeit', () => {
    const t = Date.now();
    expect(new Date(inTagen(t, 1))).toEqual(new Date(2026, 5, 2, 4));
    expect(new Date(inTagen(new Date(2026, 5, 2, 0, 30).getTime(), 1))).toEqual(new Date(2026, 5, 2, 4)); // nach Mitternacht: noch der 1.
    expect(inSekunden(t, 600)).toBe(t + 600e3);
    expect(inSekunden(t, 86400)).toBe(inTagen(t, 1));
    expect([tageBis(t, t + 60e3), tageBis(t, inTagen(t, 1)), tageBis(t, inTagen(t, 40))]).toEqual([0, 1, 40]);
  });
  it('heute 20:30 geübt ist morgen um 20 Uhr dran', () => {
    const d = leer();
    ueben(d, karte());
    am(2, 3);
    expect(TR.queue(d, karten(karte()), 20)).toEqual([]);
    am(2, 20);
    expect(TR.queue(d, karten(karte()), 20)).toHaveLength(1);
  });
});

describe('Eröffnungen', () => {
  it('Tageszähler gilt nur heute, auch ohne neues Laden', () => {
    const d = leer();
    ueben(d, karte());
    const c = karten(karte(['d2d4'], 'white|y'));
    expect(TR.counts(d, c, 1).newToday).toBe(0);
    am(2, 9);
    expect(TR.counts(d, c, 1).newToday).toBe(1);
    expect(TR.queue(d, c, 1)).toHaveLength(1);
    ueben(d, karte(['d2d4'], 'white|y'));
    expect(d.tag).toMatchObject({ datum: '2026-06-02', neu: 1, richtig: 1 });
  });
  it('vor dem fälligen Tag geübt bleibt der Termin, nach einem Fehler geht es weiter', () => {
    const d = leer();
    const c = karte();
    ueben(d, c);
    const vorher = d.karten[c.key].faellig;
    expect(TR.preview(d.karten[c.key])).toEqual({ 1: 0, 2: 1, 3: 1, 4: 1 });
    expect(ueben(d, c)).toBe(1);
    expect(d.karten[c.key]).toMatchObject({ intervall: 1, faellig: vorher, richtig: 2 });
    TR.answer(d, c, 'a2a3');
    expect(d.karten[c.key].intervall).toBe(0);
    expect(ueben(d, c)).toBe(1);
    // „Nochmal“ zählt auch vor dem Termin
    expect(TR.rate(d, c, 1)).toBe(0);
    expect(d.karten[c.key].faellig).toBeCloseTo(jetztS() + 60);
  });
  it('geänderter Zug: Karte ist dran und beginnt neu; der alte Zug gilt weiter, solange nichts geübt ist', () => {
    const d = leer();
    const alt = karte();
    d.karten[alt.key] = { intervall: 50, ease: 1.8, zuletzt: jetztS() - 5, faellig: jetztS() + 50 * 86400 };
    expect(TR.zuegeErgaenzen(d, karten(alt))).toBe(1);
    expect(TR.zuegeErgaenzen(d, karten(alt))).toBe(0);
    const neu = karte(['d2d4']);
    expect(TR.counts(d, karten(neu), 0)).toMatchObject({ due: 1, learned: 0 });
    expect(TR.stage(d.karten[alt.key], neu)).toBe('lern');
    expect(TR.counts(d, karten(alt), 0)).toMatchObject({ due: 0, learned: 1 });
    expect(TR.counts(d, karten(karte(['d2d4', 'e2e4'])), 0)).toMatchObject({ due: 0, learned: 1 });
    expect(TR.answer(d, neu, 'd2d4')).toBe(true);
    expect(TR.queue(d, karten(neu), 0)).toHaveLength(1); // noch nicht bewertet
    expect(TR.rate(d, neu, 3)).toBe(1);
    expect(d.karten[alt.key]).toMatchObject({ intervall: 1, ease: 2.5, zuege: ['e2e4', 'd2d4'] });
    expect(TR.queue(d, karten(neu), 0)).toEqual([]);
  });
  it('nachgetragene Züge überstehen das Zusammenführen', () => {
    const a = leer();
    const b = leer();
    a.karten.k = { intervall: 5, zuletzt: 7 };
    b.karten.k = { intervall: 5, zuletzt: 7, zuege: ['e2e4'] };
    expect(trainerZusammen(a, b)).toBe(0);
    expect(a.karten.k.zuege).toEqual(['e2e4']);
  });
  it('der Faktor erholt sich nach drei richtigen in Folge', () => {
    const d = leer();
    const c = karte();
    d.karten[c.key] = { intervall: 0, ease: 1.3, faellig: 0 };
    const e = Array.from({ length: 12 }, () => ((d.karten[c.key].faellig = 0), ueben(d, c), +d.karten[c.key].ease!.toFixed(2)));
    expect(e.slice(0, 4)).toEqual([1.3, 1.3, 1.45, 1.6]);
    expect(e[11]).toBe(2.5);
    TR.answer(d, c, 'a2a3');
    expect(d.karten[c.key]).toMatchObject({ serie: 0 });
  });
  it('höchstens ein Jahr, auch bei alten Karten', () => {
    const d = leer();
    const c = karte();
    d.karten[c.key] = { intervall: 313, ease: 2.5, faellig: 0, zuletzt: jetztS() - 313 * 86400 };
    expect(ueben(d, c)).toBe(365);
    d.karten[c.key] = { intervall: 783, ease: 2.5, zuletzt: jetztS() - 367 * 86400, faellig: jetztS() + 400 * 86400 };
    expect(TR.counts(d, karten(c), 0).due).toBe(1);
    expect(d.karten[c.key].intervall).toBe(783); // nur gelesen, nicht umgerechnet
  });
  it('Partien aus der Zeit vor dem Repertoire drücken den Faktor nicht', () => {
    const start = 'white|' + 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
    const c = karte(['e2e4'], start);
    const partie = (i: number, moves: string, status = 'abweichung', halbzuege = 0) => ({ id: 'g' + i, zeit_ms: Date.now() - (20 - i) * TAG, farbe: 'white' as const, moves, link: '', check: { status, halbzuege } });
    const d = leer();
    TR.applyGames(d, karten(c), Array.from({ length: 10 }, (_, i) => partie(i, 'd4 d5')));
    expect(d.karten[start]).toMatchObject({ ease: 2.5, intervall: 0, falsch: 10 });
    // im Trainer gelernt und dann abgewichen: zählt
    ueben(d, c);
    vi.setSystemTime(Date.now() + 30 * TAG);
    TR.applyGames(d, karten(c), [partie(19, 'd4 d5')]);
    expect(d.karten[start]).toMatchObject({ ease: 2.3, intervall: 0 });
    TR.applyGames(d, karten(c), [{ ...partie(21, 'e4 e5', 'ende', 1), zeit_ms: Date.now() }]);
    expect(d.karten[start]).toMatchObject({ intervall: 1, faellig: inTagen(Date.now(), 1) / 1000 });
  });
});

it('gelöschte Taktik zählt nicht als fällig', () => {
  const d = { partien: {}, aufgaben: { a: { id: 'a', art: 'verpasst' } }, geloescht: { b: {} } } as unknown as TacticsData;
  const k = { 'taktik|a': { faellig: 1 }, 'taktik|b': { faellig: 1 } };
  expect(zahlen(d, { stufe: 'locker', arten: ['verpasst'] } as never, k).faellig).toBe(1);
});

describe('Blunder finden, Besserer Zug', () => {
  const f = (id: string, zeit: number) => ({ id, ply: 1, partie: { zeit_ms: zeit } }) as unknown as BL.Fall;
  it('Fällige vor neuen, falsche zuerst', async () => {
    const st: BL.Staende = {};
    await BL.ergebnisMerken(st, 'finden', 'gut', true);
    await BL.ergebnisMerken(st, 'finden', 'falsch', false);
    const alle = [f('neu', 9), f('gut', 1), f('falsch', 1)];
    expect(BL.naechster(alle, st, 'finden')!.id).toBe('neu'); // falsch erst nach der eingestellten Zeit
    vi.setSystemTime(Date.now() + 61e3);
    expect(BL.naechster(alle, st, 'finden')!.id).toBe('falsch');
    am(2, 18);
    expect(BL.naechster(alle, st, 'finden', 'falsch')!.id).toBe('gut');
    expect(BL.anzahlFaellig(alle, st, 'finden')).toBe(3); // neue zählen mit
  });
  it('mehrmals hintereinander gelöst bleibt es bei morgen', () => {
    let e = BL.nachAntwort(undefined, true);
    for (let i = 0; i < 4; i++) e = BL.nachAntwort(e, true, Date.now() + i * 60e3);
    expect(e).toMatchObject({ n: 5, richtig: 5, serie: 1 });
    expect(BL.faelligAb(e)).toBe(inTagen(Date.now(), 1));
    am(2, 9);
    expect(BL.faelligAb(BL.nachAntwort(e, true))).toBe(inTagen(Date.now(), 3));
  });
  it('zweites Fenster und anderes Gerät gehen nicht verloren', async () => {
    const a = await BL.staendeLaden();
    await BL.ergebnisMerken(await BL.staendeLaden(), 'finden', 'x', true);
    await BL.ergebnisMerken(a, 'finden', 'y', true);
    expect(Object.keys(await BL.staendeLaden()).sort()).toEqual(['finden|x', 'finden|y']);
    expect(Object.keys(a).sort()).toEqual(['finden|x', 'finden|y']);
    const [neu, n] = eintragZusammen('blunder-stand', { 'finden|x': { n: 1, zuletzt: 1 } }, { 'finden|x': { n: 2, zuletzt: 5 }, 'besser|z': { n: 1, zuletzt: 2 } });
    expect(n).toBe(2);
    expect(neu).toMatchObject({ 'finden|x': { n: 2 }, 'besser|z': { n: 1 } });
  });
});

describe('Lektionen und Vorteil verwerten', () => {
  it('viermal hintereinander gelöst bleibt es bei morgen, am fälligen Tag geht es weiter', () => {
    let d: S.FortschrittDaten = {};
    for (let i = 0; i < 4; i++) d = S.vermerke(d, 'a', true, 3);
    expect(d.a).toMatchObject({ box: 1, faellig: inTagen(Date.now(), 1), geschafft: 4 });
    expect(S.vermerke(d, 'a', false, 0).a.box).toBe(0);
    am(2, 8);
    expect(S.vermerke(d, 'a', true, 3).a).toMatchObject({ box: 2, faellig: inTagen(Date.now(), 3) });
  });
  it('Speichern überschreibt keinen fremden Eintrag', async () => {
    speicher.set('es-schule', { fremd: { sterne: 3, versuche: 1, geschafft: 1, zuletzt: 1 } });
    const d = await S.aendereFortschritt((x) => S.vermerke(x, 'a', true, 3));
    expect(Object.keys(d).sort()).toEqual(['a', 'fremd']);
    expect(speicher.get('es-schule')).toEqual(d);
  });
  it('Vorteil verwerten: dieselbe Regel', () => {
    let d = { aufgaben: { a: { id: 'a' } } } as unknown as V.VorteilDaten;
    const l = { aufgabe: 'a', ende: 'gewonnen', hilfen: 0, zurueck: 0 } as V.Lauf;
    for (let i = 0; i < 3; i++) d = V.abschluss(d, l);
    expect(d.aufgaben.a).toMatchObject({ box: 1, faellig: inTagen(Date.now(), 1), geschafft: 3 });
  });
});

describe('Hinweis und Rückstand (Leon 31.12.)', () => {
  it('Figur gezeigt: höchstens Schwer, Zug gezeigt: Nochmal', () => {
    expect([0, 1, 2].map(TR.hoechstNote)).toEqual([4, 2, 1]);
    const d = leer();
    const c = karte();
    d.karten[c.key] = { intervall: 20, ease: 2.5, faellig: 0 };
    TR.answer(d, c, 'e2e4');
    expect(TR.rate(d, c, TR.hoechstNote(2) as 1)).toBe(0);
    expect(d.karten[c.key]).toMatchObject({ intervall: 0, ease: 2.3 });
    expect(TR.queue(d, karten(c), 0)).toEqual([]);
    vi.setSystemTime(Date.now() + 61e3);
    expect(TR.queue(d, karten(c), 0)).toHaveLength(1);
  });
  const viele = (n: number) => {
    const cards = new Map(Array.from({ length: n }, (_, i) => [`white|${i}`, { ...karte(['e2e4'], `white|${i}`), ordnung: i }]));
    const d = leer();
    // hinten im Repertoire am längsten überfällig
    for (const [k, c] of cards) d.karten[k] = { intervall: 5, ease: 2.5, faellig: jetztS() - 100 - c.ordnung * 86400, zuletzt: jetztS() - 200 * 86400 };
    return { d, cards };
  };
  it('bis 50 fällige in Repertoire-Reihenfolge, darüber das Älteste zuerst und vor neuen', () => {
    const a = viele(50);
    expect(TR.queue(a.d, a.cards, 20)[0]).toBe('white|0');
    const b = viele(60);
    b.cards.set('neu', { ...karte(['e2e4'], 'neu'), ordnung: -1 });
    const q = TR.queue(b.d, b.cards, 20);
    expect([q[0], q[1], q[60]]).toEqual(['white|59', 'white|58', 'neu']);
    expect(TR.queueAll(b.d, b.cards).slice(0, 2)).toEqual(['neu', 'white|59']);
  });
  it('gerade Falsches und geänderte Züge warten nicht hinter dem Rückstand', () => {
    const { d, cards } = viele(60);
    TR.answer(d, cards.get('white|3')!, 'a2a3');
    d.karten['white|7'] = { intervall: 50, zuege: ['d2d4'], zuletzt: jetztS() - 9e5, faellig: jetztS() + 9e6 };
    expect(TR.queue(d, cards, 0)[0]).toBe('white|7');
    vi.setSystemTime(Date.now() + 61e3);
    expect(TR.queue(d, cards, 0).slice(0, 3)).toEqual(['white|3', 'white|7', 'white|59']);
  });
  it('mit 400 fälligen und 10 am Tag kommt jede dran', () => {
    const { d, cards } = viele(400);
    const gesehen = new Set<string>();
    for (let tag = 0; tag < 60; tag++) {
      for (let i = 0; i < 10; i++) {
        const k = TR.queue(d, cards, 0)[0];
        gesehen.add(k);
        ueben(d, cards.get(k)!);
      }
      vi.setSystemTime(Date.now() + TAG);
    }
    expect(gesehen.size).toBe(400);
  });
});
