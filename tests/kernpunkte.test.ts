// Auswertung › Überblick: nur zeigen, was die Zahl der Partien hergibt
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import * as KP from '../src/lib/kernpunkte';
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
  it('schweigt bei reinem Zufall fast immer', () => {
    let laut = 0;
    for (let s = 1; s <= 60; s++) if (KP.kernpunkte(partien(400, s, (_, r) => status(r() < 0.5 ? 'abweichung' : 'ende'))).aussagen.length) laut++;
    expect(laut).toBeLessThanOrEqual(8);
  });
  it('findet Zeitrückstand (ohne Urteil) und weniger eigene Abweichungen (gut)', () => {
    const l = partien(500, 3, (i, r) => status(r() < (i < 150 ? 0.15 : 0.6) ? 'abweichung' : 'ende'));
    l.forEach((g) => uhrIch(g, 60));
    const e = KP.kernpunkte(l);
    const uhr = e.aussagen.find((x) => x.id === 's|Blitz|uhr')!;
    expect(uhr).toMatchObject({ gut: 0, sicher: true, basis: 180 });
    expect(uhr.a).toBeLessThan(-14);
    const ab = e.aussagen.find((x) => x.id === 't|Blitz|treue')!;
    expect(ab.gut).toBe(1);
    expect(ab.a).toBeGreaterThan(ab.b + 25);
    expect(ab.verlauf!.filter((p) => p.neu).length).toBeGreaterThan(0);
    expect(ab.verlauf!.reduce((s, p) => s + p.n, 0)).toBe(ab.nA + ab.nB);
  });
  it('hält einen Wechsel der Bedenkzeit nicht für eine Veränderung', () => {
    // 3+2 mit Rückstand, 5+0 ohne; zuletzt fast nur noch 5+0
    const l = partien(500, 5, (i, r) => ({ tc: r() < (i < 200 ? 0.8 : 0.2) ? '300+0' : '180+2' }));
    l.forEach((g) => g.tc === '180+2' && uhrIch(g, 30));
    const x = KP.kernpunkte(l).geprueft.find((y) => y.id === 't|Blitz|uhr')!;
    expect(Math.abs(x.diff)).toBeLessThan(5);
  });
  it('rechnet stärkere Gegner heraus: gleiche Punkte gegen Bessere sind mehr Leistung', () => {
    expect(KP.leistung(partien(1, 1, () => ({ farbe: 'white', ergebnis: '1-0', gegnerElo: 1700 }))[0])).toBe(2100);
    const g = partien(1, 1, () => ({ farbe: 'white', ergebnis: '1/2-1/2', gegnerElo: 1700 }))[0];
    expect(KP.ueberErwartung(g)!).toBeGreaterThan(20);
    const l = partien(600, 8, (i, r) => ({ farbe: 'white', ergebnis: r() < 0.5 ? '1-0' : '0-1', gegnerElo: i < 170 ? 1900 : 1500 }));
    expect(KP.kernpunkte(l).aussagen.find((x) => x.kennzahl === 'leistung')).toMatchObject({ gut: 1 });
  });
  it('sagt bei wenigen Partien nichts und mischt Tempi und Plattformen nicht', () => {
    expect(KP.kernpunkte(partien(25, 1)).geprueft).toEqual([]);
    const l = partien(800, 2, (i) => ({ tempo: i % 2 ? 'Blitz' : 'Rapid', plattform: i % 4 < 2 ? 'lichess' : 'chesscom' }));
    const e = KP.kernpunkte(l);
    expect(e.partien).toEqual({ Blitz: 400, Rapid: 400 });
    expect(new Set(e.geprueft.filter((x) => x.kennzahl === 'leistung').map((x) => x.id)).size).toBe(4);
  });
});
