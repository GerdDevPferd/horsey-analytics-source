// Auswertung › Überblick: nur zeigen, was die Zahl der Partien hergibt
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import * as KP from '../src/lib/kernpunkte';
import * as LC from '../src/lib/lc';
import type { GameEntry } from '../src/lib/games';

const TAG = 86_400_000;
const ENDE = Date.UTC(2026, 11, 20);
/** wiederholbare Zufallszahlen (mulberry32) */
function zufall(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Partien von heute zurück, zwei am Tag; Uhr nach Zug 20 im Mittel gleich */
function partien(n: number, saat: number, x: (i: number, r: () => number) => Partial<GameEntry> = () => ({})): GameEntry[] {
  const r = zufall(saat);
  return Array.from({ length: n }, (_, i) => {
    const farbe = r() < 0.5 ? 'white' : 'black';
    const uhr = Array.from({ length: 40 }, () => 90 + Math.round(40 * (r() - 0.5)));
    const g: GameEntry = { id: 'g' + i, link: '', zeit_ms: ENDE - Math.floor(i / 2) * TAG - (i % 2) * 3600e3, farbe, gegner: 'x', eigeneElo: 1500, gegnerElo: 1500, ergebnis: r() < 0.5 ? '1-0' : '0-1', tempo: 'Blitz', plattform: 'lichess', moves: 'e4 e5', tc: '180+2', uhr, aufZeit: r() < 0.1 };
    return { ...g, ...x(i, r) };
  });
}
/** Uhr des Spielers nach Zug 20 auf `s` Sekunden */
const uhrIch = (g: GameEntry, s: number) => (g.uhr![g.farbe === 'white' ? 38 : 39] = s);
const status = (s: 'abweichung' | 'ende') => ({ check: { status: s, halbzuege: 8 } });

describe('Überblick', () => {
  it('rechnet den p-Wert der t-Verteilung', () => {
    expect(KP.pWert(2.228, 10)).toBeCloseTo(0.05, 3);
    expect(KP.pWert(-1.96, 100000)).toBeCloseTo(0.05, 2);
    expect(KP.pWert(-3.29, 5000)).toBeCloseTo(0.001, 3);
    expect(KP.pWert(0, 5)).toBeCloseTo(1, 6);
  });
  it('sichert viele Vergleiche gemeinsam ab', () => {
    const l = [0.001, 0.02, 0.03, 0.9].map((p) => ({ p }));
    expect(KP.holm(l, 0.05).map((x) => x.p)).toEqual([0.001]);
    expect(KP.bh(l, 0.05).map((x) => x.p)).toEqual([0.001, 0.02, 0.03]);
    expect(KP.bh([{ p: 0.5 }], 0.05)).toEqual([]);
  });
  const finde = (l: GameEntry[], id: string) => KP.kernpunkte(l).aussagen.find((x) => x.id === id);

  it('schweigt bei reinem Zufall fast immer', () => {
    let laut = 0;
    for (let s = 1; s <= 60; s++) if (KP.kernpunkte(partien(400, s, (_, r) => status(r() < 0.5 ? 'abweichung' : 'neuerung'))).aussagen.length) laut++;
    expect(laut).toBeLessThanOrEqual(10);
  });
  it('durchgehend: Zeitrückstand, ohne Urteil', () => {
    const l = partien(500, 3);
    l.forEach((g) => uhrIch(g, 60));
    const uhr = finde(l, 'Blitz|uhr')!;
    expect(uhr).toMatchObject({ lage: 'durchgehend', gut: 0, sicher: true, basis: 180 });
    expect(uhr.gesamt.a).toBeLessThan(-14);
  });
  it('nicht mehr: Schwäche, die verschwunden ist, mit dem Zeitraum davor', () => {
    // 0–199 = die letzten 100 Tage, ab 11. September
    const l = partien(500, 3, (i, r) => status(r() < (i < 200 ? 0.5 : 0.85) ? 'abweichung' : 'neuerung'));
    const x = finde(l, 'Blitz|treue')!;
    expect(x).toMatchObject({ lage: 'vorbei', gut: 1 });
    expect(x.abschnitte.map((s) => s.zustand)).toEqual([-1, 0]);
    expect(x.zeigt).toBe(x.abschnitte[0]);
    expect(Math.abs(x.abschnitte[1].von - (ENDE - 100 * TAG))).toBeLessThan(35 * TAG);
    expect(x.verlauf.reduce((s, p) => s + p.n, 0)).toBe(500);
  });
  it('neu: fällt erst seit Kurzem auf', () => {
    const l = partien(500, 4, (i, r) => status(r() < (i < 200 ? 0.85 : 0.5) ? 'abweichung' : 'neuerung'));
    expect(finde(l, 'Blitz|treue')).toMatchObject({ lage: 'neu', gut: -1 });
  });
  it('wieder: eine Weile weg und jetzt zurück', () => {
    const l = partien(900, 6, (i, r) => status(r() < (i < 300 || i >= 600 ? 0.9 : 0.5) ? 'abweichung' : 'neuerung'));
    expect(finde(l, 'Blitz|treue')!.abschnitte.map((s) => s.zustand)).toEqual([-1, 0, -1]);
  });
  it('wenige Partien lassen nichts verschwinden', () => {
    // gleicher Rückstand, zuletzt aber nur eine Partie in der Woche
    const l = partien(460, 7, (i) => (i < 60 ? { zeit_ms: ENDE - i * 7 * TAG } : { zeit_ms: ENDE - 420 * TAG - Math.floor(i / 2) * TAG }));
    l.forEach((g) => uhrIch(g, 50 + (Number(g.id.slice(1)) % 7) * 5));
    expect(finde(l, 'Blitz|uhr')).toMatchObject({ lage: 'durchgehend' });
  });
  it('hält einen Wechsel der Bedenkzeit nicht für eine Veränderung', () => {
    // 3+2 mit Rückstand, 5+0 ohne; zuletzt fast nur noch 5+0
    const l = partien(500, 5, (i, r) => ({ tc: r() < (i < 200 ? 0.8 : 0.2) ? '300+0' : '180+2' }));
    l.forEach((g) => g.tc === '180+2' && uhrIch(g, 30));
    expect(finde(l, 'Blitz|uhr')?.lage ?? 'durchgehend').toBe('durchgehend');
  });
  it('rechnet stärkere Gegner heraus', () => {
    const g = partien(1, 1, () => ({ farbe: 'white', ergebnis: '1/2-1/2', gegnerElo: 1700 }))[0];
    expect(KP.ueberErwartung(g)!).toBeGreaterThan(20);
  });
  it('sagt bei wenigen Partien nichts und mischt Tempi nicht', () => {
    expect(KP.kernpunkte(partien(25, 1)).geprueft).toEqual([]);
    const e = KP.kernpunkte(partien(800, 2, (i) => ({ tempo: i % 2 ? 'Blitz' : 'Rapid' })));
    expect(e.partien).toEqual({ Blitz: 400, Rapid: 400 });
    expect(e.geprueft.filter((x) => x.kennzahl === 'uhr').length).toBe(2);
  });
  describe('Eröffnungen', () => {
    /** je die Hälfte Sizilianisch und Italienisch mit Weiß; ein Drittel der sizilianischen Partien im Alapin */
    const eroeffnungen = (alapin: number, sonst: number) =>
      partien(1200, 8, (i, r) => {
        const opening = i % 2 ? 'Italian Game' : i % 3 ? `Sicilian Defense: ${['Old Sicilian', 'Closed', 'Open, Najdorf'][i % 7 % 3]}` : 'Sicilian Defense: Alapin Variation, Barmen Defense';
        const quote = i % 2 ? 0.55 : i % 3 ? sonst : alapin;
        return { farbe: 'white', opening, ergebnis: r() < quote ? '1-0' : '0-1' };
      });
    const S = 'Blitz|eroeffnung|white|Sicilian Defense';
    const A = S + ': Alapin Variation, Barmen Defense';

    it('zählt in der übergeordneten alle Partien und lässt doppelte Gruppen weg', () => {
      const l = LC.eroeffnungenMitUnter(eroeffnungen(0.5, 0.5), 40);
      const n = Object.fromEntries(l.map((x) => [x.name, x.games.length]));
      expect(n['Sicilian Defense']).toBe(600);
      expect(n['Sicilian Defense: Alapin Variation, Barmen Defense']).toBe(200);
      // hätte genau dieselben Partien
      expect(n['Sicilian Defense: Alapin Variation']).toBeUndefined();
    });
    it('benennt, wenn es nur an der Untervariante liegt', () => {
      const l = eroeffnungen(0.12, 0.55);
      expect(finde(l, A)).toMatchObject({ gut: -1, unter: S });
      const x = finde(l, S)!;
      expect(x.gesamt.n).toBe(600);
      expect(x.ohne).toMatchObject({ namen: ['Sicilian Defense: Alapin Variation, Barmen Defense'], n: 400, art: 'daran' });
      expect(Math.abs(x.ohne!.a)).toBeLessThan(Math.abs(x.gesamt.a) / 2);
    });
    it('sagt es auch, wenn die übergeordnete ohne sie weiter auffällt', () => {
      const x = finde(eroeffnungen(0.1, 0.3), S)!;
      expect(x.ohne!.art).toBe('auch');
    });
  });
});
