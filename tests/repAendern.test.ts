import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { stellungenAmZug, zuegeErsetzen, type Ersatz } from '../src/lib/repAendern';

const nach = (zuege: string) => {
  const p = Chess.default();
  for (const s of zuege.split(' ').filter(Boolean)) p.play(parseSan(p, s)!);
  return p;
};
const ersatz = (zuege: string, alt: string, neu: string): Ersatz => {
  const pos = nach(zuege);
  return { farbe: pos.turn, pos, alt: makeUci(parseSan(pos, alt)!), neu: makeUci(parseSan(pos, neu)!) };
};
const REP = '[Event "Mein Repertoire Schwarz"]\n[Orientation "black"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 Nxe4 (4... d6 5. Nxf7) 5. Nxf7 *\n';

describe('zuegeErsetzen', () => {
  it('nimmt den teuren Zug samt Fortsetzung heraus und trägt den besseren ein', () => {
    const r = zuegeErsetzen(REP, [ersatz('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', 'Nxe4', 'd5')]);
    expect(r.ersetzt).toHaveLength(1);
    expect(r.text).toContain('4. Ng5 d5 ( 4... d6 5. Nxf7 )');
    expect(r.text).not.toContain('Nxe4');
    expect(r.text).toContain('[Orientation "black"]');
  });
  it('verdoppelt den besseren Zug nicht, wenn er schon da ist', () => {
    const r = zuegeErsetzen(REP, [ersatz('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', 'Nxe4', 'd6')]);
    expect(r.text).toContain('4. Ng5 d6 5. Nxf7');
    expect(r.text.match(/d6/g)).toHaveLength(1);
  });
  it('findet die Stellung auch über Zugumstellung und in jedem Kapitel', () => {
    const text = '[Event "A"]\n\n1. d4 Nf6 2. c4 e6 3. Nc3 h6 *\n\n[Event "B"]\n\n1. c4 e6 2. d4 Nf6 3. Nc3 h6 *\n';
    const r = zuegeErsetzen(text, [ersatz('d4 Nf6 c4 e6 Nc3', 'h6', 'Bb4')]);
    expect(r.text.match(/Bb4/g)).toHaveLength(2);
    expect(r.text).not.toContain('h6');
  });
  it('lässt die Datei gleich, wenn der Zug nicht vorkommt', () => {
    const r = zuegeErsetzen(REP, [ersatz('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', 'Bc5', 'd5')]);
    expect(r).toEqual({ text: REP, ersetzt: [] });
  });
  it('kommt mit der Rochade zurecht', () => {
    const r = zuegeErsetzen('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *', [ersatz('e4 e5 Nf3 Nc6 Bc4 Bc5', 'O-O', 'c3')]);
    expect(r.text).toContain('4. c3');
  });
});

it('stellungenAmZug zählt Stellungen mit eigenem Zug', () => {
  expect(stellungenAmZug(REP, 'black')).toBe(4);
  expect(stellungenAmZug(REP, 'white')).toBe(6);
});
