import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { parsePgn } from 'chessops/pgn';
import { buildCards, type TrainerData } from '../src/lib/trainer';
import { buildIndex, checkGame, type GameEntry } from '../src/lib/games';
import { held, letzteAbweichung, type Angaben } from '../src/lib/startHeld';
import type { Stand } from '../src/lib/plan.svelte';
import type { LoadedRep } from '../src/lib/repertoires';

const games = [...parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O *')];
const rep = { name: 'W', color: 'white', games, file: { path: 'W.pgn' } } as unknown as LoadedRep;
const karten = buildCards([rep]);
const index = buildIndex([rep]);
const JETZT = Date.now();
const partie = (id: string, moves: string, vorTagen: number): GameEntry =>
  ({ id, moves, farbe: 'white', gegner: 'x', ergebnis: '1-0', tempo: 'blitz', plattform: 'lichess', link: '', zeit_ms: JETZT - vorTagen * 86_400_000 }) as GameEntry;
const daten = (faellig: Record<number, number> = {}, zuletzt = 0): TrainerData => ({
  karten: Object.fromEntries([...karten.keys()].map((k, i) => [k, { intervall: 9, faellig: JETZT / 1000 + (faellig[i] ?? 9) * 86400, zuletzt }])),
  tag: { datum: '', neu: 0, richtig: 0, falsch: 0 },
});
const a = (x: Partial<Angaben> = {}): Angaben => ({
  daten: daten(),
  karten,
  neuProTag: 20,
  partien: [],
  check: (g) => checkGame(g, index),
  luecken: 0,
  zeigt: { faellig: true, partien: true, luecken: true },
  jetzt: JETZT,
  ...x,
});
const ABW = partie('abw', 'e4 e5 Nf3 Nc6 Bc4', 1);

describe('Startseite: die eine Hauptsache', () => {
  it('zeigt fällige Stellungen zuerst, die früheste im Repertoire auf dem Brett', () => {
    const h = held(a({ daten: daten({ 1: -1, 3: -2 }), partien: [ABW], luecken: 5 }));
    expect(h).toMatchObject({ art: 'faellig', n: 2, farbe: 'white' });
    expect(h!.art === 'faellig' && h.karte.weg).toEqual(['e2e4', 'e7e5']);
  });

  it('zeigt sonst die letzte Abweichung mit Pfeilen', () => {
    expect(held(a({ partien: [partie('ok', 'e4 e5 Nf3', 0), ABW] }))).toMatchObject({
      art: 'abweichung', zug: 3, gespielt: 'Bc4', soll: ['Bb5'],
      pfeile: [{ von: 'f1', nach: 'b5', art: 'gut' }, { von: 'f1', nach: 'c4', art: 'schlecht' }],
    });
  });

  it('zeichnet die Rochade zum Zielfeld des Königs', () => {
    const h = letzteAbweichung(a({ partien: [partie('r', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 d3', 1)] }));
    expect(h?.pfeile[0]).toEqual({ von: 'e1', nach: 'g1', art: 'gut' });
  });

  it('lässt geübte, alte und ins Repertoire aufgenommene Abweichungen weg', () => {
    expect(letzteAbweichung(a({ partien: [ABW], daten: daten({}, JETZT / 1000) }))).toBeNull();
    expect(letzteAbweichung(a({ partien: [{ ...ABW, zeit_ms: JETZT - 40 * 86_400_000 }] }))).toBeNull();
    const alt = checkGame(ABW, index);
    expect(letzteAbweichung(a({ partien: [ABW], check: () => ({ ...alt, gespielt: 'Bb5' }) }))).toBeNull();
  });

  it('geht weiter zu neuen Stellungen, Lücken und der letzten Partie', () => {
    const leer: TrainerData = { ...daten(), karten: {} };
    expect(held(a({ daten: leer }))).toMatchObject({ art: 'neu', n: karten.size });
    const g = partie('ok', 'e4 e5 Nf3', 0);
    expect(held(a({ luecken: 3, partien: [g] }))).toEqual({ art: 'luecken', n: 3 });
    expect(held(a({ partien: [g] }))).toMatchObject({ art: 'partie', g });
    expect(held(a())).toBeNull();
  });

  it('achtet auf Abgewähltes', () => {
    const zeigt = { faellig: false, partien: false, luecken: false };
    expect(held(a({ daten: daten({ 0: -1 }), partien: [ABW], luecken: 3, zeigt }))).toBeNull();
  });
});

describe('Startseite: weiter im Trainingsplan', () => {
  const st = (art: Stand['a']['art'], fertig = false): Stand => ({ a: { id: art, art, ziel: 15, zeitraum: 'tag', tage: [] }, ziel: 15, uebertrag: 0, erledigt: fertig ? 15 : 0, fertig });
  const faellig = daten({ 1: -1 });

  it('Eröffnungen im Plan geschafft: nächste offene Aufgabe, auch wenn noch Stellungen fällig sind', () => {
    const plan = [st('taktik', true), st('eroeffnungen', true), st('frei'), st('partien'), st('endspiele'), st('buecher')];
    expect(held(a({ daten: faellig, partien: [ABW], plan }))).toMatchObject({ art: 'plan', ziel: '#trainer/endgames' });
  });
  it('Eröffnungen noch offen: erst die fälligen Stellungen', () => {
    expect(held(a({ daten: faellig, plan: [st('taktik'), st('eroeffnungen')] }))?.art).toBe('faellig');
    expect(held(a({ daten: faellig, plan: [st('taktik')] }))?.art).toBe('faellig');
  });
  it('nichts mehr zu üben: nächste Aufgabe, auch ohne Eröffnungen im Plan', () => {
    expect(held(a({ plan: [st('eroeffnungen'), st('taktik')] }))).toMatchObject({ art: 'plan', ziel: '#trainer/tactics' });
    expect(held(a({ plan: [st('taktik')] }))?.art).toBe('plan');
  });
  it('Plan geschafft oder kein Plan: wie bisher', () => {
    expect(held(a({ daten: faellig, plan: [st('eroeffnungen', true), st('taktik', true)] }))?.art).toBe('faellig');
    expect(held(a({ daten: faellig, plan: [] }))?.art).toBe('faellig');
  });
});
