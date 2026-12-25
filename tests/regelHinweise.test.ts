import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { aenderungen, pruefe, waehle } from '../packages/regel-engine/src/engine';
import { notizBot, notizCheck } from '../src/lib/regelReview';

/** Hinweise des Regel-Checks zum letzten Zug der Zugfolge */
function hinweise(folge: string, fen?: string): string[] {
  const p = fen ? Chess.fromSetup(parseFen(fen).unwrap()).unwrap() : Chess.default();
  const sans = folge.split(' ');
  for (const san of sans.slice(0, -1)) p.play(parseSan(p, san)!);
  return aenderungen(p, parseSan(p, sans.at(-1)!) as NormalMove).map((a) => a.id);
}

describe('Regel-Check: Hinweise ohne falschen Tadel (Leon 25.12.)', () => {
  it('Zentrumsbauern in der Eröffnung kosten keinen Bauernschutz', () => {
    for (const f of ['e4', 'd4', 'e4 e5', 'e4 c5 Nf3 a6 c3 e6 d4', 'a3 a6 h3 h6 e4']) expect(hinweise(f)).not.toContain('koenigOffen');
  });
  it('Bauernzüge aus benannten Eröffnungen auch nicht, andere schon', () => {
    expect(hinweise('f4')).not.toContain('koenigOffen');
    expect(hinweise('e4 e5 f4')).not.toContain('koenigOffen');
    expect(hinweise('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6 g4')).toContain('koenigOffen');
  });
  it('Doppelbauer zählt nicht, wenn das Zurückschlagen ihn auflöst', () => {
    expect(hinweise('e4 c5 Nf3 a6 c3 e6 d4 d5 exd5')).not.toContain('doppelbauer');
  });
  it('Doppelbauer zählt, wenn niemand zurückschlagen kann', () => {
    expect(hinweise('e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 d3 Bxc3+ bxc3')).toContain('doppelbauer');
    expect(hinweise('exd5', '4k3/ppp2ppp/8/3p4/3PP3/8/PPP2PPP/4K3 w - - 0 1')).toContain('doppelbauer');
  });
  it('Wichtigstes zuerst: Material vor Stellung, dann nach Gewicht', () => {
    // Springer greift die Dame an und wird zugleich entwickelt
    expect(hinweise('Nc3', '4k3/ppp2ppp/8/3q4/8/8/PPPP1PPP/RNB1KB1R w KQ - 0 1')[0]).toBe('droht');
    // Turm auf der offenen Linie (32) vor der Beweglichkeit
    expect(hinweise('Rd1', '4k3/ppp2ppp/2n5/8/8/2N5/PPP2PPP/R3K3 w - - 0 1')).toEqual(['offeneLinie', 'aktiver', 'mitteMehr']);
  });
  it('Die Figur, die gleich zurückgeschlagen wird, zählt nicht mehr mit', () => {
    // Läufer schlägt auf c6 und wird geschlagen: weder ungedeckt noch aktiv, aber das Läuferpaar ist weg
    expect(hinweise('Bxc6', 'r2qk1nr/pppp1ppp/2n5/1B2p3/4P3/2P5/PP1P1PPP/RNBQK1NR w KQkq - 0 1')).toEqual(['laeuferpaarWeg']);
    // Leons Partie vom 25.12.: Damentausch droht keinen Turm
    expect(hinweise('Qxe6', '4r1k1/1p3ppp/p3q3/8/4QB2/1Pr3P1/P4P1P/4RK2 w - - 0 25')).not.toContain('droht');
  });
});

describe('Rule-Bot-Erklärungen im Export', () => {
  it('nennt den Regelnamen nur einmal', () => {
    const n = notizBot(waehle(Chess.default(), 9, { zufall: false })!);
    expect(n.de).toMatch(/^Eröffnung kennen: \d+ benannte/);
    expect(n.en).toMatch(/^Know your opening: \d+ named/);
    const plan = { ...waehle(Chess.default(), 9, { zufall: false })!, regel: 'plan' as const, p: { plan: 'offeneLinie', linie: 'e' } };
    expect(notizBot(plan).de).toMatch(/^Plan „Offene Linie“/);
  });
  it('stellt Plus- und Minuspunkten das Vorzeichen voran', () => {
    const fen = 'r2qk1nr/pppp1ppp/2n5/1B2p3/4P3/2P5/PP1P1PPP/RNBQK1NR w KQkq - 0 1';
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    expect(notizCheck(pruefe(pos, 'b5c6', 5), fen, 'b5c6', true)!.de).toContain('− Läuferpaar aufgegeben.');
  });
});
