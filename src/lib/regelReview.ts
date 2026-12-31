// Rule-Bot-Erklärungen zu den Zügen einer Partie (Leon 25.12.): für die Notation und den Export der Analyse
// und für den Export einer Partie gegen den Rule-Bot.
import { makeSan } from 'chessops/san';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import * as RG from '../../packages/regel-engine/src/index';
import type { Knoten } from './analysis';
import { hauptlinie } from './review';
import { regelCheck } from './regelBot';
import { tIn, type Lang } from './i18n.svelte';

/** Fertige Texte in beiden Sprachen: So bleiben gespeicherte Erklärungen lesbar, auch wenn sich die Regeln ändern. */
export interface RegelNotiz {
  /** bot: Zug des Rule-Bots · gut: passt zur Regel · schlecht: verliert Material oder lässt Matt zu, was die Regel vermieden hätte · neutral: anderer Zug als die Regel */
  art: 'bot' | 'gut' | 'schlecht' | 'neutral';
  de: string;
  en: string;
}
export interface RegelReview {
  /** Stufe des Rule-Bots, mit der geprüft wurde */
  stufe: number;
  /** je Knoten-id */
  z: Record<number, RegelNotiz>;
}

const beide = (f: (l: Lang) => string) => ({ de: f('de'), en: f('en') });
const DE_FIG: Record<string, string> = { N: 'S', B: 'L', R: 'T', Q: 'D' };
const sanText = (fen: string, uci: string, l: Lang) => {
  const san = makeSan(Chess.fromSetup(parseFen(fen).unwrap()).unwrap(), parseUci(uci)!);
  return l === 'de' ? san.replace(/^[NBRQ]/, (x) => DE_FIG[x]).replace(/=([NBRQ])/, (_, x) => '=' + DE_FIG[x]) : san;
};
/** Regelname vor der Begründung; beginnt sie selbst mit dem Namen („Prophylaxe: …“, „Plan „Offene Linie“ …“), steht er nur einmal da */
const mitRegel = (e: RG.Entscheidung, l: Lang) => {
  const name = RG.regelName(e, l);
  const text = RG.erklaere(e, l);
  if (new RegExp(`^${name} [„“]`).test(text)) return text;
  const teile = name.toLowerCase().split(': ');
  const [kopf, ...rest] = text.split(': ');
  if (!rest.length) return `${name}: ${text}`;
  if (kopf.toLowerCase() === teile.at(-1)) return text;
  const ab = rest.join(': ');
  return `${name}: ${kopf.toLowerCase() === teile[0] ? ab[0].toUpperCase() + ab.slice(1) : text}`;
};

/** Der Rule-Bot hat selbst gezogen: seine Regel mit Begründung */
export const notizBot = (e: RG.Entscheidung): RegelNotiz => ({ art: 'bot', ...beide((l) => mitRegel(e, l)) });

/** Was der Gegner nach dem Zug gewinnen kann, als Satz; leer, wenn nichts */
export const pruefFolge = (p: RG.Pruefung, l: Lang): string =>
  p.matt ? tIn(l, 'rg.ck.matt') : p.verlust > 0 ? tIn(l, p.verlust === 1 ? 'rr.verlust1' : 'rr.verlust', { n: p.verlust, feld: p.feld ?? '' }) : '';

/** Regel-Check zu einem Zug; aenderungen: auch, was sich an der Stellung geändert hat (spricht den Spieler mit „du“ an) */
export function notizCheck(p: RG.Pruefung, fen: string, uci: string, aenderungen = false): RegelNotiz | null {
  const b = p.blatt;
  if (!b) return null;
  return {
    art: p.schlecht ? 'schlecht' : p.passt ? 'gut' : 'neutral',
    ...beide((l) => {
      const teile: string[] = [];
      const folge = pruefFolge(p, l);
      if (folge && p.schlecht) teile.push(folge);
      if (b.uci === uci) teile.push(mitRegel(b, l));
      else if (p.passt) teile.push(tIn(l, 'rr.passt', { regel: RG.regelName(b, l) }));
      else teile.push(tIn(l, 'rr.anders', { zug: sanText(fen, b.uci, l), regel: mitRegel(b, l) }));
      if (folge && !p.schlecht) teile.push(tIn(l, 'rr.trotzdem', { folge }));
      if (aenderungen) teile.push(...p.aenderungen.map((a) => `${a.gut ? '+' : '−'} ${RG.aenderungText(a, l)}`));
      return teile.join(' ');
    }),
  };
}

export const notizText = (n: RegelNotiz | undefined, l: Lang): string => n?.[l] ?? '';
/** Erklärungen je Knoten in einer Sprache (für PGN und PDF) */
export const regelTexte = (r: RegelReview | undefined, l: Lang): Record<number, string> =>
  Object.fromEntries(Object.entries(r?.z ?? {}).map(([id, n]) => [id, notizText(n, l)]));

/** Stellung vor dem Zug samt allen früheren, für den Regel-Check */
export interface Halbzug {
  fen: string;
  uci: string;
  verlauf: string[];
}
export function halbzuege(N: (Knoten | null)[]): Halbzug[] {
  const fens = hauptlinie(N).map((id) => N[id]!.f);
  const schluessel = fens.map((f) => RG.stellungsSchluessel(Chess.fromSetup(parseFen(f).unwrap()).unwrap()));
  return hauptlinie(N).slice(1).map((id, i) => ({ fen: fens[i], uci: N[id]!.u!, verlauf: schluessel.slice(0, i + 1) }));
}
export const pruefeHalbzug = (h: Halbzug, stufe: number) => regelCheck(h.fen, stufe, h.verlauf, h.uci);

/**
 * Hauptlinie vom Rule-Bot prüfen lassen. tt wird erst beim Eintragen gelesen: Speichern vergibt den Zügen unterwegs neue Nummern.
 * Was mit derselben Stufe schon geprüft ist, bleibt stehen. false = abgebrochen
 */
export async function regelReview(tt: { knoten: (Knoten | null)[]; regel?: RegelReview }, stufe: number, abbruch: () => boolean, schritt: (n: number, von: number) => void): Promise<boolean> {
  const zuege = halbzuege(tt.knoten);
  if (tt.regel?.stufe !== stufe) tt.regel = { stufe, z: {} };
  for (const [i, h] of zuege.entries()) {
    schritt(i, zuege.length);
    const id = () => hauptlinie(tt.knoten)[i + 1];
    if (tt.regel?.z[id()]) continue;
    const p = await pruefeHalbzug(h, stufe);
    const jetzt = id();
    if (abbruch() || !tt.regel) return false;
    // Hauptlinie inzwischen geändert: Der Rest gehörte zu anderen Zügen
    if (tt.knoten[jetzt]?.u !== h.uci || tt.knoten[tt.knoten[jetzt]!.p!]?.f !== h.fen) return false;
    const n = notizCheck(p, h.fen, h.uci);
    if (n) tt.regel.z[jetzt] = n;
  }
  schritt(zuege.length, zuege.length);
  return true;
}
