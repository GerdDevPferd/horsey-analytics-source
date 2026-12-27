// Das Regelblatt muss zeigen, was der Rule-Bot wirklich tut: gleiche Reihenfolge, jede gespielte Regel hat ihre Zeile.
import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { BLATT, blattFuerStufe, blattZeile, FILTER, FOLGE, STUFEN, waehle, type Entscheidung } from '../packages/regel-engine/src/engine';
import { blattTeil, blattText } from '../packages/regel-engine/src/texte';

const brett = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const lauf = (l: string[]) => l.filter((x, i) => x !== l[i - 1]);
/** Zeile zu einer Regel aus FOLGE, wo sie nicht gleich heißt */
const ZEILE: Record<string, string> = {
  quadratVor: 'bauernEndspiel', quadratAbwehr: 'bauernEndspiel', opposition: 'bauernEndspiel',
  rochade: 'eroeffnung', mitte1: 'eroeffnung', springer: 'eroeffnung', laeufer: 'eroeffnung', mitte2: 'eroeffnung', tuerme: 'eroeffnung',
  freiVor: 'freibauerVor', freiSchutz: 'freibauerSchutz', freiAbwehr: 'freibauerAbwehr', bauerSchlagen: 'bauernHolen',
  vorposten: 'l6plaene', offeneLinie: 'l6plaene', siebteReihe: 'l6plaene', laeuferpaar: 'mehrheit', figur: 'figurVerbessern',
};

describe('Regelblatt', () => {
  it('nennt die Regeln in der Reihenfolge, in der der Bot sie durchgeht', () => {
    const teil = (t: string) => BLATT.filter((b) => b.teil === t).map((b) => b.id);
    expect(teil('aussortieren')).toEqual(['sicher', ...FILTER]);
    // Blockade gehört zur Abwehr, „Bauern vor dem König“ ist ein Zusatz zu den Bauernzügen, „mitte“ kommt nach FOLGE
    expect(teil('ruhig').filter((id) => !['freibauerBlockade', 'bauerKoenig', 'mitte'].includes(id))).toEqual(lauf(FOLGE.map((r) => ZEILE[r] ?? r)));
    expect(teil('ruhig').at(-1)).toBe('mitte');
  });

  it('hat für jede Zeile und Überschrift einen Text in beiden Sprachen', () => {
    for (const s of STUFEN) for (const b of blattFuerStufe(s.nr)) for (const l of ['de', 'en'] as const) {
      expect(blattText(b.id, s.nr, l)).not.toMatch(/^b\./);
      expect(blattTeil(b.teil, l)).not.toMatch(/^bt\./);
    }
  });

  it('zeigt zu jedem Zug eine Zeile, die auf der Stufe im Blatt steht', () => {
    let saat = 7;
    const rng = () => (saat = (saat * 16807) % 2147483647) / 2147483647;
    for (const s of STUFEN) {
      const ids = new Set(blattFuerStufe(s.nr).map((b) => b.id));
      // sechs Halbzüge dauern hier zu lange; vier wählen dieselben Regeln und Zeilen
      const pruefTiefe = s.pruefTiefe && Math.min(s.pruefTiefe, 4);
      for (const fen of ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', '8/5pk1/3P2p1/8/8/1r6/5PPP/3R2K1 w - - 0 1']) {
        const p = brett(fen);
        for (let i = 0; i < (pruefTiefe === 4 ? 25 : 60) && !p.isEnd(); i++) {
          const e: Entscheidung = waehle(p, s.level, { zufall: true, rng, aus: s.aus, pruefTiefe, nachsicht: s.nachsicht })!;
          const z = blattZeile(e, s.nr);
          if (e.regel === 'einziger' && !e.pruefung) expect(z).toBe('');
          else expect(ids, `Stufe ${s.nr}, Regel ${e.regel} ${e.p.plan ?? ''}`).toContain(z);
          p.play(e.move);
        }
      }
    }
  }, 60_000);
});
