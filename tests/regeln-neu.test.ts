import { erklaere } from '../packages/regel-engine/src/texte';
import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { pruefe, stufe, STUFEN, stellungsSchluessel, waehle, zuege, type Level } from '../packages/regel-engine/src/engine';

const pos = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const zug = (fen: string, level: Level, aus: string[] = [], verlauf?: string[]) => waehle(pos(fen), level, { zufall: false, aus, verlauf })!;
const plan = (e: { regel: string; p: Record<string, string | number> }) => (e.regel === 'plan' ? `plan:${e.p.plan}` : e.regel);

describe('Rule-Bot: neue Regeln', () => {
  it('Remis vermeiden: kein Patt und keine Wiederholung, wenn vorn', () => {
    const fen = '7k/8/5K2/6Q1/8/8/8/8 w - - 0 1';
    for (const l of [2, 5, 9] as Level[]) {
      const p = pos(fen);
      p.play(zug(fen, l).move);
      expect(p.isStalemate()).toBe(false);
    }
    const f2 = '4k3/pp6/8/8/8/8/PP3PPP/R3K3 w - - 0 1';
    const e = zug(f2, 9);
    const p = pos(f2);
    p.play(e.move);
    expect(zug(f2, 9, [], [stellungsSchluessel(p)]).uci).not.toBe(e.uci);
  });

  it('Quadratregel: der Freibauer läuft, wenn der König ihn nicht einholt', () => {
    expect(zug('8/8/8/P6k/8/8/8/K7 w - - 0 1', 8)).toMatchObject({ regel: 'quadratVor', uci: 'a5a6' });
    // Abwehr: der König muss ins Quadrat
    const e = zug('7k/8/8/8/p3K3/8/6P1/8 w - - 0 1', 8);
    expect(e.regel).toBe('quadratAbwehr');
    expect(e.uci).toMatch(/^e4d[345]$/);
  });

  it('Opposition', () => {
    expect(zug('8/4k3/8/8/3K4/4P3/8/8 w - - 0 1', 8)).toMatchObject({ regel: 'opposition', uci: 'd4e5' });
  });

  it('Tausch anbieten, wenn deutlich vorn', () => {
    const e = zug('3rk3/pp3ppp/8/8/8/8/PPP2PPP/R3R1K1 b - - 0 1', 9);
    expect(e.regel).not.toBe('tauschAnbieten');
    expect(plan(zug('3r2k1/1pq2ppp/p1p5/8/8/2B1Q2P/PPP2PP1/R5K1 w - - 0 1', 5))).toBe('tauschAnbieten');
  });

  it('Freibauern wandeln sich um, sobald es geht', () => {
    expect(zug('3Q4/1P6/8/2B5/P7/3K3p/6k1/8 w - - 1 44', 9).uci).not.toBe('a4a5');
    expect(zug('8/1P4k1/8/8/P7/3K4/8/8 w - - 0 1', 5).uci).toBe('b7b8q');
  });

  it('Rückständiger Bauer wird angegriffen', () => {
    // d6 rückständig: c5 und e5 stehen weiter vorn, e4 beherrscht d5
    const e = zug('3q1rk1/pp3ppp/3p4/2p1p3/2P1P3/8/PP2QPPP/5RK1 w - - 0 1', 7);
    expect(plan(e)).toBe('plan:rueckstaendig');
  });

  it('Eröffnungsbuch: ausgelost nach Zahl der Linien, nur auf dem obersten Level', () => {
    const n: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      const e = waehle(Chess.default(), 9, { zufall: true, rng: () => (i + 0.5) / 1000 })!;
      n[e.uci] = (n[e.uci] ?? 0) + 1;
    }
    expect(Object.keys(n).sort()).toEqual(['c2c4', 'd2d4', 'e2e4', 'g1f3']);
    expect(n.e2e4).toBeGreaterThan(n.d2d4);
    expect(n.d2d4).toBeGreaterThan(n.c2c4);
    expect(n.c2c4).toBeGreaterThan(n.g1f3);
    expect(waehle(Chess.default(), 8, { zufall: false })!.regel).not.toBe('buch');
  });

  it('jeder Zug ist legal, auf jeder Stufe', () => {
    const p = Chess.default();
    for (let i = 0; i < 60 && !p.isEnd(); i++) {
      const e = waehle(p, ((i % 9) + 1) as Level, { zufall: false })!;
      expect(p.isLegal(parseUci(e.uci)!)).toBe(true);
      p.play(e.move);
    }
  });

  it('Begründung: Zurückschlagen ist keine Kombination', () => {
    // Leon 25.12.: 9...exd4 10.Sxd4 hieß „Hinlenkung … gewinnt mindestens 1 Punkt“
    const p = Chess.fromSetup(parseFen('r1bq1rk1/1ppp1pp1/1pn2n1p/8/3pP3/2N2N2/PPP1BPPP/R2Q1RK1 w - - 0 10').unwrap()).unwrap();
    for (const s of STUFEN.filter((x) => x.level >= 2)) {
      const e = waehle(p, s.level, { zufall: false, aus: s.aus, pruefTiefe: s.pruefTiefe, nachsicht: s.nachsicht })!;
      expect(e.uci).toBe('f3d4');
      expect(e.regel).toBe('angreiferSchlagen');
    }
    // Schlägt der bedrohte Turm selbst einen Bauern, zieht er weg; geschlagen wird nicht der Angreifer
    const t = Chess.fromSetup(parseFen('7r/pkp3p1/1pb1Bp1p/4P3/7P/P1P5/3r2P1/R1B1R1K1 b - - 3 20').unwrap()).unwrap();
    expect(waehle(t, 5, { zufall: false })!).toMatchObject({ uci: 'd2g2', regel: 'wegziehen' });
    // echte Gabel bleibt eine Taktik
    const g = Chess.fromSetup(parseFen('r2qkbnr/pbpp1p1p/6p1/1p2p3/3n2P1/P3P2N/1PPB1P1P/RN1QKBR1 b Qkq - 2 7').unwrap()).unwrap();
    expect(waehle(g, 5, { zufall: false })!).toMatchObject({ uci: 'd4f3', regel: 'taktik' });
  });

  it('zieht im gewonnenen Endspiel nicht hin und her', () => {
    // Leon 25.12.: Schwarz mit Qualität mehr zog zehnmal Kf7 „König zur Mitte“ und Kg8 „Bauern angreifen“
    const p = Chess.fromSetup(parseFen('2r3k1/1p4pp/p3p3/4B3/8/PP4P1/4KP1P/8 b - - 0 29').unwrap()).unwrap();
    // f2 und h2 sind gedeckt: kein lohnender Angriff, der Turm geht auf die 7. Reihe
    expect(waehle(p, 9, { zufall: false })!).toMatchObject({ uci: 'c8c2', regel: 'plan' });
    const verlauf = [stellungsSchluessel(p)];
    const spiele = (u: string) => { p.play(parseUci(u)!); verlauf.push(stellungsSchluessel(p)); };
    for (const u of ['c8f8', 'a3a4', 'g8f7', 'b3b4']) spiele(u);
    for (const s of STUFEN.filter((x) => x.level >= 4)) {
      const e = waehle(p, s.level, { zufall: false, aus: s.aus, pruefTiefe: s.pruefTiefe, nachsicht: s.nachsicht, verlauf })!;
      // zählt die Stellung, darf der Turm auf die offene Linie zurück: Mit dem König auf f7 ist das eine neue Aufstellung
      expect(s.nachsicht === undefined ? ['f7g8', 'f8c8'] : ['f7g8'], `Stufe ${s.nr}`).not.toContain(e.uci);
    }
    // Bei gleichem Material darf er abwarten: Der König hält das Feld, statt nach c2 zurückzuweichen
    const g = Chess.fromSetup(parseFen('8/8/p7/3k1p1p/1p5P/1P1K2P1/P7/8 w - - 4 36').unwrap()).unwrap();
    const weg = [stellungsSchluessel(g)];
    for (const u of ['d3e3', 'd5e5', 'e3d3', 'e5d5']) { g.play(parseUci(u)!); weg.push(stellungsSchluessel(g)); }
    expect(waehle(g, 9, { zufall: false, verlauf: weg })!.uci).toBe('d3e3');
  });

  it('zählt Wiederholungen in der Prüfung als Remis: meidet sie vorn, sucht Dauerschach hinten', () => {
    const zieh = (fen: string, vorher: string[] = []) => {
      const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      const verlauf = [stellungsSchluessel(p)];
      for (const u of vorher) { p.play(parseUci(u)!); verlauf.push(stellungsSchluessel(p)); }
      const s = STUFEN[12];
      return waehle(p, s.level, { zufall: false, aus: s.aus, pruefTiefe: s.pruefTiefe, nachsicht: s.nachsicht, verlauf })!;
    };
    // Lichess 25.12. (LhYYAHpe): mit Läufer und Bauern mehr pendelte der Turm a7–a8, weil Ke2 0,2 Bauern „schlechter“ war
    const p = zieh('5k2/R4p2/8/3pP3/1P1r3P/P1rB3R/5K2/8 w - - 9 41', ['a7a8', 'f8g7', 'a8a7', 'g7f8']);
    expect(p.uci).not.toBe('a7a8');
    // Dauerschach des Gegners in Sicht (kein tieferes Rechnen, 6 Halbzüge)
    const d = zieh('8/6pk/1p3r1p/2p5/2P1P3/4qPRP/3p4/6RK b - - 1 33');
    expect(d.uci).toBe('g7g5');
    expect(d.pruefung!.art).toBe('dauerschach');
    expect(erklaere(d, 'de')).toContain('wiederholt sich die Stellung');
    // Im Nachteil rettet ihn das Dauerschach
    const r = zieh('8/3Q3p/1r1b1ppk/1p6/2p1Pp2/6P1/P5KP/8 w - - 0 36');
    expect(r).toMatchObject({ uci: 'd7h3', pruefung: { art: 'rettet' } });
    expect(erklaere(r, 'en')).toContain('holds a draw by repetition');
  });
});

