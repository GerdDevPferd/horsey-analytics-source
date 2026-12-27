import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { blattFuerStufe, material, PRUEF_STUFE, STUFEN, STUFEN_MIT_PRUEFUNG, stellungsSchluessel, waehle, blattZeile, type Entscheidung } from '../packages/regel-engine/src/engine';
import { Brett, MATT_WERT, Pruefsuche, zaehleStellungen } from '../packages/regel-engine/src/suche';
import { beitraege, gewichteFuer, MERKMALE, stellungswert } from '../packages/regel-engine/src/stellung';
import { punkteJe, PUNKT_IDS } from '../packages/regel-engine/src/zaehlen';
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
    expect(s.best).toBe(MATT_WERT - 3);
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
          expect(blattZeile(e, 9)).toBe('pruefungPunkte');
          expect(blattZeile(e)).toBe('pruefungStellung');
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
      const zeile = blattFuerStufe(s.nr).find((z) => z.teil === 'pruefung');
      // bis Level 9 zählt nur die Stellung nach dem eigenen Zug, danach kommt je Stufe ein Zug Vorausschau dazu
      const id = s.pruefTiefe === 1 ? 'pruefungPunkte' : 'pruefungStellung';
      expect(zeile && [zeile.id, zeile.ab]).toEqual(s.pruefTiefe ? [id, STUFEN.find((x) => x.pruefTiefe === 1 ? id === 'pruefungPunkte' : x.pruefTiefe && id === 'pruefungStellung')!.nr] : undefined);
      if (!zeile) continue;
      if (s.pruefTiefe! > 1) expect(blattText(id, s.nr, 'de')).toContain(`bis zu ${s.pruefTiefe} Halbzüge`);
      expect(blattText(id, s.nr, 'de')).toContain(`mehr als 0,${s.nachsicht! / 10} Bauern`);
    }
  });

  it('wägt auf den obersten Stufen die Stellung ab und sagt, worin sie schlechter wäre', () => {
    const p = stellung('3r2k1/1pbr2pp/2p1p3/p3p1P1/P1q1P3/2P1BP1P/1PQ3K1/R4R2 b - - 16 31');
    const mit = (nachsicht?: number) => waehle(p, 9, { zufall: false, pruefTiefe: 6, nachsicht })!;
    // nur nach Material besteht der Regelzug
    expect(mit().pruefung).toBeUndefined();
    const e = mit(10);
    expect(e.pruefung).toMatchObject({ art: 'stellung', merkmale: ['turm', 'laeufer'] });
    expect(erklaere(e, 'de')).toMatch(/^Regel „Plan“ wollte Tf7, aber nach .+ steht er um \d,\d Bauern schlechter als mit Td3, vor allem bei: Türme, Läufer\. Deshalb Td3: /);
    expect(erklaere(e, 'en')).toMatch(/ its position is \d\.\d pawns worse than with Rd3, mainly in: rooks, bishops\. Therefore Rd3: /);
    // mit genug Nachsicht bleibt es beim Regelzug
    expect(mit(200).uci).toBe('d7f7');
  });
});

describe('Stufen mit zählbaren Punkten', () => {
  const zehn = STUFEN.find((s) => s.nr === 10)!;
  const spiele = (fen: string) => waehle(stellung(fen), zehn.level, { zufall: false, aus: zehn.aus, pruefTiefe: zehn.pruefTiefe, nachsicht: zehn.nachsicht })!;
  it('lässt weg, wonach der Gegner sicher gewinnt, und nennt seinen Zug', () => {
    const e = spiele('3r4/p4p1p/1p3kp1/3P1n2/5K2/1P1B1P2/P5PP/3R4 w - - 3 33');
    expect(e.pruefung).toMatchObject({ art: 'gefahrMatt', linie: ['g2g4', 'g6g5'] });
    expect(erklaere(e, 'de')).toMatch(/^Regel „.+“ wollte g4, aber danach erzwingt …g5\+ matt\. Deshalb /);
    expect(blattZeile(e, 10)).toBe('gefahr');
  });
  it('rechnet den Unterschied vollständig vor', () => {
    let zahl = 0;
    const p = Chess.default();
    let x = 3;
    for (let n = 0; n < 40 && !p.isEnd(); n++) {
      const e = waehle(p, zehn.level, { rng: () => (x = (x * 7919 + 13) % 1009) / 1009, aus: [...zehn.aus, 'eroeffnungsbuch'], pruefTiefe: 1, nachsicht: 20 })!;
      const w = e.pruefung;
      if (w?.art === 'stellung') {
        zahl++;
        expect(Math.abs(w.rechnung!.reduce((s, y) => s + y.n, 0) / 100 - w.punkte)).toBeLessThan(0.051);
        expect(erklaere(e, 'de')).toContain('(gerechnet: ');
      }
      p.play(e.move);
    }
    expect(zahl).toBeGreaterThan(0);
  }, 60_000);
  it('zählt beide Farben gleich', () => {
    for (const fen of ['r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R', '8/5pk1/3P2p1/8/8/1r6/5PPP/3R2K1', '2kr1b1r/ppqn1p2/2p4p/5pp1/3PR3/5NP1/PPP2PBP/R2Q2K1']) {
      const gedreht = fen.split('/').reverse().join('/').replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
      const je = (f: string) => { const b = new Brett(stellung(f)); return punkteJe(b.b, b.k, b.seite, b.mat, PUNKT_IDS); };
      expect(je(`${gedreht} b - - 0 1`)).toEqual(je(`${fen} w - - 0 1`));
    }
  });
});

describe('Stellungsmerkmale', () => {
  const ALLE = gewichteFuer(MERKMALE);
  const FENS = ['r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 4 8', '8/5pk1/3P2p1/8/8/1r6/5PPP/3R2K1 w - - 0 1', '2kr1b1r/ppqn1p2/2p4p/5pp1/3PR3/5NP1/PPP2PBP/R2Q2K1 w - - 0 14'];
  const brett = (fen: string) => new Brett(stellung(fen));
  it('bewertet beide Farben gleich', () => {
    for (const fen of FENS) {
      const [felder, , , , ...rest] = fen.split(' ');
      const gedreht = felder.split('/').reverse().join('/').replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
      const a = brett(fen), g = brett(`${gedreht} b - - ${rest.join(' ')}`);
      expect(stellungswert(g.b, g.k, g.seite, g.mat, ALLE)).toBeCloseTo(stellungswert(a.b, a.k, a.seite, a.mat, ALLE), 6);
    }
  });
  it('zerlegt den Wert in seine Merkmale', () => {
    for (const fen of FENS) {
      const a = brett(fen);
      const summe = Object.values(beitraege(a.b, a.k, a.seite, a.mat)).reduce((x, y) => x + y, 0);
      // der Rest ist der Vorteil, am Zug zu sein
      expect(stellungswert(a.b, a.k, a.seite, a.mat, ALLE) - summe).toBeCloseTo(30, 6);
    }
  });
});
