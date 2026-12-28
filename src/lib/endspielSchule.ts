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
  /** Wiederholung: Stufe 0–5 und wann die Stellung wieder dran ist (ms) */
  box?: number;
  faellig?: number;
}

const TAG = 86400000;
/** Abstände nach fehlerfreiem Lösen, je Stufe (Tage) */
const ABSTAND = [1, 3, 7, 21, 60];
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
  const jetzt = Date.now();
  // fehlerfrei (3 Sterne): eine Stufe höher, längerer Abstand; mit Hilfe: morgen wieder; nicht geschafft: in 10 Minuten
  let box = alt.box ?? 0;
  let faellig: number;
  if (geschafft && sterne >= 3) {
    box = Math.min(box + 1, ABSTAND.length);
    faellig = jetzt + ABSTAND[box - 1] * TAG;
  } else if (geschafft) {
    box = 1;
    faellig = jetzt + TAG;
  } else {
    box = 0;
    faellig = jetzt + 10 * 60000;
  }
  return {
    ...d,
    [id]: {
      sterne: geschafft ? Math.max(alt.sterne, sterne) : alt.sterne,
      versuche: alt.versuche + 1,
      geschafft: alt.geschafft + (geschafft ? 1 : 0),
      zuletzt: jetzt,
      box,
      faellig,
    },
  };
}

// Neue Stellungen aus dem Vorrat (lib/endspielVorrat.ts): gezählt wird je Lektion unter „lektion#neu“. Nur was schiefging,
// wird einzeln gemerkt („lektion#f:<g|r>:<Brett Zug>“) und kommt zur Wiederholung, bis es ohne Hilfe klappt.
export const neuId = (l: Lektion) => l.id + '#neu';
const fehlId = (l: Lektion, u: Uebung) => `${l.id}#f:${u.ziel === 'gewinn' ? 'g' : 'r'}:${u.fen.split(' ').slice(0, 2).join(' ')}`;

export function vermerkeNeu(d: FortschrittDaten, l: Lektion, u: Uebung, geschafft: boolean, sterne: number): FortschrittDaten {
  const z = vermerke(d, neuId(l), geschafft, sterne);
  delete z[neuId(l)].faellig;
  const id = fehlId(l, u);
  if (!geschafft || d[id]) {
    const box = d[id]?.box ?? 0;
    z[id] = vermerke(d, id, geschafft, sterne)[id];
    // beim ersten Mal nach dem Fehler: morgen noch einmal; klappt es dann ohne Hilfe, ist sie erledigt
    if (box >= 1 && geschafft && sterne >= 3) delete z[id].faellig;
  }
  return z;
}

/** Übung zu einer Id: feste (lektion#index) oder einzeln gemerkte (lektion#f:…) */
export function finde(id: string): { k: Kapitel; l: Lektion; i: number; u: Uebung } | null {
  const [lid, n] = id.split('#');
  for (const k of KAPITEL)
    for (const l of k.lektionen) {
      if (l.id !== lid) continue;
      const f = /^f:([gr]):(.+)$/.exec(n);
      if (f) return { k, l, i: -1, u: { fen: f[2] + ' - - 0 1', ziel: f[1] === 'g' ? 'gewinn' : 'remis' } };
      if (l.uebungen[+n]) return { k, l, i: +n, u: l.uebungen[+n] };
    }
  return null;
}

/** fällige Wiederholungen, die am längsten fälligen zuerst */
export function faellige(d: FortschrittDaten, jetzt = Date.now()): string[] {
  return Object.entries(d)
    .filter(([id, f]) => f.faellig !== undefined && f.faellig <= jetzt && finde(id))
    .sort((a, b) => a[1].faellig! - b[1].faellig!)
    .map(([id]) => id);
}

/** nächste Fälligkeit in der Zukunft (für den Hinweis „nächste Wiederholung …“) */
export function naechsteFaellig(d: FortschrittDaten, jetzt = Date.now()): number | null {
  const z = Object.entries(d).filter(([id, f]) => (f.faellig ?? 0) > jetzt && finde(id)).map(([, f]) => f.faellig!);
  return z.length ? Math.min(...z) : null;
}

/** Kapitel eines Endspiels nach dem Material (für Endspiele aus deinen Partien) */
export function kapitelVon(fen: string): string {
  const brettTeil = fen.split(' ')[0];
  const fig = (c: string) => (brettTeil.match(new RegExp('[' + c + ']', 'g')) ?? []).length;
  const d = fig('Qq');
  const t = fig('Rr');
  const l = fig('BbNn');
  if (!d && !t && !l) return 'bauern';
  if (!d && !l) return 'turm';
  if (d && !t && !l) return 'dame';
  if (!d && !t) return 'figuren';
  // Turm gegen eine Leichtfigur (je Seite höchstens eine Figur)
  const weiss = (brettTeil.match(/[QRBN]/g) ?? []).length;
  const schwarz = (brettTeil.match(/[qrbn]/g) ?? []).length;
  if (!d && t === 1 && l === 1 && weiss === 1 && schwarz === 1) return 'figuren';
  return '';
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

/** seite: wen du spielst, wenn nicht die Seite am Zug */
export function neuerLauf(l: Lektion, u: Uebung, seite?: 'w' | 'b'): Lauf {
  const ich = seite ?? (u.fen.split(' ')[1] === 'b' ? 'b' : 'w');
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
