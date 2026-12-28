// „Für dich zuerst“ (Leon 28.12.): Welche Endspiel-Lektionen in deinen Partien vorkommen und wo du Punkte liegen lässt.
// Je Partie zählt höchstens eine Stellung: die letzte, in der du nach der Bewertung noch gewonnen (oder remis) standst und
// dann einen Fehler machtest. Sie wird nach Material und Bauernstellung einer Lektion zugeordnet.
import { Chess, type Position } from 'chessops/chess';
import { makeBoardFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { squareFile, squareRank } from 'chessops/util';
import type { Color, Square } from 'chessops/types';
import { wp } from './blunder';
import { erwartet, type EsAufgabe } from './endgames';
import { KAPITEL } from './endspielLektionen';
import { THEMEN } from './endspielPraxis';
import { kapitelVon } from './endspielSchule';
import { cpNach, jePartieMerken, STUFEN } from './fehlerKarte';
import { ownResult, type GameEntry } from './games';
import { ganzBewertet } from './phasen';

const LEKTIONEN = new Map<string, string>([...KAPITEL.flatMap((k) => k.lektionen.map((l) => [l.id, k.id] as const)), ...THEMEN.map((x) => [x.id, 'praxis'] as const)]);
export const kapitelDerLektion = (id: string) => LEKTIONEN.get(id) ?? '';

const andere = (c: Color): Color => (c === 'white' ? 'black' : 'white');
/** Reihe aus Sicht der Farbe, 1–8 */
const reihe = (s: Square, c: Color) => (c === 'white' ? squareRank(s) + 1 : 8 - squareRank(s));
const abstand = (a: Square, b: Square) => Math.max(Math.abs(squareFile(a) - squareFile(b)), Math.abs(squareRank(a) - squareRank(b)));
const umwandlung = (s: Square, c: Color): Square => squareFile(s) + (c === 'white' ? 56 : 0);
const amRand = (s: Square) => squareFile(s) === 0 || squareFile(s) === 7;

function freibauern(p: Position, c: Color): Square[] {
  const gegen = [...p.board.pieces(andere(c), 'pawn')];
  return [...p.board.pieces(c, 'pawn')].filter((s) => !gegen.some((g) => Math.abs(squareFile(g) - squareFile(s)) <= 1 && reihe(g, c) > reihe(s, c)));
}

/** ab so vielen Bauern ist es ein praktisches Endspiel und keine Lehrbuchstellung mehr */
const PRAXIS_AB = 5;

/** Thema der Praxis zu einem Endspiel mit vielen Bauern, '' wenn keines passt */
function praxisZu(p: Position, stark: Color, kapitel: string): string {
  const alle = [...p.board.pawn];
  const linien = alle.map(squareFile);
  const amFluegel = Math.min(...linien) >= 3 || Math.max(...linien) <= 4;
  const entfernt = freibauern(p, stark).some((f) => alle.every((s) => s === f || (squareFile(s) === squareFile(f) ? false : Math.abs(squareFile(s) - squareFile(f)) >= 2)));
  const figuren = (c: Color) => p.board[c].size() - p.board.pieces(c, 'pawn').size() - 1;
  if (kapitel === 'turm') {
    if (figuren('white') !== figuren('black')) return '';
    return amFluegel ? 'p-turm-fluegel' : entfernt ? 'p-turm-freibauer' : 'p-turm-mehrbauer';
  }
  if (kapitel === 'dame') return figuren('white') === figuren('black') ? 'p-dame-freibauer' : '';
  if (kapitel === 'figuren' && figuren('white') === 1 && figuren('black') === 1) {
    if (p.board.rook.nonEmpty()) return 'p-qualitaet';
    if (p.board.knight.size() === 1) return 'p-springer-laeufer';
    const [a, b] = [...p.board.bishop];
    if (b !== undefined && (squareFile(a) + squareRank(a)) % 2 !== (squareFile(b) + squareRank(b)) % 2) return 'p-laeufer-ungleich';
  }
  return '';
}

/** Die Lektion, die am besten zu einer Stellung passt. stark = wer auf Gewinn spielt, ich = wen man selbst spielt.
 *  '' = keine Lektion (etwa Dame gegen Dame mit wenigen Bauern) */
export function lektionZu(p: Position, stark: Color, ich: Color): string {
  const schwach = andere(stark);
  const n = (c: Color, r: 'pawn' | 'queen' | 'rook' | 'bishop' | 'knight') => p.board.pieces(c, r).size();
  const figuren = (c: Color) => n(c, 'queen') + n(c, 'rook') + n(c, 'bishop') + n(c, 'knight');
  const ks = p.board.kingOf(stark)!;
  const kw = p.board.kingOf(schwach)!;
  const bauern = [...p.board.pieces(stark, 'pawn')];
  const alle = bauern.length + n(schwach, 'pawn');
  const kapitel = kapitelVon(makeBoardFen(p.board) + ' w');

  // nur noch der König: Grundmatts
  if (figuren(schwach) + n(schwach, 'pawn') === 0 && !bauern.length) {
    if (n(stark, 'queen')) return 'matt-dame';
    if (n(stark, 'rook')) return 'matt-turm';
    if (n(stark, 'bishop') >= 2) return 'matt-laeufer';
    if (n(stark, 'bishop') && n(stark, 'knight')) return 'matt-ls';
    return '';
  }
  if (alle >= PRAXIS_AB && kapitel) {
    // (Bauernendspiele weiter unten, dort passen Durchbruch und entfernter Freibauer auch mit vielen Bauern)
    const x = praxisZu(p, stark, kapitel);
    if (x) return x;
  }
  if (kapitel === 'bauern') {
    if (alle === 1 && bauern.length) {
      const b = bauern[0];
      if (abstand(kw, umwandlung(b, stark)) >= 8 - reihe(b, stark) && abstand(ks, b) > 2) return 'bauer-quadrat';
      if (amRand(b)) return 'bauer-rand';
      return ich === stark ? 'bauer-schluessel' : 'bauer-opposition';
    }
    const frei = freibauern(p, stark);
    const rest = [...p.board.occupied].filter((s) => p.board.get(s)!.role === 'pawn');
    // Freibauer mindestens drei Linien neben allen anderen Bauern
    if (frei.some((f) => rest.length > 1 && rest.every((s) => s === f || Math.abs(squareFile(s) - squareFile(f)) >= 3))) return 'bauer-entfernt';
    if (alle < PRAXIS_AB && (frei.length || freibauern(p, schwach).length)) return 'bauer-quadrat';
    // drei benachbarte Linien mit Bauern beider Seiten und weit vorgerückt
    const linien = (c: Color) => new Set([...p.board.pieces(c, 'pawn')].map(squareFile));
    const [a, b] = [linien(stark), linien(schwach)];
    for (let f = 0; f < 6; f++)
      if ([f, f + 1, f + 2].every((x) => a.has(x)) && [f, f + 1, f + 2].filter((x) => b.has(x)).length >= 2 && bauern.some((s) => squareFile(s) >= f && squareFile(s) <= f + 2 && reihe(s, stark) >= 5)) return 'bauer-durchbruch';
    if (alle >= PRAXIS_AB) return 'p-bauer-mehr';
    return abstand(ks, kw) <= 3 ? 'bauer-opposition' : 'bauer-fernopposition';
  }
  if (kapitel === 'turm') {
    if (!n(stark, 'rook') || !n(schwach, 'rook')) return 'turm-bauer';
    const frei = freibauern(p, stark);
    if (!frei.length) return 'turm-abschneiden';
    const f = frei.reduce((x, y) => (reihe(y, stark) > reihe(x, stark) ? y : x));
    const r = reihe(f, stark);
    if (amRand(f)) return r === 7 && ich === stark ? 'turm-siebte' : 'turm-vancura';
    if (ich === stark) return r === 7 && squareFile(ks) === squareFile(f) ? 'turm-lucena' : 'turm-abschneiden';
    const davor = Math.abs(squareFile(kw) - squareFile(f)) <= 1 && reihe(kw, stark) > r;
    if (r >= 6) return davor && [1, 6].includes(squareFile(f)) ? 'turm-grundreihe' : 'turm-kurze-seite';
    return davor ? 'turm-philidor' : 'turm-kurze-seite';
  }
  if (kapitel === 'dame') {
    if (n(stark, 'queen') && !figuren(schwach)) return 'dame-bauer';
    return '';
  }
  if (n(stark, 'queen') === 1 && figuren(stark) === 1 && n(schwach, 'rook') === 1 && figuren(schwach) === 1) return 'dame-turm';
  if (alle <= 1 && n(stark, 'rook') === 1 && n(stark, 'bishop') === 1 && figuren(stark) === 2 && n(schwach, 'rook') === 1 && figuren(schwach) === 1) return 'figur-turm-laeufer';
  if (kapitel === 'figuren') {
    if (n(stark, 'rook') || n(schwach, 'rook')) return 'figur-turm';
    const [ls, lw] = [p.board.pieces(stark, 'bishop'), p.board.pieces(schwach, 'bishop')];
    if (figuren(stark) === 1 && figuren(schwach) === 1 && ls.size() && lw.size()) {
      const farbe = (s: Square) => (squareFile(s) + squareRank(s)) % 2;
      return farbe(ls.first()!) === farbe(lw.first()!) ? 'figur-gleich' : 'figur-ungleich';
    }
    if (figuren(stark) + figuren(schwach) === 1) {
      if (ls.size() && bauern.length && bauern.every((b) => squareFile(b) === squareFile(bauern[0])) && amRand(bauern[0])) return 'figur-falscher-laeufer';
      if (n(stark, 'knight') || n(schwach, 'knight')) return 'figur-springer-bauer';
    }
  }
  return '';
}

export interface Fund {
  /** Kapitel, die in der Partie vorkamen */
  kapitel: string[];
  /** Lektionen, die nach Material und Bauern vorkamen */
  lektionen: string[];
  /** ausgelassene Punkte in einem dieser Endspiele */
  fehler?: { lektion: string; kapitel: string; art: 'gewinn' | 'remis'; verlust: number; ply: number };
}

/** vorher kann es keines dieser Endspiele sein: Von 14 Figuren sind dann höchstens noch sechs übrig */
const AB_GESCHLAGEN = 8;

/** Durchsucht eine Partie; ohne Bewertungen gibt es nur, was vorkam */
export const fundDerPartie = jePartieMerken((g): Fund | null => {
  const erg = ownResult(g);
  if (!erg) return null;
  const sans = g.moves.split(' ').filter(Boolean);
  if (sans.filter((s) => s.includes('x')).length < AB_GESCHLAGEN) return null;
  const ich: Color = g.farbe === 'white' ? 'white' : 'black';
  const vz = ich === 'white' ? 1 : -1;
  const punkte = { S: 1, R: 0.5, N: 0 }[erg];
  const kapitel = new Set<string>();
  const lektionen = new Set<string>();
  let letzter: { bestes: number; fehler?: Fund['fehler'] } = { bestes: punkte };
  const pos = Chess.default();
  let geschlagen = 0;
  for (let ply = 0; ply < sans.length; ply++) {
    const m = parseSan(pos, sans[ply]);
    if (!m) break;
    if (geschlagen >= AB_GESCHLAGEN) {
      const k = kapitelVon(makeBoardFen(pos.board) + ' w');
      const vor = cpNach(g, ply);
      const nach = cpNach(g, ply + 1);
      const gegner = andere(ich);
      const eigener = pos.turn === ich;
      const wert = vor === null ? null : vz * vor;
      const stark = wert === null ? null : wert >= 0 ? ich : gegner;
      const l = lektionZu(pos, stark ?? 'white', ich);
      if (k) kapitel.add(k);
      if (l) lektionen.add(l);
      if (eigener && wert !== null && nach !== null) {
        const e = erwartet(wert);
        const verlust = wp(wert) - wp(vz * nach);
        // wer ein Remis nicht hält, war in der Lektion der Verteidiger
        if (e > punkte && e >= letzter.bestes && verlust >= STUFEN.fehler && erwartet(vz * nach) < e) {
          const lek = lektionZu(pos, e === 1 ? ich : gegner, ich);
          letzter = { bestes: e, fehler: lek ? { lektion: lek, kapitel: kapitelDerLektion(lek), art: e === 1 ? 'gewinn' : 'remis', verlust: e - punkte, ply } : undefined };
        }
      }
    }
    if (sans[ply].includes('x')) geschlagen++;
    pos.play(m);
  }
  return kapitel.size || lektionen.size ? { kapitel: [...kapitel], lektionen: [...lektionen], fehler: letzter.fehler } : null;
});

/** Fehler aus „Aus deinen Partien“ (Stockfish hat dort gesucht), für Partien ohne eigene Bewertungen */
export function mitAufgabe(g: GameEntry, f: Fund, a?: EsAufgabe): Fund {
  if (f.fehler || !a || ganzBewertet(g)) return f;
  const p = Chess.fromSetup(parseFen(a.fen).unwrap()).unwrap();
  const lek = lektionZu(p, a.erwartet === 1 ? a.farbe : andere(a.farbe), a.farbe);
  if (!lek) return f;
  return { ...f, fehler: { lektion: lek, kapitel: kapitelDerLektion(lek), art: a.erwartet === 1 ? 'gewinn' : 'remis', verlust: a.erwartet - a.punkte, ply: a.halbzug } };
}

export interface Rang {
  lektion: string;
  kapitel: string;
  /** Partien, in denen so ein Endspiel vorkam */
  partien: number;
  gewinn: number;
  remis: number;
  /** ausgelassene Punkte */
  punkte: number;
  /** Partien mit ausgelassenen Punkten, die neuesten zuerst */
  beispiele: { g: GameEntry; ply: number }[];
}

/** Rangliste der Lektionen: ausgelassene Punkte zuerst, dann Häufigkeit. uebt: neue Stellungen, die du dort schon geschafft hast */
export function rangliste(funde: { g: GameEntry; f: Fund }[], uebt: (lektion: string) => number = () => 0): Rang[] {
  const m = new Map<string, Rang>();
  const hole = (l: string) => {
    let r = m.get(l);
    if (!r) m.set(l, (r = { lektion: l, kapitel: kapitelDerLektion(l), partien: 0, gewinn: 0, remis: 0, punkte: 0, beispiele: [] }));
    return r;
  };
  for (const { g, f } of funde) {
    for (const l of f.fehler && !f.lektionen.includes(f.fehler.lektion) ? [...f.lektionen, f.fehler.lektion] : f.lektionen) hole(l).partien++;
    if (f.fehler) {
      const r = hole(f.fehler.lektion);
      r[f.fehler.art]++;
      r.punkte += f.fehler.verlust;
      r.beispiele.push({ g, ply: f.fehler.ply });
    }
  }
  // Wer ein Thema schon geübt hat, sieht es weiter unten: je zehn geschaffte neue Stellungen zählt es noch halb so viel
  const gewicht = (r: Rang) => (r.punkte + r.partien / 100) / (1 + uebt(r.lektion) / 10);
  for (const r of m.values()) r.beispiele.sort((a, b) => b.g.zeit_ms - a.g.zeit_ms);
  return [...m.values()].sort((a, b) => gewicht(b) - gewicht(a));
}
