// Stellung samt Zugfolge als Link (Leon 29.12.): Der Link enthält alles selbst, es braucht keinen Speicher im Netz, und was
// hinter dem # steht, schickt der Browser nicht an den Server.
//   #analysis/line-<Züge>/<w|b>            aus der Grundstellung
//   #analysis/line-<Züge>/<FEN>/<w|b>      aus einer anderen Anfangsstellung (FEN mit „.“ statt „/“ und „_“ statt Leerzeichen)
// Je Halbzug steht da die Nummer des Zugs unter allen erlaubten, geordnet nach Startfeld, Zielfeld und Umwandlung; meist ein
// Zeichen. Diese Ordnung und das Alphabet dürfen sich nie ändern, sonst zeigen verschickte Links andere Züge.
// Die Farbe unten am Brett steht am Ende: Sie zeigt zugleich, dass der Link nicht abgeschnitten ist, und kein Link endet so
// auf „-“ oder „_“, was viele Programme nicht mehr zum Link zählen.
import { Chess } from 'chessops/chess';
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
import { makeUci, squareRank } from 'chessops/util';
import type { NormalMove, Role } from 'chessops/types';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** „_“ heißt: 63 dazu, das nächste Zeichen zählt weiter */
const MEHR = ABC.length - 1;
const UMWANDLUNG: Role[] = ['queen', 'rook', 'bishop', 'knight'];
const KOPF = '#analysis/line-';

export interface Linie {
  /** FEN der Anfangsstellung */
  start: string;
  /** Züge in der Schreibweise von chessops (Rochade: König auf Turm) */
  ucis: string[];
  /** Schwarz unten */
  dreh: boolean;
}

const brett = (fen: string): Chess | null =>
  parseFen(fen).unwrap(
    (s) => Chess.fromSetup(s).unwrap((p) => p, () => null),
    () => null,
  );

function erlaubte(p: Chess): NormalMove[] {
  const out: NormalMove[] = [];
  const ziele = p.allDests();
  for (const from of [...ziele.keys()].sort((a, b) => a - b))
    for (const to of [...ziele.get(from)!].sort((a, b) => a - b)) {
      const rang = squareRank(to);
      if (p.board.getRole(from) === 'pawn' && (rang === 0 || rang === 7)) for (const promotion of UMWANDLUNG) out.push({ from, to, promotion });
      else out.push({ from, to });
    }
  return out;
}

/** Adresse ab „#“; null, wenn ein Zug nicht geht */
export function linieAdresse({ start, ucis, dreh }: Linie): string | null {
  const p = brett(start);
  if (!p) return null;
  let code = '';
  for (const u of ucis) {
    const l = erlaubte(p);
    let i = l.findIndex((m) => makeUci(m) === u);
    if (i < 0) return null;
    p.play(l[i]);
    for (; i >= MEHR; i -= MEHR) code += ABC[MEHR];
    code += ABC[i];
  }
  const fen = start === INITIAL_FEN ? '' : '/' + start.replaceAll('/', '.').replaceAll(' ', '_');
  return `${KOPF}${code}${fen}/${dreh ? 'b' : 'w'}`;
}

export const istLinie = (adresse: string): boolean => adresse.startsWith(KOPF);

/** null, wenn der Link beschädigt oder abgeschnitten ist: lieber nichts zeigen als eine falsche Stellung */
export function linieAus(adresse: string): Linie | null {
  const m = /^#analysis\/line-([\w-]{0,2000})(?:\/([\w.-]{1,120}))?\/([wb])$/.exec(adresse);
  if (!m) return null;
  const p = brett(m[2] ? m[2].replaceAll('.', '/').replaceAll('_', ' ') : INITIAL_FEN);
  if (!p) return null;
  const start = makeFen(p.toSetup());
  const ucis: string[] = [];
  let i = 0;
  for (const z of m[1]) {
    const w = ABC.indexOf(z);
    i += w;
    if (w === MEHR) continue;
    const zug = erlaubte(p)[i];
    if (!zug) return null;
    ucis.push(makeUci(zug));
    p.play(zug);
    i = 0;
  }
  return i ? null : { start, ucis, dreh: m[3] === 'b' };
}
