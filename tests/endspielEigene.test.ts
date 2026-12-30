// „Für dich zuerst“: Zuordnung von Stellungen zu Lektionen und Rangliste aus den eigenen Partien
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }) });
});
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import * as EE from '../src/lib/endspielEigene';
import { THEMEN } from '../src/lib/endspielPraxis';
import { KAPITEL } from '../src/lib/endspielLektionen';
import type { EsAufgabe } from '../src/lib/endgames';
import type { GameEntry } from '../src/lib/games';

const pos = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const zu = (fen: string, stark: 'white' | 'black', ich = stark) => EE.lektionZu(pos(fen), stark, ich);

describe('Lektion zu einer Stellung', () => {
  it('Turmendspiele nach Bauer und König', () => {
    expect(zu('1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', 'white')).toBe('turm-lucena');
    expect(zu('3k4/8/8/2KP4/8/r7/8/7R w - - 0 1', 'white', 'black')).toBe('turm-philidor');
    expect(zu('8/8/8/5k2/2P5/2K5/8/3R3r w - - 0 1', 'white')).toBe('turm-abschneiden');
    expect(zu('8/8/8/P4k2/8/2K5/8/R6r b - - 0 1', 'white', 'black')).toBe('turm-vancura');
    expect(zu('8/8/8/8/3k4/2p5/7R/4K3 w - - 0 1', 'white')).toBe('turm-bauer');
  });
  it('Bauernendspiele', () => {
    expect(zu('8/8/8/P7/8/8/6k1/2K5 b - - 0 1', 'white', 'black')).toBe('bauer-quadrat');
    expect(zu('8/8/8/8/3kp3/8/4K3/8 w - - 0 1', 'black', 'white')).toBe('bauer-opposition');
    expect(zu('8/8/5pk1/P5p1/6P1/5PK1/8/8 w - - 0 1', 'white')).toBe('bauer-entfernt');
  });
  it('Leichtfiguren, Damen, Matt', () => {
    expect(zu('8/4k3/2b5/3P4/3BK3/8/8/8 w - - 0 1', 'white')).toBe('figur-ungleich');
    expect(zu('8/4k3/2b5/3P4/3KB3/8/8/8 w - - 0 1', 'white')).toBe('figur-gleich');
    expect(zu('k7/8/8/P7/3B4/3K4/8/8 w - - 0 1', 'white')).toBe('figur-falscher-laeufer');
    expect(zu('8/8/8/8/3Q4/8/2p1K3/k7 b - - 0 1', 'white')).toBe('dame-bauer');
    expect(zu('8/8/8/3k4/8/8/8/R3K3 w - - 0 1', 'white')).toBe('matt-turm');
    expect(zu('8/3q4/8/3k4/8/8/P7/Q3K3 w - - 0 1', 'white')).toBe('');
  });
  it('kennt nur Lektionen, die es gibt', () => {
    const ids = new Set([...KAPITEL.flatMap((k) => k.lektionen.map((l) => l.id)), ...THEMEN.map((x) => x.id)]);
    for (const k of KAPITEL)
      for (const l of k.lektionen)
        for (const u of l.uebungen.filter((u) => (u.art ?? 'spiel') === 'spiel'))
          for (const c of ['white', 'black'] as const) {
            const x = zu(u.fen, c);
            expect(x === '' || ids.has(x), `${u.fen}: ${x}`).toBe(true);
          }
  });
});

// kurze Partie, die im Mittelspiel matt endet
const ZUEGE = 'e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Qe7 Qxe4 d6 d4 dxe5 dxe5 Nc6 Bb5 Bd7 Bxc6 Bxc6 Qxc6+ bxc6 O-O Qxe5 Re1 Qxe1#'.split(' ');
const partie = (x: Partial<GameEntry> = {}): GameEntry => ({ id: 'a', link: '', zeit_ms: 1, farbe: 'white', gegner: 'x', ergebnis: '1/2-1/2', tempo: 'Blitz', plattform: 'lichess', moves: '', evals: null, ...x }) as GameEntry;