describe('Rule-Bot: Prüfung vom 31.12.', () => {
  const auf = (fen: string, nr: number) => { const s = stufe(nr); return waehle(pos(fen), s.level, { zufall: false, aus: s.aus, pruefTiefe: s.pruefTiefe, nachsicht: s.nachsicht })!; };
  const nach = (fen: string, uci: string) => { const p = pos(fen); p.play(parseUci(uci)!); return p; };

  it('lässt auf den Stufen mit Punkten kein Matt in einem Zug zu, solange es anders geht', () => {
    for (const [nr, fen] of [
      [9, '8/3N2kp/2Rb3p/4p3/pP5P/P2bK1P1/1q3P2/8 w - - 0 1'],
      [8, 'r1b1k1nr/pppqpp1p/7b/6p1/2Pn4/5N2/PP2PPPP/RNB1KB1R w KQkq - 0 1'],
      [9, '8/p3Q1pk/7p/8/2PbP3/5PpP/3r4/6K1 w - - 0 1'],
    ] as [number, string][]) {
      const a = nach(fen, auf(fen, nr).uci);
      expect(zuege(a).some((m) => { const b = a.clone(); b.play(m); return b.isCheckmate(); }), `${nr} ${fen}`).toBe(false);
    }
  });
  it('nennt einen Zug nur „decken“, wenn er deckt', () => {
    // f3–g4 verstellt die Linie des Turms zu h4
    const e = zug('B6r/3nb2p/1p4p1/8/2kpN1NP/5R2/8/R3K3 w Q - 10 30', 2);
    expect(['decken', 'abwehren', 'wegziehen', 'angreiferSchlagen', 'schlagen', 'taktik']).toContain(e.regel);
    const t = zug('3qr3/3b1k1p/r6p/2P5/8/1P3P2/3K1P1P/5B1R b - - 2 20', 2);
    expect(t.regel).toBe('abwehren');
    expect(erklaere(t, 'de')).not.toMatch(/deckt sie|deckt ihn/);
  });
  it('tadelt keinen Zug, den das Buch selbst empfiehlt', () => {
    const p = Chess.default();
    for (const u of ['d2d4', 'd7d5']) p.play(parseUci(u)!);
    const s = stufe(10);
    const c = pruefe(p, 'c2c4', s.level, s.aus, { pruefTiefe: s.pruefTiefe, nachsicht: s.nachsicht });
    expect(c.passt).toBe(true);
    expect(c.schlecht).toBe(false);
  });
  it('verspricht nur Gewinne, die nach dem Zurückschlagen bleiben', () => {
    // Nach jeder Antwort steht die Schlagfolge wirklich um den genannten Gewinn besser
    let n = 0;
    let x = 9;
    const rng = () => (x = (x * 16807) % 2147483647) / 2147483647;
    const W: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
    const mat = (p: Chess) => { let s = 0; for (const q of p.board.occupied) { const y = p.board.get(q)!; s += W[y.role] * (y.color === p.turn ? 1 : -1); } return s; };
    const ruhe = (p: Chess, a: number, b: number, t: number): number => {
      const l = zuege(p);
      if (!l.length) return p.isCheck() ? -99 : 0;
      const ch = p.isCheck();
      let best = ch && t > 0 ? -99 : mat(p);
      if (best >= b || t <= 0) return best;
      a = Math.max(a, best);
      for (const m of l) {
        if (!ch && !m.promotion && p.board.get(m.to)?.color === undefined) continue;
        if (!ch && p.board.get(m.to)?.color === p.turn) continue;
        const q = p.clone();
        q.play(m);
        best = Math.max(best, -ruhe(q, -b, -a, t - 1));
        a = Math.max(a, best);
        if (a >= b) break;
      }
      return best;
    };
    for (let g = 0; g < 8 && n < 12; g++) {
      const p = Chess.default();
      for (let h = 0; h < 70 && !p.isEnd(); h++) {
        const e = h < 8 ? null : waehle(p, 5, { zufall: true, rng })!;
        if (e?.regel === 'taktik') {
          n++;
          const basis = mat(p);
          const a = p.clone();
          a.play(e.move);
          for (const r of zuege(a)) {
            const b = a.clone();
            b.play(r);
            expect(ruhe(b, -99, 99, 6) - basis, `${e.fen} ${e.uci}`).toBeGreaterThanOrEqual(Number(e.p.gewinn));
          }
        }
        const l = zuege(p);
        p.play(e?.move ?? l[Math.floor(rng() * l.length)]);
      }
    }
    expect(n).toBeGreaterThan(4);
  }, 30_000);
});
