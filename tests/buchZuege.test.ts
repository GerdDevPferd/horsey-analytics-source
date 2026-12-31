import { describe, expect, it } from 'vitest';
import { fluss, type Stueck } from '../src/lib/buchText';
import { lesen, type BuchDiagramm, type Gelesen } from '../src/lib/buchZuege';
import { buchzug, eigenes, finden, mitBuch, teilbaum, weg } from '../src/lib/buchBaum';
import { spielen, type Baum } from '../src/lib/zugbaum';

/** Zeilen als Textstücke untereinander; x = Spaltenanfang */
const zeilen = (t: string[], x = 50, y = 100): Stueck[] => t.map((s, i) => ({ s, x, y: y + i * 14, w: s.length * 5, h: 10, f: 'a' }));
const seite = (nr: number, stuecke: Stueck[], diagramme: BuchDiagramm[] = []) => ({ nr, stuecke, fluss: fluss(stuecke, diagramme), diagramme });
/** Zug wie gedruckt → Partie bis dahin */
const zuege = (g: Gelesen) => g.zuege.map((z) => weg(g.knoten, z.id).zuege.join(' '));
const sans = (g: Gelesen) => g.zuege.map((z) => g.knoten[z.id].s);

describe('Züge im Buchtext', () => {
  it('Partie mit Varianten, Kommentar und Figurenzeichen', () => {
    const g = lesen([seite(1, zeilen(['1.e4 e5 2.♘f3 ♘c6 3.♗b5 a6', 'The Spanish. (Also possible is 3...♘f6 4.0-0 ♘xe4', 'or 3...d6.) 4.♗a4 ♘f6 5.0-0']))]);
    expect(sans(g)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Nf6', 'O-O', 'Nxe4', 'd6', 'Ba4', 'Nf6', 'O-O']);
    // 4.♗a4 geht nach 3...a6 weiter, nicht nach der Variante
    expect(zuege(g).at(-1)).toBe('e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1h1');
    expect(g.zuege.some((z) => z.unsicher)).toBe(false);
  });
  it('alte englische Notation', () => {
    const g = lesen([seite(1, zeilen(['1. P-K4 P-K4', '2. Kt-KB3 Kt-QB3', '3. B-Kt5 P-QR3', '4. B-R4 Kt-B3', '5. Castles']))]);
    expect(zuege(g).at(-1)).toBe('e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1h1');
  });
  it('zwei Spalten mit schmalem Zwischenraum', () => {
    const l = zeilen(['1.d4 d5 2.c4 e6', '3.Nc3 Nf6 4.Bg5', 'Some words of text', 'and more words here', 'one more line here'], 50);
    const r = zeilen(['4...Be7 5.e3 0-0', '6.Nf3 h6 7.Bh4 b6', 'Other words of text', 'and more words here', 'one more line here'], 160);
    const g = lesen([seite(1, [...l, ...r])]);
    expect(sans(g).slice(-6)).toEqual(['e3', 'O-O', 'Nf3', 'h6', 'Bh4', 'b6']);
    expect(weg(g.knoten, g.zuege.at(-1)!.id).zuege.length).toBe(14);
  });
  it('Lösung zu einem Diagramm weiter vorn', () => {
    const d: BuchDiagramm = { x: 50, y: 110, w: 100, h: 100, brett: '6k1/5ppp/8/8/8/8/5PPP/R5K1', zug: 'w', sicher: true };
    const g = lesen([seite(3, zeilen(['Ex. 1-3'], 50, 104), [d]), seite(20, zeilen(['Ex. 1-3', '1.Ra8#']))]);
    expect(sans(g)).toEqual(['Ra8#']);
    expect(weg(g.knoten, g.zuege[0].id).wurzel).toBe(g.diagramme['3|0']);
  });
  it('schlechter Scan: Figuren nach dem Aussehen der Zeichen, Widersprüche gelten als unsicher', () => {
    const g = lesen([seite(1, zeilen(['1.e4 e5 2.lLlf3 lLlc6 3.ibS a6 4.ia4 lLlf6', '5.0-0 ie7 6.Elel bS 7.ib3 d6 8.c3 0-0', '9.h3 lLlb8 1 0.d4 lLlbd7']))]);
    expect(zuege(g).at(-1)).toBe('e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1h1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8h8 h2h3 c6b8 d2d4 b8d7');
    expect(g.zuege.slice(0, 10).some((z) => z.unsicher)).toBe(false);
    // Im Buch steht klar ein Turm, nach f3 kann aber nur der Springer oder die Dame: raten ja, als sicher zeigen nein
    const w = lesen([seite(1, zeilen(['1.e4 e5 2.Elf3 lLlc6 3.ibS a6 4.ia4 lLlf6', '5.0-0 ie7 6.Elel bS 7.ib3 d6 8.c3 0-0']))]);
    expect(w.zuege.filter((z) => !z.unsicher).map((z) => w.knoten[z.id].s)).toEqual(['e4', 'e5']);
  });
  it('Unmögliches bleibt offen statt falsch', () => {
    const g = lesen([seite(1, zeilen(['1.e4 e5', 'He should try 17.Qxh7 at once']))]);
    expect(sans(g)).toEqual(['e4', 'e5']);
    expect(g.offen.length).toBe(1);
  });
});

describe('Buchzüge am Brett', () => {
  const g = lesen([seite(1, zeilen(['1.e4 e5 2.Nf3 Nc6 (2...d6 3.d4) 3.Bb5 a6']))]);
  const alle = g.zuege.map((z) => z.id);
  const w = weg(g.knoten, alle[0]).wurzel;
  const nach = (n: number) => g.zuege[n].id;
  it('gewählter Zug, Hauptlinie zuerst', () => {
    const b: Baum = mitBuch(undefined, g, w, alle, nach(3));
    expect(b.knoten[b.akt]!.s).toBe('Nc6');
    expect(b.knoten[buchzug(b)!]!.s).toBe('Bb5');
    expect(eigenes(b)).toBe(false);
    expect(finden(g, b)).toEqual([nach(3)]);
  });
  it('eigene Züge überleben eine neue Seite, alte Buchzüge nicht', () => {
    const b: Baum = mitBuch(undefined, g, w, alle, nach(3));
    spielen(b, 'f1c4');
    expect(eigenes(b)).toBe(true);
    const c = mitBuch(b, g, w, [], undefined);
    expect(c.knoten[c.akt]!.s).toBe('Bc4');
    expect(c.knoten.map((n) => n!.s ?? '')).toEqual(['', 'e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
    expect(c.neu).toEqual([5]);
    // und die Eingabe bleibt unverändert
    expect(b.knoten.length).toBe(10);
  });
  it('PGN-Teilbaum zählt weiter wie das Buch', () => {
    const t = teilbaum(g, nach(1));
    expect(t[0].f.split(' ')[5]).toBe('2');
    expect(t.map((n) => n.s ?? '')).toEqual(['', 'Nf3', 'Nc6', 'd6', 'Bb5', 'a6', 'd4']);
    expect(teilbaum(g, w, 2).length).toBeLessThan(5);
  });
});
