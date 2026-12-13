// Endspielschule (Leon 13.12.): Lektionen mit Prinzip, danach Übungsstellungen gegen die Lichess-Tablebase
// (bis 7 Steine perfekter Gegner, darüber Stockfish). Fortschritt und Sterne im Browser-Speicher (IDB 'es-schule').
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { get, set } from './db';
import * as ES from './endgames';
import { KAPITEL, type Kapitel, type Lektion, type Uebung } from './endspielLektionen';

export { KAPITEL };
export type { Kapitel, Lektion, Uebung };

/** so viele Züge (je Seite) muss eine Remis-Stellung gehalten werden, wenn sie nicht vorher nach den Regeln endet */
export const HALTEN = 12;

export interface Fortschritt {
  sterne: number;
  versuche: number;
  geschafft: number;
  zuletzt: number;
}
export type FortschrittDaten = Record<string, Fortschritt>;

export const uebungId = (l: Lektion, i: number) => l.id + '#' + i;
export const ladeFortschritt = async () => ((await get<FortschrittDaten>('es-schule')) ?? {}) as FortschrittDaten;
export const speichereFortschritt = (d: FortschrittDaten) => set('es-schule', d);

/** Sterne einer Lektion (Summe) und Höchstwert */
export function lektionSterne(d: FortschrittDaten, l: Lektion): { sterne: number; max: number; fertig: number } {
  let sterne = 0;
  let fertig = 0;
  l.uebungen.forEach((_, i) => {
    const f = d[uebungId(l, i)];
    if (f?.geschafft) {
      fertig++;
      sterne += f.sterne;
    }
  });
  return { sterne, max: l.uebungen.length * 3, fertig };
}

export function vermerke(d: FortschrittDaten, id: string, geschafft: boolean, sterne: number): FortschrittDaten {
  const alt = d[id] ?? { sterne: 0, versuche: 0, geschafft: 0, zuletzt: 0 };
  return {
    ...d,
    [id]: {
      sterne: geschafft ? Math.max(alt.sterne, sterne) : alt.sterne,
      versuche: alt.versuche + 1,
      geschafft: alt.geschafft + (geschafft ? 1 : 0),
      zuletzt: Date.now(),
    },
  };
}

// ------------------------------------------------------------------ Partie
export interface Lauf {
  start: string;
  zuege: string[];
  ich: 'w' | 'b';
  ziel: 'gewinn' | 'remis';
  bis: 'matt' | 'umwandlung';
  hilfen: number;
  zurueck: number;
  /** '' läuft, 'geschafft', 'verpasst' (Lage gekippt), 'verloren' */
  ende: '' | 'geschafft' | 'verpasst' | 'verloren';
  grund: string;
}

const fromFen = (f: string) => Chess.fromSetup(parseFen(f).unwrap()).unwrap();

export function neuerLauf(l: Lektion, u: Uebung): Lauf {
  const ich = u.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  return { start: u.fen, zuege: [], ich, ziel: u.ziel, bis: l.bis, hilfen: 0, zurueck: 0, ende: '', grund: '' };
}

export function brett(s: Lauf): { b: Position; hist: string[]; sans: string[] } {
  const b = fromFen(s.start);
  const hist = [ES.epd(b)];
  const sans: string[] = [];
  for (const u of s.zuege) {
    const m = parseUci(u)!;
    sans.push(makeSan(b, m));
    b.play(m);
    hist.push(ES.epd(b));
  }
  return { b, hist, sans };
}
export const fenVon = (b: Position) => makeFen(b.toSetup());
export const dranIch = (s: Lauf, b: Position) => !s.ende && (b.turn === 'white') === (s.ich === 'w');

const RANG = { gewinn: 2, remis: 1, verlust: 0 } as const;

/** Nach jedem Zug: Ende nach den Regeln, Ziel erreicht oder Lage gekippt? Ändert s. */
export async function pruefe(s: Lauf, ev: ES.Ev): Promise<ES.Lage | null> {
  if (s.ende) return null;
  const { b, hist } = brett(s);
  const o = ES.ausgang(b, hist);
  const meinWeiss = s.ich === 'w';
  if (o) {
    const p = !o.winner ? 0.5 : (o.winner === 'white') === meinWeiss ? 1 : 0;
    s.grund = o.grund;
    s.ende = p === 1 || (p === 0.5 && s.ziel === 'remis') ? 'geschafft' : p === 0 ? 'verloren' : 'verpasst';
    return null;
  }
  const lage = await ES.lage(fenVon(b), s.ich, ev, hist);
  if (!lage.lage) return lage;
  const soll = s.ziel === 'gewinn' ? 2 : 1;
  if (RANG[lage.lage] < soll) {
    s.ende = 'verpasst';
    s.grund = 'gekippt';
    return lage;
  }
  // Gegner hat nur noch den König, du Dame oder Turm (nicht sofort schlagbar): gewonnen
  if (s.ziel === 'gewinn' && s.bis === 'umwandlung' && ES.sicherGewonnen(b, hist, s.ich)) {
    s.ende = 'geschafft';
    s.grund = 'koenig_allein';
    return lage;
  }
  // Umwandlung: Gewinnziel erreicht, sobald du eine Dame hast und es weiter gewonnen ist
  if (s.ziel === 'gewinn' && s.bis === 'umwandlung' && s.zuege.length) {
    const letzter = s.zuege[s.zuege.length - 1];
    const vonMir = (s.zuege.length % 2 === 1) === (fromFen(s.start).turn === (meinWeiss ? 'white' : 'black'));
    if (vonMir && letzter.length === 5) {
      s.ende = 'geschafft';
      s.grund = 'umgewandelt';
      return lage;
    }
  }
  // Remis halten: nach HALTEN eigenen Zügen geschafft
  if (s.ziel === 'remis') {
    const eigene = Math.ceil(s.zuege.length / 2);
    if (eigene >= HALTEN && !dranIch(s, b)) {
      s.ende = 'geschafft';
      s.grund = 'gehalten';
    }
  }
  return lage;
}

/** Sterne: 3 ohne Hilfe, je Hinweis/Rücknahme einer weniger, mindestens 1 */
export const sterne = (s: Lauf) => (s.ende === 'geschafft' ? Math.max(1, 3 - s.hilfen - s.zurueck) : 0);

/** Zug des Gegners: Tablebase (bester Zug, beim Verlieren der zäheste) bis 7 Steine, sonst Stockfish */
export async function gegnerZug(fen: string, ev: ES.Ev): Promise<string | null> {
  const b = fromFen(fen);
  if (b.board.occupied.size() <= 7) {
    const d = await ES.tbHolen(fen);
    const m = d?.moves?.[0]?.uci;
    if (m) return ES.tbZugUci(b, m);
  }
  const r = await ev(fen, 600);
  return r.best ?? null;
}

export function zuruecknehmen(s: Lauf) {
  if (!s.zuege.length) return;
  s.ende = '';
  s.grund = '';
  s.zurueck++;
  const weissAnfang = fromFen(s.start).turn === 'white';
  while (s.zuege.length) {
    s.zuege.pop();
    const weissDran = s.zuege.length % 2 === 0 ? weissAnfang : !weissAnfang;
    if (weissDran === (s.ich === 'w')) break;
  }
}
