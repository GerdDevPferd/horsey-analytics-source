// Endspiele › Praxis: Vorrat, Ende beim Gewinnen und Halten, Fehlerwarnung, Zählung
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import pool from '../src/lib/endspielPraxisPool.json';
import * as P from '../src/lib/endspielPraxis';
import { faellige, naechsteFaellig } from '../src/lib/endspielSchule';
import { lektionZu } from '../src/lib/endspielEigene';

const vorrat = pool as P.Vorrat;
const pos = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

describe('Vorrat', () => {
  it('hat zu jedem Thema und Ziel genug gültige Stellungen, zu groß für die Tablebase', () => {
    expect(Object.keys(vorrat).sort()).toEqual(P.THEMEN.map((x) => x.id.slice(2)).sort());
    for (const x of P.THEMEN)
      for (const z of ['gewinn', 'remis'] as P.Ziel[]) {
        const l = vorrat[x.id.slice(2)][z === 'gewinn' ? 'g' : 'r'] ?? [];
        expect(l.length >= 20, `${x.id} ${z}: ${l.length}`).toBe(x.ziele.includes(z));
        expect(new Set(l).size).toBe(l.length);
        for (const k of l) {
          const p = pos(`${k} - - 0 1`);
          expect(p.turn).toBe(z === 'gewinn' ? 'white' : 'black');
          expect(p.isCheck()).toBe(false);
          expect(p.board.occupied.size()).toBeGreaterThan(5);
        }
      }
  });
  it('gibt neue Stellungen, in denen du am Zug bist', () => {
    for (let i = 0; i < 20; i++) {
      const l = P.neuerLauf(vorrat, 'p-turm-mehrbauer', i % 2 ? 'gewinn' : 'remis', i)!;
      expect(pos(l.start).turn).toBe(l.ich);
    }
    expect(P.neuerLauf(vorrat, 'p-turm-fluegel', 'gewinn', 0)).toBeNull();
  });
});

const L = (ziel: P.Ziel, stand: number[]): P.Lauf => ({ ...P.lauf('p-turm-fluegel', '8/5pk1/6p1/7p/7P/6P1/r4PK1/3R4 b - - 0 1', ziel), stand: Object.fromEntries(stand.map((x, i) => [2 * i + 1, x])) });

describe('Ende', () => {
  it('Halten: der Gegner bietet remis an, wenn du lange genug nicht schlechter stehst', () => {
    expect(P.pruefeEnde(L('remis', Array(14).fill(-20))).ende).toBe('');
    expect(P.pruefeEnde(L('remis', Array(15).fill(-20)))).toEqual({ ende: 'remis', grund: 'angebot' });
    expect(P.pruefeEnde(L('remis', [...Array(15).fill(-20), -120])).ende).toBe('');
    // etwas schlechter, aber seit 30 Zügen gehalten
    expect(P.pruefeEnde(L('remis', Array(29).fill(-120))).ende).toBe('');
    expect(P.pruefeEnde(L('remis', Array(30).fill(-120))).ende).toBe('remis');
    expect(P.pruefeEnde(L('gewinn', Array(30).fill(0))).ende).toBe('');
  });
  it('remis ist nur beim Halten geschafft', () => {
    expect(P.geschafft({ ...L('remis', []), ende: 'remis' })).toBe(true);
    expect(P.geschafft({ ...L('gewinn', []), ende: 'remis' })).toBe(false);
    expect(P.sterne({ ...L('remis', []), ende: 'remis', hilfen: 1 })).toBe(2);
  });
  it('nennt den Zug, nach dem es nicht mehr hält', () => {
    expect(P.verschenkt(L('remis', [-80, -150, -290]))).toBeNull();
    expect(P.verschenkt(L('remis', [-80, -350, -90]))).toBeNull();
    expect(P.verschenkt(L('remis', [-80, -350, -900]))).toBe(2);
  });
  it('zählt je Thema und Ziel, ohne Termin zur Wiederholung', () => {
    const d = P.abschluss(P.abschluss({}, { ...L('remis', []), ende: 'remis' }), { ...L('remis', []), ende: 'verloren' });
    expect(d[P.zaehlId('p-turm-fluegel', 'remis')]).toMatchObject({ versuche: 2, geschafft: 1 });
    expect(P.geuebt(d, 'p-turm-fluegel')).toBe(1);
    expect(faellige(d, Date.now() + 1e10)).toEqual([]);
    expect(naechsteFaellig(d)).toBeNull();
  });
});

describe('Zuordnung eigener Partien', () => {
  it('trifft das Thema der erzeugten Stellungen', () => {
    // Beim Turmendspiel mit Mehrbauer kann der Mehrbauer schon ein entfernter Freibauer sein, bei Leichtfiguren ist es eindeutig
    for (const id of ['turm-fluegel', 'laeufer-ungleich', 'springer-laeufer', 'qualitaet', 'dame-freibauer'])
      for (const k of [...(vorrat[id].g ?? []), ...(vorrat[id].r ?? [])]) {
        const p = pos(`${k} - - 0 1`);
        if (p.board.pawn.size() >= 5) expect(lektionZu(p, 'white', p.turn), k).toBe('p-' + id);
      }
    for (const k of vorrat['bauer-mehr'].g!) expect(['p-bauer-mehr', 'bauer-entfernt', 'bauer-durchbruch']).toContain(lektionZu(pos(`${k} - - 0 1`), 'white', 'white'));
  });
});
