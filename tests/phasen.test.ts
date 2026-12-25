// Auswertung › Phasen: Fehler je Phase, Ausgleich der Auswahl, Verlauf der Gewinnchance
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import * as PH from '../src/lib/phasen';
import type { GameEntry } from '../src/lib/games';

const partie = (x: Partial<GameEntry> = {}): GameEntry => ({ id: 'a', link: '', zeit_ms: 1, farbe: 'white', gegner: 'x', ergebnis: '1-0', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5 Nf3 Nc6 Bb5 a6', mittel: 4, evals: [20, 20, 20, 20, -300, -300], ...x });
const mal = (n: number, x: Partial<GameEntry>) => Array.from({ length: n }, () => partie(x));
const NL = { ergebnis: '0-1' };

describe('Phasen', () => {
  it('nimmt nur Partien, in denen jede Stellung bewertet ist', () => {
    expect(PH.ganzBewertet(partie())).toBe(true);
    expect(PH.ganzBewertet(partie({ evals: null }))).toBe(false);
    // nur die Messpunkte des Partien-Checks
    expect(PH.ganzBewertet(partie({ evals: null, evals_lokal: { 4: 10, 6: 20 } }))).toBe(false);
    // in der Review durchgerechnet, Schlussstellung offen
    expect(PH.ganzBewertet(partie({ evals: null, evals_lokal: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } }))).toBe(true);
  });
  it('zählt Fehler je Phase getrennt nach dir und dem Gegner', () => {
    // 3.Lb5 (Halbzug 5, Mittelspiel ab 4) kostet 300 Centibauern
    for (const farbe of ['white', 'black'] as const) {
      const w = PH.auswerten([partie({ farbe })]);
      const [er, mi] = PH.phasenFehler(w, [1], 'fehler');
      expect(er).toMatchObject({ phase: 'eroeffnung', ich: 0, er: 0, abZug: 1 });
      expect(mi).toMatchObject({ phase: 'mittelspiel', abZug: 3, ich: farbe === 'white' ? 100 : 0, er: farbe === 'white' ? 0 : 100, ichPartie: farbe === 'white' ? 1 : 0 });
      expect(Math.sign(mi.delta)).toBe(farbe === 'white' ? -1 : 1);
    }
  });
  it('rechnet zu viele analysierte Niederlagen heraus', () => {
    // alle: 50 Siege, 50 Niederlagen; analysiert: 10 Siege ohne Fehler, 30 Niederlagen mit Fehler
    const gut = { evals: [20, 20, 20, 20, 20, 20] };
    const bew = [...mal(10, gut), ...mal(30, NL)];
    const alle = [...bew, ...mal(40, { evals: null }), ...mal(20, { ...NL, evals: null })];
    const w = PH.auswerten(alle);
    expect(w).toHaveLength(40);
    const g = PH.gewichte(w, alle);
    expect(g.reduce((a, b) => a + b, 0)).toBeCloseTo(40);
    expect(PH.phasenFehler(w, w.map(() => 1), 'fehler')[1].ichPartie).toBeCloseTo(0.75);
    expect(PH.phasenFehler(w, g, 'fehler')[1].ichPartie).toBeCloseTo(0.5);
    expect(PH.anteile(w.map((x) => x.erg)).N).toBe(75);
  });
  it('gleicht auch das Tempo aus, aber nicht über eine Handvoll Partien', () => {
    const alle = [...mal(10, {}), ...mal(10, { tempo: 'Rapid' }), ...mal(20, { tempo: 'Rapid', evals: null })];
    const w = PH.auswerten(alle);
    const g = PH.gewichte(w, alle);
    expect(g[10] / g[0]).toBeCloseTo(3);
    const wenig = [...mal(10, {}), ...mal(2, { tempo: 'Rapid' }), ...mal(200, { tempo: 'Rapid', evals: null })];
    expect(new Set(PH.gewichte(PH.auswerten(wenig), wenig)).size).toBe(1);
  });
  it('lässt beendete Partien mit ihrem Ergebnis im Verlauf', () => {
    const lang = partie({ moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', evals: Array(10).fill(0) });
    const w = PH.auswerten([lang, partie(NL)]);
    const v = PH.chancenVerlauf(w, [1, 1]);
    expect(v.map((p) => p.zug)).toEqual([0, 1, 2, 3, 4]);
    expect(v[4]).toEqual({ zug: 4, alle: 25, S: 50, R: null, N: 0, laufen: 50 });
  });
});
