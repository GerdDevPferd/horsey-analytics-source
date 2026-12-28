import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { eintragZusammen } from '../src/lib/abgleich';
import { pgnZuTabs } from '../src/lib/analysis';
import type { GamesData } from '../src/lib/games';
import * as P from '../src/lib/partieAufnahme';
import { aufnehmen, entfernen, geloeschte, istGeloescht } from '../src/lib/partieGeloescht';

const PGN = `[Event "Bezirksliga"]\n[Site "Köln"]\n[Date "2025.03.09"]\n[White "Beispiel, Anna"]\n[Black "Muster, Max"]\n[Result "1-0"]\n[WhiteElo "1712"]\n[BlackElo "1650"]\n[TimeControl "5400+30"]\n\n1. e4 e5 2. Nf3 (2. f4 exf4) 2... Nc6 { gut } 1-0\n\n[Event "Vereinsblitz"]\n[Date "2025.04.01"]\n[White "Schmidt, Eva"]\n[Black "Anna Beispiel"]\n[Result "0-1"]\n\n1. d4 d5 0-1\n`;
const tabs = pgnZuTabs(PGN);
const ich = new Set([P.namensKey('anna beispiel')]);

describe('Eigene Partien hinzufügen', () => {
  it('erkennt dich in beiden Schreibweisen des Namens', () => {
    expect(P.namenZaehlen(tabs.map((t) => t.meta))[0]).toMatchObject({ n: 2, key: 'anna beispiel' });
    expect(tabs.map((t) => P.farbeVon(t.meta, ich))).toEqual(['white', 'black']);
    expect(P.farbeVon({ white: 'A', black: 'B' }, ich)).toBeNull();
    expect(P.namensKey('Иванов, Пётр')).toBe(P.namensKey('Пётр Иванов'));
  });
  it('übernimmt Züge und Partiedaten', () => {
    const g = P.partieAus(tabs[0], 'white', 5)!;
    expect(g).toMatchObject({ plattform: 'eigen', gegner: 'Muster, Max', gegnerElo: 1650, eigeneElo: 1712, ergebnis: '1-0', tempo: 'Classical', tc: '5400+30', moves: 'e4 e5 Nf3 Nc6', evals: null });
    expect(g.meta).toMatchObject({ event: 'Bezirksliga', site: 'Köln', farbe: 'white' });
    expect(new Date(g.zeit_ms).getDate()).toBe(9);
    expect(P.partieAus(tabs[1], 'black', 5)).toMatchObject({ gegner: 'Schmidt, Eva', tempo: 'Blitz' });
    expect(P.hatAnmerkungen(tabs[0].knoten)).toBe(true);
    expect(P.hatAnmerkungen(tabs[1].knoten)).toBe(false);
    expect(P.partieAus(pgnZuTabs('[SetUp "1"]\n[FEN "7k/8/6K1/8/8/8/8/3Q4 w - - 0 1"]\n\n1. Qd8# 1-0')[0], 'white', 5)).toBeNull();
  });
  it('gibt derselben Partie dieselbe Kennung', () => {
    expect(P.partieAus(tabs[0], 'white', 1)!.id).toBe(P.partieAus(pgnZuTabs(PGN)[0], 'white', 2)!.id);
    expect(P.partieAus(tabs[0], 'white', 1)!.id).not.toBe(P.partieAus(tabs[1], 'black', 1)!.id);
    const li = pgnZuTabs('[Event "Rated blitz game"]\n[Site "https://lichess.org/AbCd1234"]\n[White "anna"]\n[Black "x"]\n[TimeControl "180+2"]\n\n1. e4 e5 *')[0];
    expect(P.partieAus(li, 'white', 1)).toMatchObject({ id: 'AbCd1234', plattform: 'lichess', konto: 'li:anna', tc: '180+2' });
    for (const x of ['https://lichess.org/study/AbCd1234', 'https://lichess.org/analysis', 'https://lichess.org/study', undefined]) expect(P.plattformId(x), x).toBeNull();
  });
  it('liest Umlaute aus alten und neuen Dateien', () => {
    expect(P.pgnText(new Uint8Array([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72]).buffer)).toBe('Müller');
    expect(P.pgnText(new TextEncoder().encode('Müller').buffer as ArrayBuffer)).toBe('Müller');
  });
  it('liest Bedenkzeiten in Sekunden und Minuten', () => {
    expect(['5400+30', '90+30', '90 min + 30 s', '15+10', '300', '40/7200:3600', '-', undefined].map(P.bedenkzeit)).toEqual(['5400+30', '5400+30', '5400+30', '900+10', '300+0', undefined, undefined, undefined]);
    expect(['90+30', '15+10', '3+2', '5'].map((timeControl) => P.tempoAus({ timeControl }))).toEqual(['Classical', 'Rapid', 'Blitz', 'Blitz']);
  });
});

describe('Partien löschen', () => {
  const g = P.partieAus(tabs[0], 'white', 5)!;
  const stand = (): GamesData => ({ partien: { [g.id]: g }, letzte_partie_ms: 0, letzte_cc_ms: 0 });
  it('merkt sich Gelöschtes und holt es zurück', () => {
    const d = stand();
    entfernen(d, [g.id, 'gibtsnicht'], 10);
    expect(d.partien).toEqual({});
    expect(istGeloescht(d, g.id)).toBe(true);
    expect(geloeschte(d)).toEqual([g]);
    aufnehmen(d, geloeschte(d), 20);
    expect(d.partien[g.id]).toBe(g);
    expect(istGeloescht(d, g.id)).toBe(false);
  });
  it('gleicht Löschen und Zurückholen zwischen Geräten ab, das Letzte gilt', () => {
    const weg = stand();
    entfernen(weg, [g.id], 10);
    const [a, n] = eintragZusammen('games', stand(), weg) as [GamesData, number];
    expect(a.partien).toEqual({});
    expect(n).toBe(1);
    // andersherum: hier gelöscht, drüben noch da, das ist keine Meldung wert
    const [b, m] = eintragZusammen('games', weg, stand()) as [GamesData, number];
    expect(b.partien).toEqual({});
    expect(m).toBe(0);
    const da = structuredClone(weg);
    aufnehmen(da, [g], 20);
    expect(Object.keys((eintragZusammen('games', weg, da)[0] as GamesData).partien)).toEqual([g.id]);
    expect(Object.keys((eintragZusammen('games', da, weg)[0] as GamesData).partien)).toEqual([g.id]);
  });
  it('nimmt beim Abgleich die zuletzt geänderten Partiedaten', () => {
    const neu = stand();
    neu.partien[g.id] = { ...g, ...P.felderAus({ ...g.meta, black: 'Neu' }, 'white'), geaendert: 9 };
    expect((eintragZusammen('games', stand(), neu)[0] as GamesData).partien[g.id].gegner).toBe('Neu');
    expect((eintragZusammen('games', neu, stand())[0] as GamesData).partien[g.id].gegner).toBe('Neu');
  });
});
