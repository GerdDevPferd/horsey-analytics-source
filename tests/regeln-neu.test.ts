import { erklaere } from '../packages/regel-engine/src/texte';
import { Brett } from '../packages/regel-engine/src/suche';
import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { STUFEN, stellungsSchluessel, waehle, type Level } from '../packages/regel-engine/src/engine';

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

  it('Lucena: Turm baut die Brücke auf der 4. Reihe', () => {
    expect(zug('1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', 8)).toMatchObject({ regel: 'lucena', uci: 'c1c4' });
  });

  it('Philidor: Turm auf die 3. Reihe (aus Sicht des Verteidigers)', () => {
    expect(zug('4k3/8/8/3KP3/8/8/r7/7R b - - 0 1', 8)).toMatchObject({ regel: 'philidor', uci: 'a2a6' });
  });

  it('König abschneiden', () => {
    expect(zug('1r6/6k1/8/8/2P5/2K5/8/R7 w - - 0 1', 8, ['freibauer']).regel).toBe('abschneiden');
  });

  it('Falscher Läufer: der Verteidiger geht in die Ecke, aber nur bei falscher Eckfarbe', () => {
    expect(zug('8/3k4/8/8/7P/6K1/8/5B2 b - - 0 1', 8).regel).toBe('ecke');
    expect(zug('8/3k4/8/8/7P/6K1/8/2B5 b - - 0 1', 8).regel).not.toBe('ecke')
  });

  it('Tausch anbieten, wenn deutlich vorn', () => {
    const e = zug('3rk3/pp3ppp/8/8/8/8/PPP2PPP/R3R1K1 b - - 0 1', 9);
    expect(e.regel).not.toBe('tauschAnbieten');
    expect(plan(zug('3r2k1/1pq2ppp/p1p5/8/8/2B1Q2P/PPP2PP1/R5K1 w - - 0 1', 5))).toBe('tauschAnbieten');
  });

  it('Bauern schonen hindert keinen Freibauern an der Umwandlung', () => {
    expect(zug('3Q4/1P6/8/2B5/P7/3K3p/6k1/8 w - - 1 44', 9).uci).not.toBe('a4a5');
    expect(zug('8/1P4k1/8/8/P7/3K4/8/8 w - - 0 1', 5).uci).toBe('b7b8q');
  });

  it('Rückständiger Bauer wird angegriffen', () => {
    // d6 rückständig: c5 und e5 stehen weiter vorn, e4 beherrscht d5
    const e = zug('3q1rk1/pp3ppp/3p4/2p1p3/2P1P3/8/PP2QPPP/5RK1 w - - 0 1', 7, ['koenigsangriff']);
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
      expect(['f7g8', 'f8c8'], `Stufe ${s.nr}`).not.toContain(e.uci);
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

  it('zählt einen Vorteil, der kaum zum Matt reicht, fast als Remis', () => {
    const wert = (fen: string) => new Brett(pos(fen)).wertung();
    expect(wert('8/4k3/8/8/3N4/4K3/8/8 w - - 0 1')).toBe(0); // Springer
    expect(wert('8/4k3/8/8/3NN3/4K3/8/8 w - - 0 1')).toBe(0); // zwei Springer
    expect(wert('8/4k3/8/8/3BN3/4K3/8/8 w - - 0 1')).toBe(600); // Läufer und Springer
    expect(wert('8/r3k3/8/8/3N4/4K3/8/7R w - - 0 1')).toBe(60); // Turm und Springer gegen Turm
    expect(wert('8/r3k3/8/8/3N4/4K3/7P/7R b - - 0 1')).toBe(-400); // mit Bauer zählt alles
    expect(wert('7k/8/8/8/5B1P/4K3/8/8 w - - 0 1')).toBe(400); // Läufer beherrscht h8
    expect(wert('7k/8/8/8/P4B2/4K3/8/8 w - - 0 1')).toBe(400); // König fern der Ecke
    expect(wert('k7/8/8/8/P4B2/4K3/8/8 w - - 0 1')).toBe(0); // falscher Läufer
    // a7 verlöre den letzten Bauern gegen den Läufer
    const s = STUFEN[10];
    const e = waehle(pos('1bN5/8/P7/1K1k4/8/8/8/8 w - - 3 65'), s.level, { zufall: false, aus: s.aus, pruefTiefe: s.pruefTiefe })!;
    expect(e.uci).not.toBe('a6a7');
    expect(e.pruefung!.art).toBe('karg');
    expect(erklaere(e, 'de')).toContain('reicht sein Material kaum noch zum Mattsetzen');
  });
});