describe('Partien', () => {
  it('ohne Endspiel gibt es keinen Fund', () => expect(EE.fundDerPartie(partie({ moves: ZUEGE.join(' ') }))).toBeNull());

  // Damenendspiel gegen Bauern aus lauter Abtausch
  const moves = 'e4 e5 d4 exd4 Qxd4 Nc6 Qe3 Nf6 Nc3 Bb4 Bd2 O-O O-O-O Re8 Bc4 Bxc3 Bxc3 Nxe4 Nf3 Nxc3 Qxe8+ Qxe8 bxc3 d6 Rhe1 Be6 Bxe6 fxe6 Nd4 Nxd4 Rxd4 Qf7 Rf4 Qxf4+ Kb2 Qxf2 Rxe6 Qxg2 Re7 Qxh2 Rxc7 Qh6 Rxb7 g6 Rxa7 Qf8 Rxa8 Qxa8 Kb3 Qd5+ Kb2 Kf7';
  const n = moves.split(' ').length;

  it('findet den letzten Fehler und zählt je Partie nur einen', () => {
    const evals = Array.from({ length: n }, () => -900);
    const ohne = EE.fundDerPartie(partie({ moves, evals, ergebnis: '0-1' }));
    expect(ohne?.fehler).toBeUndefined();
    // Schwarz: gewonnen, dann ein Fehler im Damenendspiel gegen Bauern, Ergebnis remis
    const e2 = [...evals];
    for (let i = n - 2; i < n; i++) e2[i] = 0;
    const f = EE.fundDerPartie(partie({ id: 'b', farbe: 'black', moves, evals: e2 }));
    expect(f?.fehler).toBeUndefined(); // Weiß hat gezogen, als die Bewertung kippte
    const e3 = [...evals];
    e3[n - 1] = 0;
    const g = EE.fundDerPartie(partie({ id: 'c', farbe: 'black', moves, evals: e3 }));
    expect(g?.fehler).toMatchObject({ art: 'gewinn', verlust: 0.5, ply: n - 1, lektion: 'dame-bauer' });
  });

  it('nimmt ohne Bewertungen den Fund aus den eigenen Endspielen', () => {
    const g = partie({ id: 'd', moves });
    const f: EE.Fund = { kapitel: ['turm'], lektionen: [] };
    const a = { fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', farbe: 'white', erwartet: 1, punkte: 0.5, halbzug: 90 } as EsAufgabe;
    expect(EE.mitAufgabe(g, f, a).fehler).toMatchObject({ lektion: 'turm-lucena', art: 'gewinn', verlust: 0.5 });
    expect(EE.mitAufgabe(g, f)).toBe(f);
  });

  it('Rangliste: ausgelassene Punkte vor Häufigkeit, Geübtes rückt nach unten', () => {
    const g = (id: string) => partie({ id });
    const fund = (lektion: string, art: 'gewinn' | 'remis', verlust: number): EE.Fund => ({ kapitel: ['turm'], lektionen: [], fehler: { lektion, kapitel: 'turm', art, verlust, ply: 80 } });
    const l = [
      { g: g('1'), f: fund('turm-abschneiden', 'gewinn', 0.5) },
      { g: g('2'), f: fund('turm-abschneiden', 'gewinn', 0.5) },
      { g: g('3'), f: fund('turm-vancura', 'remis', 0.5) },
      ...Array.from({ length: 9 }, (_, i) => ({ g: g('h' + i), f: { kapitel: ['bauern'], lektionen: ['bauer-rand'] } as EE.Fund })),
    ];
    const r = EE.rangliste(l);
    expect(r.map((x) => x.lektion)).toEqual(['turm-abschneiden', 'turm-vancura', 'bauer-rand']);
    expect(r[0]).toMatchObject({ partien: 2, gewinn: 2, remis: 0, punkte: 1 });
    expect(EE.rangliste(l, (x) => (x === 'turm-abschneiden' ? 20 : 0))[0].lektion).toBe('turm-vancura');
  });
});
