// Partie-Review (Idee aus Ruru): Stockfish bewertet jede Stellung der Hauptlinie; daraus Gewinnchance-Kurve,
// Genauigkeit je Zug und je Seite sowie Ungenauigkeiten/Fehler/Patzer – nach den Formeln von Lichess
// (lila AccuracyPercent / WinPercent, Advice-Schwellen 5/10/15 Prozentpunkte Gewinnchance).
import type { Knoten } from './analysis';

export interface ReviewDaten {
  /** Sekunden je Stellung */
  sek: number;
  /** Bewertung aus Sicht von Weiß je Knoten-id: Centipawns (Matt = ±(10000 − n)) */
  cp: Record<number, number>;
}

/** Knoten der Hauptlinie ab der Startstellung (immer das erste Kind) */
export function hauptlinie(N: (Knoten | null)[]): number[] {
  const ids = [0];
  let i = 0;
  while (N[i]?.k?.length && N[N[i]!.k[0]]) {
    i = N[i]!.k[0];
    ids.push(i);
  }
  return ids;
}

/** Gewinnchance von Weiß in % (lila WinPercent.fromCentiPawns, Werte auf ±1000 begrenzt) */
export function winPct(cp: number): number {
  if (cp >= 9000) return 100;
  if (cp <= -9000) return 0;
  const c = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

/** Genauigkeit eines Zugs aus der Gewinnchance des Ziehenden davor und danach (lila AccuracyPercent.fromWinPercents) */
export function zugGenauigkeit(vorher: number, nachher: number): number {
  if (nachher >= vorher) return 100;
  const d = vorher - nachher;
  const roh = 103.1668100711649 * Math.exp(-0.04354415386753951 * d) - 3.166924740191411;
  return Math.max(0, Math.min(100, roh + 1)); // +1 wie lila („uncertainty bonus“)
}

const mittel = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
function stdAbw(x: number[]) {
  const m = mittel(x);
  return Math.sqrt(mittel(x.map((v) => (v - m) ** 2)));
}

export type Urteil = 'ungenau' | 'fehler' | 'patzer' | null;
export interface ZugReview {
  id: number;
  weiss: boolean;
  vorher: number; // Gewinnchance des Ziehenden vor dem Zug
  nachher: number;
  genauigkeit: number;
  urteil: Urteil;
}
export interface ReviewErgebnis {
  ids: number[];
  /** Gewinnchance Weiß je Stellung der Hauptlinie (null = noch nicht bewertet) */
  kurve: (number | null)[];
  zuege: ZugReview[];
  genauigkeit: { weiss: number | null; schwarz: number | null };
  zaehl: { weiss: Record<Exclude<Urteil, null>, number>; schwarz: Record<Exclude<Urteil, null>, number> };
  vollstaendig: boolean;
}

/** Auswertung (lila AccuracyPercent.gameAccuracy: Mittel aus gewichtetem und harmonischem Mittel, Gewicht = Schwankung im Fenster) */
export function auswerten(N: (Knoten | null)[], r: ReviewDaten | undefined): ReviewErgebnis {
  const ids = hauptlinie(N);
  const kurve = ids.map((id) => (r && r.cp[id] !== undefined ? winPct(r.cp[id]) : null));
  const zuege: ZugReview[] = [];
  for (let j = 1; j < ids.length; j++) {
    const a = kurve[j - 1];
    const b = kurve[j];
    if (a === null || b === null) continue;
    const weiss = N[ids[j - 1]]!.f.split(' ')[1] === 'w';
    const vorher = weiss ? a : 100 - a;
    const nachher = weiss ? b : 100 - b;
    const verlust = vorher - nachher;
    const urteil: Urteil = verlust >= 15 ? 'patzer' : verlust >= 10 ? 'fehler' : verlust >= 5 ? 'ungenau' : null;
    zuege.push({ id: ids[j], weiss, vorher, nachher, genauigkeit: zugGenauigkeit(vorher, nachher), urteil });
  }
  const vollstaendig = kurve.every((x) => x !== null);
  // Gewichte nur, wenn die Kurve lückenlos ist (sonst einfache Mittel)
  const alle = kurve.filter((x): x is number => x !== null);
  const fenster = Math.max(2, Math.min(8, Math.floor(alle.length / 10)));
  const fensterListe: number[][] = [];
  for (let i = 0; i < Math.max(0, Math.min(fenster, alle.length) - 2); i++) fensterListe.push(alle.slice(0, fenster));
  for (let i = 0; i + fenster <= alle.length; i++) fensterListe.push(alle.slice(i, i + fenster));
  const gewichte = fensterListe.map((w) => Math.max(0.5, Math.min(12, stdAbw(w))));
  const seite = (weiss: boolean): number | null => {
    const z = zuege.map((x, i) => ({ x, w: gewichte[i] ?? 1 })).filter((e) => e.x.weiss === weiss);
    if (!z.length) return null;
    const gw = z.reduce((s, e) => s + e.x.genauigkeit * e.w, 0) / z.reduce((s, e) => s + e.w, 0);
    const hm = z.length / z.reduce((s, e) => s + 1 / Math.max(e.x.genauigkeit, 0.01), 0);
    return (gw + hm) / 2;
  };
  const leer = () => ({ ungenau: 0, fehler: 0, patzer: 0 });
  const zaehl = { weiss: leer(), schwarz: leer() };
  for (const z of zuege) if (z.urteil) zaehl[z.weiss ? 'weiss' : 'schwarz'][z.urteil]++;
  return { ids, kurve, zuege, genauigkeit: { weiss: seite(true), schwarz: seite(false) }, zaehl, vollstaendig };
}

export const URTEIL_ZEICHEN: Record<Exclude<Urteil, null>, string> = { ungenau: '?!', fehler: '?', patzer: '??' };

// ---- Zug-Labels wie Tempo/chess.com (Leon 15.12.): auf dem Brett und in der Zugliste
export type Label = 'buch' | 'bester' | 'exzellent' | 'gut' | 'ungenau' | 'fehler' | 'patzer';
/** Label aus dem Verlust an Gewinnchance (Prozentpunkte); Buch setzt die Analyse selbst */
export function labelVon(z: ZugReview): Label {
  if (z.urteil) return z.urteil;
  const verlust = z.vorher - z.nachher;
  return verlust <= 1 ? 'bester' : verlust <= 2.5 ? 'exzellent' : 'gut';
}
export const LABEL_FARBE: Record<Label, string> = {
  buch: '#a8865f',
  bester: '#2f9e5b',
  exzellent: '#26a69a',
  gut: '#7cb342',
  ungenau: '#e3b008',
  fehler: '#ef8a2b',
  patzer: '#d9443b',
};
export const LABEL_ZEICHEN: Record<Label, string> = { buch: '', bester: '★', exzellent: '!', gut: '✓', ungenau: '?!', fehler: '?', patzer: '??' };
/** kleines aufgeschlagenes Buch (Tabler „book“) im 24er-Raster */
const BUCH_PFAD = 'M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6v13M12 6v13M21 6v13';
/** SVG-Plakette für Chessground (customSvg, Feld = 100 × 100), oben rechts im Zielfeld */
export function plakette(l: Label): string {
  const f = LABEL_FARBE[l];
  const innen =
    l === 'buch'
      ? `<g transform="translate(71 11) scale(0.75)"><path d="${BUCH_PFAD}" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g>`
      : `<text x="80" y="${l === 'bester' ? 28 : 27.5}" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="700" font-size="${LABEL_ZEICHEN[l].length > 1 ? 15 : 19}" fill="#fff">${LABEL_ZEICHEN[l]}</text>`;
  return `<g><circle cx="80" cy="20" r="17" fill="${f}" stroke="#fff" stroke-width="2.5"/>${innen}</g>`;
}
