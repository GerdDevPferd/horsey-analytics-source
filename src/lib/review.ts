// Partie-Review (Idee aus Ruru): Stockfish bewertet jede Stellung der Hauptlinie; daraus Gewinnchance-Kurve,
// Genauigkeit je Zug und je Seite sowie Ungenauigkeiten/Fehler/Patzer – nach den Formeln von Lichess
// (lila AccuracyPercent / WinPercent, Advice-Schwellen 5/10/15 Prozentpunkte Gewinnchance).
import { START, type Knoten } from './analysis';
import { Chess, type Position } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseUci, opposite } from 'chessops/util';
import { makeSan } from 'chessops/san';
import type { Role } from 'chessops/types';

export interface ReviewDaten {
  /** Sekunden je Stellung */
  sek: number;
  /** Bewertung aus Sicht von Weiß je Knoten-id: Centipawns (Matt = ±(10000 − n)) */
  cp: Record<number, number>;
  /** bester Zug je Knoten-id (UCI) und Bewertung der zweitbesten Fortsetzung (Sicht Weiß) – ab 20.12. */
  best?: Record<number, string>;
  zweit?: Record<number, number>;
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

/** Bewertung als Text aus Sicht von Weiß, geschrieben wie im PGN ([%eval]): 0.35, -1.20, #3, #-2 */
export function evText(cp: number): string {
  if (Math.abs(cp) >= 9000) return '#' + (cp < 0 ? '-' : '') + (10000 - Math.abs(cp));
  return (cp / 100).toFixed(2);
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

const endstellung = (fen: string | undefined) => (fen ? (posVon(fen)?.isEnd() ?? true) : true);
/** Endstellung ohne legalen Zug: Matt (die Seite am Zug verliert) oder Patt; Stockfish liefert dann 0 bzw. mate 0 */
function mattWert(fen: string): number {
  const p = posVon(fen);
  if (!p?.isCheckmate()) return 0;
  return p.turn === 'white' ? -10000 : 10000;
}
type Rechner = (fen: string, movetime: number, moves?: string[], multipv?: number) => Promise<{ cp: number; best: string | null; lines: { cp: number }[] }>;

/** Alle noch offenen Stellungen der Hauptlinie bewerten. Bei gleicher Rechenzeit bleibt schon Bewertetes stehen.
 *  schritt läuft vor der ersten und nach jeder Stellung. false = abgebrochen */
export async function bewerten(N: (Knoten | null)[], alt: ReviewDaten | undefined, sek: number, ev: Rechner, abbruch: () => boolean, schritt: (d: ReviewDaten, n: number, von: number) => void): Promise<boolean> {
  const d: ReviewDaten = alt && alt.sek === sek ? { sek, cp: { ...alt.cp }, best: { ...(alt.best ?? {}) }, zweit: { ...(alt.zweit ?? {}) } } : { sek, cp: {}, best: {}, zweit: {} };
  // ab 20.12. auch bester Zug und zweitbeste Fortsetzung (für Brillant/Großartig und die Erklärungen)
  const offen = hauptlinie(N).filter((id) => d.cp[id] === undefined || (d.best![id] === undefined && !endstellung(N[id]?.f)));
  const stand = (): ReviewDaten => ({ sek, cp: { ...d.cp }, best: { ...d.best }, zweit: { ...d.zweit } });
  schritt(stand(), 0, offen.length);
  for (const [i, id] of offen.entries()) {
    if (abbruch()) return false;
    const fen = N[id]!.f;
    const r = await ev(fen, Math.round(sek * 1000), undefined, 2);
    if (abbruch()) return false;
    d.cp[id] = r.best ? r.cp : mattWert(fen);
    if (r.best) d.best![id] = r.best;
    if (r.lines[1]) d.zweit![id] = r.lines[1].cp;
    schritt(stand(), i + 1, offen.length);
  }
  return true;
}

/** Stellungen rund um die Fehler (davor und danach), deren bester Zug noch fehlt: mehr brauchen Pfeile und Erklärung nicht */
export function ohneBesten(N: (Knoten | null)[], r: ReviewDaten): number[] {
  const e = auswerten(N, r);
  const ids = e.zuege.flatMap((z) => (z.urteil ? [e.ids[e.ids.indexOf(z.id) - 1], z.id] : []));
  return [...new Set(ids)].filter((id) => r.best?.[id] === undefined && !endstellung(N[id]?.f));
}

export type Urteil = 'ungenau' | 'fehler' | 'patzer' | null;
export interface ZugReview {
  id: number;
  weiss: boolean;
  vorher: number; // Gewinnchance des Ziehenden vor dem Zug
  nachher: number;
  genauigkeit: number;
  urteil: Urteil;
  /** Brillant (Opfer, das hält) bzw. Großartig (einziger guter Zug) – nur mit Daten ab 20.12. */
  extra?: 'brillant' | 'grossartig';
  phase: Phase;
}
export type Phase = 'eroeffnung' | 'mittelspiel' | 'endspiel';
type ProSeite = { weiss: number | null; schwarz: number | null };
export interface ReviewErgebnis {
  ids: number[];
  /** Gewinnchance Weiß je Stellung der Hauptlinie (null = noch nicht bewertet) */
  kurve: (number | null)[];
  zuege: ZugReview[];
  genauigkeit: { weiss: number | null; schwarz: number | null };
  zaehl: { weiss: Record<Exclude<Urteil, null>, number>; schwarz: Record<Exclude<Urteil, null>, number> };
  /** Genauigkeit je Partiephase und Seite (Leon 20.12.) */
  phasen: Record<Phase, ProSeite>;
  vollstaendig: boolean;
}

const WERT: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const posVon = (fen: string): Position | null => {
  const r = parseFen(fen);
  if (!r.isOk) return null;
  const p = Chess.fromSetup(r.value);
  return p.isOk ? p.value : null;
};

/** Partiephase einer Stellung (eigene Faustregel nach der Zahl der Figuren ohne Bauern/Könige):
 *  Endspiel ab höchstens 6 Figuren, Mittelspiel ab Halbzug 25, höchstens 10 Figuren oder gelichteter Grundreihe. */
export function phaseVon(fen: string, ply: number): Phase {
  const brett = fen.split(' ')[0];
  const figuren = (brett.match(/[nbrqNBRQ]/g) ?? []).length;
  if (figuren <= 6) return 'endspiel';
  const reihen = brett.split('/');
  const grund = (r: string, re: RegExp) => (r.match(re) ?? []).length;
  const gelichtet = grund(reihen[7] ?? '', /[NBRQK]/g) < 4 || grund(reihen[0] ?? '', /[nbrqk]/g) < 4;
  if (ply > 24 || figuren <= 10 || gelichtet) return 'mittelspiel';
  return 'eroeffnung';
}

/** Wie viel Material der Gegner sofort gewinnen kann: größter Gewinn über alle eigenen Figuren ohne Bauern/König
 *  (ungedeckt = voller Wert, sonst Wert minus billigster Angreifer). */
function haengend(pos: Position, ich: 'white' | 'black'): number {
  let max = 0;
  const gegner = opposite(ich);
  for (const q of pos.board[ich]) {
    const st = pos.board.get(q)!;
    if (st.role === 'pawn' || st.role === 'king') continue;
    const angreifer = pos.kingAttackers(q, gegner, pos.board.occupied);
    if (angreifer.isEmpty()) continue;
    let billigster = 99;
    for (const a of angreifer) billigster = Math.min(billigster, WERT[pos.board.get(a)!.role] || 99);
    const gedeckt = !pos.kingAttackers(q, ich, pos.board.occupied).isEmpty();
    max = Math.max(max, gedeckt ? WERT[st.role] - billigster : WERT[st.role]);
  }
  return max;
}

/** Opfer: Nach dem Zug kann der Gegner mindestens 2 Bauerneinheiten mehr gewinnen als vorher (abzüglich des Geschlagenen). */
export function istOpfer(fen: string, uci: string): boolean {
  const pos = posVon(fen);
  const m = uci ? parseUci(uci) : undefined;
  if (!pos || !m || !('from' in m)) return false;
  const ich = pos.turn;
  const geschlagen = pos.board.get(m.to);
  const vorher = haengend(pos, ich);
  const nach = pos.clone();
  nach.play(m);
  if (nach.isCheckmate()) return false;
  return haengend(nach, ich) - vorher - (geschlagen ? WERT[geschlagen.role] : 0) >= 2;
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
    const vorId = ids[j - 1];
    const kn = N[ids[j]]!;
    let extra: ZugReview['extra'];
    if (!urteil && verlust <= 2 && r?.best?.[vorId] !== undefined) {
      // Brillant: ein echtes Opfer, nach dem man nicht schlechter steht und das Spiel nicht schon entschieden war
      if (nachher >= 45 && vorher <= 97 && kn.u && istOpfer(N[vorId]!.f, kn.u)) extra = 'brillant';
      // Großartig: der beste Zug, und schon die zweitbeste Fortsetzung hätte mindestens 20 Prozentpunkte gekostet
      else if (r.zweit?.[vorId] !== undefined && kn.u === r.best[vorId]) {
        const zw = winPct(r.zweit[vorId]);
        const zweitSicht = weiss ? zw : 100 - zw;
        if (vorher - zweitSicht >= 20 && nachher >= 25) extra = 'grossartig';
      }
    }
    const phase = phaseVon(N[vorId]!.f, j - 1);
    zuege.push({ id: ids[j], weiss, vorher, nachher, genauigkeit: zugGenauigkeit(vorher, nachher), urteil, extra, phase });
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
  // Phasen: einmal Mittelspiel, nie wieder Eröffnung
  let stufe = 0;
  const RANG: Phase[] = ['eroeffnung', 'mittelspiel', 'endspiel'];
  for (const z of zuege) {
    stufe = Math.max(stufe, RANG.indexOf(z.phase));
    z.phase = RANG[stufe];
  }
  const schnitt = (liste: number[]) => (liste.length ? (mittel(liste) + liste.length / liste.reduce((a, x) => a + 1 / Math.max(x, 0.01), 0)) / 2 : null);
  const phasen = {} as Record<Phase, ProSeite>;
  for (const ph of RANG)
    phasen[ph] = {
      weiss: schnitt(zuege.filter((z) => z.phase === ph && z.weiss).map((z) => z.genauigkeit)),
      schwarz: schnitt(zuege.filter((z) => z.phase === ph && !z.weiss).map((z) => z.genauigkeit)),
    };
  return { ids, kurve, zuege, genauigkeit: { weiss: seite(true), schwarz: seite(false) }, zaehl, phasen, vollstaendig };
}

export const URTEIL_ZEICHEN: Record<Exclude<Urteil, null>, string> = { ungenau: '?!', fehler: '?', patzer: '??' };

// ---- Zug-Labels wie Tempo/chess.com (Leon 15.12.): auf dem Brett und in der Zugliste
export type Label = 'buch' | 'brillant' | 'grossartig' | 'bester' | 'exzellent' | 'gut' | 'ungenau' | 'fehler' | 'patzer';
/** Label aus dem Verlust an Gewinnchance (Prozentpunkte); Buch setzt die Analyse selbst */
export function labelVon(z: ZugReview): Label {
  if (z.urteil) return z.urteil;
  if (z.extra) return z.extra;
  const verlust = z.vorher - z.nachher;
  return verlust <= 1 ? 'bester' : verlust <= 2.5 ? 'exzellent' : 'gut';
}
// Leon 21.12.: Zeichen und Farben der Bewertungen wie auf Lichess (!! ! ?! ? ??); Buch/Bester/Exzellent/Gut gibt es dort
// nicht, sie bleiben eigene (nur auf dem Brett)
export const LABEL_FARBE: Record<Label, string> = {
  buch: '#a8865f',
  brillant: '#168226',
  grossartig: '#22ac38',
  bester: '#2f9e5b',
  exzellent: '#26a69a',
  gut: '#7cb342',
  ungenau: '#56b4e9',
  fehler: '#e69f00',
  patzer: '#df5353',
};
/** In Zugliste und Verlaufskurve nur diese (Leon 21.12.); Buch nur der letzte Buchzug */
export const IN_LISTE: Record<Label, boolean> = { buch: true, brillant: true, grossartig: true, bester: false, exzellent: false, gut: false, ungenau: true, fehler: true, patzer: true };
export const LABEL_ZEICHEN: Record<Label, string> = { buch: '', brillant: '!!', grossartig: '!', bester: '★', exzellent: '+', gut: '✓', ungenau: '?!', fehler: '?', patzer: '??' };
// Zeichen der Plaketten als Formen statt als Schrift (Leon 23.12.): Schriftzeichen sitzen je nach Gerät und Schriftart
// anders und waren nicht mittig. Mittelpunkt (0, 0) = Kreismitte; weiß, Linien in der angegebenen Stärke.
const strich = (d: string, w: number) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const punkt = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`;
const ausruf = (x: number) => strich(`M${x} -8.6V1.8`, 4.4) + punkt(x, 8.2, 2.6);
const frage = (x: number, b: number, w: number) => strich(`M${x - b} -5.2A${b} ${b} 0 1 1 ${x + b * 0.55} ${-5.2 + b * 0.84}C${x + b * 0.17} ${-5.2 + b * 1.09} ${x} .2 ${x} 2.4`, w) + punkt(x, 8.4, w * 0.6);
const mass = (k: number, x: number, y: number, form: string) => `<g transform="translate(${x} ${y}) scale(${k})">${form}</g>`;
const LABEL_FORM: Record<Label, string> = {
  // aufgeschlagenes Buch (Tabler „book“)
  buch: `<g transform="translate(-12 -11.9)">${strich('M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6v13M12 6v13M21 6v13', 2.4)}</g>`,
  brillant: ausruf(-4.3) + ausruf(4.3),
  grossartig: ausruf(0),
  bester: mass(0.88, 0, 0.4, '<path d="M0 -12.5L3.2 -4.4L11.9 -3.9L5.2 1.7L7.3 10.1L0 5.4L-7.3 10.1L-5.2 1.7L-11.9 -3.9L-3.2 -4.4Z" fill="#fff" stroke="#fff" stroke-width="1" stroke-linejoin="round"/>'),
  exzellent: strich('M-7.5 0H7.5M0 -7.5V7.5', 4.4),
  gut: strich('M-7.8 .6L-2.6 5.8L7.8 -5.6', 4.4),
  ungenau: mass(0.92, 0.2, 0, frage(-4.6, 3.9, 3.8) + ausruf(6.6)),
  fehler: mass(0.92, 0, 0.7, frage(0, 5, 4.4)),
  patzer: mass(0.92, 0, 0, frage(-6, 3.6, 3.7) + frage(6, 3.6, 3.7)),
};
/** SVG-Plakette für Chessground (customSvg, Feld = 100 × 100), oben rechts im Zielfeld */
export function plakette(l: Label): string {
  return `<g transform="translate(80 20)"><circle r="17" fill="${LABEL_FARBE[l]}" stroke="#fff" stroke-width="2.5"/>${LABEL_FORM[l]}</g>`;
}

// ---- Klartext-Erklärung des aktuellen Zugs mit Pfeilen (Leon 20.12., eigene Umsetzung)
export interface Erklaerung {
  label: Label;
  text: string;
  /** Pfeile: [von, nach, Farbe] (Farbe als Chessground-Pinsel) */
  pfeile: [string, string, 'green' | 'red' | 'blue'][];
}
const sanVon = (fen: string, uci: string | undefined): string | null => {
  const pos = posVon(fen);
  const m = uci ? parseUci(uci) : undefined;
  return pos && m ? makeSan(pos, m) : null;
};
const istMatt = (cp: number) => Math.abs(cp) >= 9000;

export function erklaeren(N: (Knoten | null)[], erg: ReviewErgebnis, r: ReviewDaten | undefined, id: number, label: Label | undefined, en: boolean): Erklaerung | null {
  const z = erg.zuege.find((x) => x.id === id);
  const j = erg.ids.indexOf(id);
  if (!z || j < 1 || !label || !r) return null;
  const vorId = erg.ids[j - 1];
  const vor = N[vorId]!;
  const kn = N[id]!;
  const pz = (x: number) => Math.round(x) + ' %';
  const ich = (de: string, e: string) => (en ? e : de);
  const gespielt = sanVon(vor.f, kn.u) ?? kn.s ?? '';
  const besterU = r.best?.[vorId];
  const bester = besterU && besterU !== kn.u ? sanVon(vor.f, besterU) : null;
  const antwortU = r.best?.[id];
  const antwort = sanVon(kn.f, antwortU);
  const pfeile: Erklaerung['pfeile'] = [];
  const teile: string[] = [];
  if (label === 'buch') teile.push(ich(`${gespielt} ist ein bekannter Eröffnungszug.`, `${gespielt} is a known opening move.`));
  else if (label === 'brillant') teile.push(ich(`${gespielt} opfert Material, und die Stellung bleibt trotzdem gut (${pz(z.nachher)}). Ein starkes Opfer.`, `${gespielt} gives up material, yet the position stays good (${pz(z.nachher)}). A strong sacrifice.`));
  else if (label === 'grossartig') {
    const zw = r.zweit?.[vorId];
    const zweit = zw === undefined ? null : z.weiss ? winPct(zw) : 100 - winPct(zw);
    teile.push(ich(`${gespielt} war der einzige gute Zug${zweit !== null ? `: schon die zweitbeste Fortsetzung hätte nur ${pz(zweit)} gehalten` : ''}.`, `${gespielt} was the only good move${zweit !== null ? `: even the second-best continuation would have kept only ${pz(zweit)}` : ''}.`));
  } else if (label === 'bester') teile.push(ich(`${gespielt} ist der beste Zug laut Stockfish.`, `${gespielt} is Stockfish’s best move.`));
  else if (label === 'exzellent' || label === 'gut') {
    teile.push(ich(`${gespielt} ist gut (Gewinnchance ${pz(z.vorher)} → ${pz(z.nachher)}).`, `${gespielt} is good (winning chance ${pz(z.vorher)} → ${pz(z.nachher)}).`));
    if (bester) teile.push(ich(`Am genauesten war ${bester}.`, `Most precise was ${bester}.`));
  } else {
    // Fehler: was ist passiert, was wäre besser gewesen?
    teile.push(ich(`Mit ${gespielt} fällt die Gewinnchance von ${pz(z.vorher)} auf ${pz(z.nachher)}.`, `After ${gespielt} the winning chance drops from ${pz(z.vorher)} to ${pz(z.nachher)}.`));
    const cpNach = r.cp[id];
    const nachPos = posVon(kn.f);
    const am = antwortU ? parseUci(antwortU) : undefined;
    const schlaegt = !!(nachPos && am && 'to' in am && nachPos.board.get(am.to));
    if (cpNach !== undefined && istMatt(cpNach) && (cpNach > 0) !== z.weiss) {
      teile.push(ich(`Danach kann der Gegner mattsetzen${antwort ? `, beginnend mit ${antwort}` : ''}.`, `The opponent can now force mate${antwort ? `, starting with ${antwort}` : ''}.`));
    } else if (schlaegt && antwort && am && 'to' in am) {
      const ziel = kn.u?.slice(2, 4) === antwortU!.slice(2, 4);
      teile.push(
        ziel
          ? ich(`Die gezogene Figur kann mit ${antwort} geschlagen werden.`, `The piece you moved can be taken with ${antwort}.`)
          : ich(`Der Gegner gewinnt Material mit ${antwort}.`, `The opponent wins material with ${antwort}.`),
      );
    } else if (antwort) teile.push(ich(`Die stärkste Antwort ist ${antwort}.`, `The strongest reply is ${antwort}.`));
    if (antwortU) pfeile.push([antwortU.slice(0, 2), antwortU.slice(2, 4), 'red']);
    if (bester) {
      const bm = parseUci(besterU!);
      const vorPos = posVon(vor.f);
      const nimmt = !!(vorPos && bm && 'to' in bm && vorPos.board.get(bm.to));
      teile.push(nimmt ? ich(`Besser war ${bester} (gewinnt Material).`, `Better was ${bester} (wins material).`) : ich(`Besser war ${bester}.`, `Better was ${bester}.`));
    }
  }
  if (bester && besterU) pfeile.push([besterU.slice(0, 2), besterU.slice(2, 4), 'green']);
  return { label, text: teile.join(' '), pfeile };
}

// ---- Labels der ganzen Partie (Analysebrett und „Partie durcharbeiten“)
export interface PartieLabels {
  /** je Zug, für das Brett */
  alle: Map<number, Label>;
  /** Zugliste und Kurve (Leon 21.12.): nur der letzte Buchzug, keine guten, exzellenten und besten Züge */
  liste: Map<number, Label>;
  letzterBuch: number;
}
export function partieLabels(N: (Knoten | null)[], erg: ReviewErgebnis, buch: Record<string, string> | null): PartieLabels {
  const alle = new Map(erg.zuege.map((z) => [z.id, labelVon(z)]));
  let letzterBuch = -1;
  if (buch && N[0]!.f === START)
    for (const id of erg.ids.slice(1)) {
      if (!buch[N[id]!.f.split(' ').slice(0, 4).join(' ')]) break;
      if (alle.has(id)) (alle.set(id, 'buch'), (letzterBuch = id));
    }
  const liste = new Map([...alle].filter(([id, l]) => IN_LISTE[l] && (l !== 'buch' || id === letzterBuch)));
  return { alle, liste, letzterBuch };
}
/** Punkte auf der Verlaufskurve: außer dem letzten Buchzug nur die Züge einer Seite */
export const kurvenPunkte = (erg: ReviewErgebnis, l: PartieLabels, weiss: boolean) =>
  erg.zuege.flatMap((z) => (l.liste.has(z.id) && (z.id === l.letzterBuch || z.weiss === weiss) ? [{ id: z.id, label: l.liste.get(z.id)! }] : []));
