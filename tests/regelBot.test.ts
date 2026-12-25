import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { blattFuerStufe, material, PRUEF_STUFE, STUFEN, STUFEN_MIT_PRUEFUNG, stellungsSchluessel, waehle, blattZeile, type Entscheidung } from '../packages/regel-engine/src/engine';
import { Pruefsuche, zaehleStellungen } from '../packages/regel-engine/src/suche';
import { blattText, erklaere } from '../packages/regel-engine/src/texte';

const stellung = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const oberste = (p: Chess, verlauf: string[] = [], pruefTiefe = 4) =>
  waehle(p, PRUEF_STUFE.level, { zufall: false, aus: PRUEF_STUFE.aus, pruefTiefe, verlauf })!;

describe('Prüfsuche', () => {
  // bekannte Zahlen (Perft); in diesen Stellungen kommt bis zu dieser Tiefe keine Umwandlung vor
  it.each([
    ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4, 197281],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43238],
  ])('erzeugt genau die legalen Züge: %s', (fen, tiefe, zahl) => {
    expect(zaehleStellungen(stellung(fen), tiefe)).toBe(zahl);
  });

  it('findet Matt in 2', () => {
    const s = new Pruefsuche(stellung('r5k1/5ppp/8/8/8/8/1Q3PPP/1R4K1 w - - 0 1'), 4);
    expect(s.best).toBe(997);
  });
});

describe('Rule-Bot mit Prüfung', () => {
  it('verwirft einen Regelzug nur mit einer Zugfolge, die das Gesagte zeigt', () => {
    let x = 5;
    const rng = () => { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; return ((x >>> 8) % 1000) / 1000; };
    const gesehen = new Set<string>();
    for (let g = 0; g < 4; g++) {
      const p = Chess.default();
      const verlauf: string[] = [];
      for (let n = 0; n < 70 && !p.isEnd(); n++) {
        verlauf.push(stellungsSchluessel(p));
        const mitPruefung = n % 2 === g % 2;
        const e = waehle(p, 6, { zufall: true, rng, pruefTiefe: mitPruefung ? 4 : 0, verlauf })!;
        const w = e.pruefung;
        if (w) {
          gesehen.add(w.art);
          const ich = p.turn;
          const du = ich === 'white' ? 'black' : 'white';
          const q = p.clone();
          for (const u of w.linie) {
            const m = parseUci(u)!;
            expect(q.isLegal(m)).toBe(true);
            q.play(m);
          }
          const d = material(q, ich) - material(q, du) - (material(p, ich) - material(p, du));
          if (w.art === 'verliert') expect(d).toBe(-w.punkte);
          else if (w.art === 'verpasst') expect(d).toBe(w.punkte);
          else if (w.art === 'matt' || w.art === 'verpasstMatt') expect([q.isCheckmate(), q.turn === ich]).toEqual([true, w.art === 'matt']);
          else if (w.art === 'patt') expect(q.isStalemate()).toBe(true);
          expect(e.uci).not.toBe(w.statt.uci);
          expect(blattZeile(e)).toBe('pruefung');
        }
        p.play(e.move);
      }
    }
    expect(gesehen).toContain('verliert');
    expect(gesehen).toContain('verpasst');
  }, 60_000);

  it('nennt Regel, Zug und Widerlegung', () => {
    const p = stellung('3r4/p4p1p/1p3kp1/3P1n2/5K2/1P1B1P2/P5PP/3R4 w - - 3 33');
    const e = oberste(p);
    expect(e.pruefung?.art).toBe('matt');
    expect(erklaere(e, 'de')).toMatch(/^Regel „.+“ wollte g4, aber nach …g5\+ Ke4 Te8# ist es matt\. Deshalb .+: /);
    expect(erklaere(e, 'en')).toMatch(/^Rule “.+” wanted g4, but after …g5\+ Ke4 Re8# it is checkmate\. Therefore .+: /);
  });

  it('findet auch dann einen Zug, wenn die Umwandlung in einen Springer am besten wäre', () => {
    // c8=S+ gabelt König und Dame, der Bot kennt nur die Umwandlung in eine Dame
    const p = stellung('8/q1P1k3/8/8/8/8/6PP/7K w - - 0 1');
    expect(oberste(p).uci).toBeTruthy();
  });

  it('wiederholt vorn im Material keine Stellung', () => {
    const p = stellung('3r4/p4p1p/1p1n1kp1/3P4/4K3/5P2/PP2B1PP/3R4 w - - 6 30');
    const erster = oberste(p);
    const q = p.clone();
    q.play(erster.move);
    const e = oberste(p, [stellungsSchluessel(q)]);
    expect(e.uci).not.toBe(erster.uci);
  });

  it('prüft auf den Stufen mit Tiefe und sagt sie im Regelblatt', () => {
    const p = stellung('3r4/p4p1p/1p3kp1/3P1n2/5K2/1P1B1P2/P5PP/3R4 w - - 3 33');
    const e: Entscheidung = waehle(p, 6, { zufall: false })!;
    expect(e.pruefung).toBeUndefined();
    expect(STUFEN_MIT_PRUEFUNG.at(-1)).toBe(PRUEF_STUFE);
    for (const s of STUFEN) {
      const zeile = blattFuerStufe(s.nr).find((z) => z.id === 'pruefung');
      expect(zeile?.ab).toBe(s.pruefTiefe ? STUFEN_MIT_PRUEFUNG[0].nr : undefined);
      if (zeile) expect(blattText('pruefung', s.nr, 'de')).toContain(`bis zu ${s.pruefTiefe} Halbzüge`);
    }
  });
});
