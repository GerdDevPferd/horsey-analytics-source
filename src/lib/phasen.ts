// Auswertung › Phasen (Leon 25.12.): Fehler je Spielphase und typischer Verlauf der Gewinnchance.
// Grundlage sind nur Partien, in denen jede Stellung bewertet ist. Wer Partien zum Analysieren aussucht, nimmt öfter
// Niederlagen; deshalb zählen Siege, Remis und Niederlagen hier so stark, wie sie unter allen Partien vorkommen.
// Probe an 2.146 ganz durchgerechneten Partien, davon 425 von Lichess analysiert: Der Verlauf aus den 425 lag ohne
// Ausgleich bis 3, mit Ausgleich höchstens 1 Prozentpunkt neben dem aller Partien, je Phase blieb die Fehlerquote auf 1 je 100 Züge genau.
import { cpNach, jePartieMerken, STUFEN, zuegeSammeln, type Phase, type Stufe } from './fehlerKarte';
import { ownResult, type GameEntry } from './games';
import { gewinnchance, plyCount, tempoVon } from './lc';

export const PHASEN: Phase[] = ['eroeffnung', 'mittelspiel', 'endspiel'];
export type Ergebnis = 'S' | 'R' | 'N';
export const ERGEBNISSE: Ergebnis[] = ['S', 'R', 'N'];
const PUNKTE: Record<Ergebnis, number> = { S: 100, R: 50, N: 0 };

/** Züge und Fehler einer Seite in einer Phase */
interface Seite {
  zuege: number;
  fehler: Record<Stufe, number>;
}
export interface Werte {
  g: GameEntry;
  erg: Ergebnis;
  tempo: string;
  phasen: Partial<Record<Phase, { ab: number; ich: Seite; er: Seite; delta: number }>>;
  /** Gewinnchance (0–100, eigene Sicht) nach jedem Halbzug, [0] = Anfangsstellung */
  chancen: number[];
}

/** Ist jede Stellung bewertet? (Lichess-Analyse, Review oder im Hintergrund nachgerechnet; die Schlussstellung darf fehlen) */
export function ganzBewertet(g: GameEntry): boolean {
  if (!g.evals?.length && !g.evals_lokal) return false;
  const n = plyCount(g);
  if (n < 2) return false;
  for (let ply = 1; ply < n; ply++) if (cpNach(g, ply) === null) return false;
  return true;
}

const leer = (): Seite => ({ zuege: 0, fehler: { ungenau: 0, fehler: 0, blunder: 0 } });
const STUFENLISTE = Object.keys(STUFEN) as Stufe[];

/** Rechnet die ganz bewerteten Partien einmal durch; Filter und Gewichte danach sind billig */
export const auswerten = (partien: GameEntry[]): Werte[] => partien.flatMap((g) => werteDerPartie(g) ?? []);
const werteDerPartie = jePartieMerken((g): Werte | null => {
  const erg = ownResult(g);
  if (!erg || !ganzBewertet(g)) return null;
  const vz = g.farbe === 'white' ? 1 : -1;
  const chancen: number[] = [];
  for (let ply = 0; ply <= plyCount(g); ply++) {
    const cp = cpNach(g, ply);
    if (cp !== null) chancen.push(gewinnchance(vz * cp));
  }
  const phasen: Werte['phasen'] = {};
  zuegeSammeln([g]).forEach((z, ply) => {
    const p = (phasen[z.phase] ??= { ab: ply, ich: leer(), er: leer(), delta: 0 });
    const s = z.eigen ? p.ich : p.er;
    s.zuege++;
    for (const st of STUFENLISTE) if (z.verlust >= STUFEN[st]) s.fehler[st]++;
    p.delta += chancen[ply + 1] - chancen[ply];
  });
  return { g, erg, tempo: tempoVon(g), phasen, chancen };
});

export const MIN_ZELLE = 5;
/** Gewicht je bewerteter Partie, sodass Ergebnis (und wo möglich Tempo) so verteilt sind wie unter `alle`; Schnitt 1 */
export function gewichte(bewertet: Werte[], alle: GameEntry[]): number[] {
  const zaehlen = (l: string[]) => l.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>());
  const mitErg = alle.flatMap((g) => {
    const erg = ownResult(g);
    return erg ? [{ erg, tempo: tempoVon(g) }] : [];
  });
  const fein = (x: { erg: Ergebnis; tempo: string }) => `${x.tempo}|${x.erg}`;
  const nur = (x: { erg: Ergebnis }) => x.erg;
  // fein nur, wenn keine Gruppe an einer Handvoll Partien hängt
  const da = zaehlen(bewertet.map(fein));
  const schluessel = [...zaehlen(mitErg.map(fein)).keys()].every((k) => (da.get(k) ?? 0) >= MIN_ZELLE) ? fein : nur;
  const soll = zaehlen(mitErg.map(schluessel));
  const ist = zaehlen(bewertet.map(schluessel));
  const roh = bewertet.map((w) => (soll.get(schluessel(w)) ?? 0) / ist.get(schluessel(w))!);
  const summe = roh.reduce((a, b) => a + b, 0);
  return summe ? roh.map((x) => (x * roh.length) / summe) : roh.map(() => 1);
}

/** Ab so vielen Fehlern je 100 Züge ist ein Unterschied nennenswert (wie im Überblick) */
export const MINDEST = 1.5;
export interface PhasenZeile {
  phase: Phase;
  /** Partien, die diese Phase erreichten; `anteilPartien` gewichtet in Prozent */
  n: number;
  anteilPartien: number;
  /** typischer Beginn (Median) als Zugnummer */
  abZug: number;
  /** Fehler je 100 Züge */
  ich: number;
  er: number;
  /** Fehler je Partie, über alle Partien gerechnet */
  ichPartie: number;
  erPartie: number;
  /** Anteil an allen eigenen Fehlern in Prozent */
  anteil: number;
  /** Änderung der Gewinnchance in der Phase, im Schnitt der Partien, die sie erreichten */
  delta: number;
  /** 95-%-Spanne von delta */
  deltaPm: number;
  /** Unterscheidet sich deine Fehlerquote klar von der deiner Gegner? 1 = du machst mehr */
  klar: -1 | 0 | 1;
}
export function phasenFehler(werte: Werte[], gew: number[], stufe: Stufe): PhasenZeile[] {
  const sum = (f: (w: Werte) => number) => werte.reduce((a, w, i) => a + gew[i] * f(w), 0);
  const alleGew = sum(() => 1);
  const alleFehler = sum((w) => PHASEN.reduce((a, p) => a + (w.phasen[p]?.ich.fehler[stufe] ?? 0), 0));
  return PHASEN.flatMap((phase): PhasenZeile[] => {
    const f = (s: 'ich' | 'er') => sum((w) => w.phasen[phase]?.[s].fehler[stufe] ?? 0);
    const z = (s: 'ich' | 'er') => sum((w) => w.phasen[phase]?.[s].zuege ?? 0);
    const [fi, fe, zi, ze] = [f('ich'), f('er'), z('ich'), z('er')];
    const mit = werte.filter((w) => w.phasen[phase]);
    if (!mit.length || !zi || !ze) return [];
    const [qi, qe] = [fi / zi, fe / ze];
    // Streuung nach Partien: Fehler derselben Partie hängen zusammen
    let v = 0;
    werte.forEach((w, i) => {
      const p = w.phasen[phase];
      if (p) v += (gew[i] * ((p.ich.fehler[stufe] - qi * p.ich.zuege) / zi - (p.er.fehler[stufe] - qe * p.er.zuege) / ze)) ** 2;
    });
    const ab = mit.map((w) => w.phasen[phase]!.ab).sort((a, b) => a - b);
    const erreicht = sum((w) => (w.phasen[phase] ? 1 : 0));
    const delta = sum((w) => w.phasen[phase]?.delta ?? 0) / erreicht;
    const vDelta = werte.reduce((a, w, i) => a + (w.phasen[phase] ? (gew[i] * (w.phasen[phase]!.delta - delta)) ** 2 : 0), 0) / erreicht ** 2;
    return [{
      phase,
      n: mit.length,
      anteilPartien: (100 * erreicht) / alleGew,
      abZug: (ab[ab.length >> 1] >> 1) + 1,
      ich: 100 * qi,
      er: 100 * qe,
      ichPartie: fi / alleGew,
      erPartie: fe / alleGew,
      anteil: alleFehler ? (100 * fi) / alleFehler : 0,
      delta,
      deltaPm: 1.96 * Math.sqrt(vDelta),
      // 2,4 statt 2 Streuungen, weil drei Phasen verglichen werden
      klar: mit.length >= 20 && 100 * Math.abs(qi - qe) >= MINDEST && Math.abs(qi - qe) > 2.4 * Math.sqrt(v) ? (Math.sign(qi - qe) as 1 | -1) : 0,
    }];
  });
}

export interface VerlaufPunkt {
  zug: number;
  /** Gewinnchance im Schnitt; beendete Partien zählen mit ihrem Ergebnis weiter */
  alle: number;
  S: number | null;
  R: number | null;
  N: number | null;
  /** so viele Prozent der Partien laufen noch */
  laufen: number;
}
/** Verlauf nach vollen Zügen. Beendete Partien bleiben mit 100, 50 oder 0 dabei; sonst verschöbe sich der Schnitt
 *  allein dadurch, dass klare Partien früher enden. Schluss, sobald weniger als ein Zehntel der Partien läuft. */
export function chancenVerlauf(werte: Werte[], gew: number[], bisZug = 80): VerlaufPunkt[] {
  const out: VerlaufPunkt[] = [];
  const alleGew = gew.reduce((a, b) => a + b, 0);
  if (!alleGew) return out;
  for (let zug = 0; zug <= bisZug; zug++) {
    const s = { S: [0, 0], R: [0, 0], N: [0, 0] };
    let summe = 0;
    let laufen = 0;
    werte.forEach((w, i) => {
      const da = 2 * zug < plyCount(w.g);
      const v = da ? w.chancen[2 * zug] : PUNKTE[w.erg];
      if (da) laufen += gew[i];
      summe += gew[i] * v;
      s[w.erg][0] += gew[i] * v;
      s[w.erg][1] += gew[i];
    });
    if (zug > 1 && laufen / alleGew < 0.1) break;
    const m = (e: Ergebnis) => (s[e][1] ? s[e][0] / s[e][1] : null);
    out.push({ zug, alle: summe / alleGew, S: m('S'), R: m('R'), N: m('N'), laufen: (100 * laufen) / alleGew });
  }
  return out;
}

/** Anteil der Ergebnisse in Prozent */
export function anteile(l: (Ergebnis | null | undefined | '')[]): Record<Ergebnis, number> {
  const da = l.filter((x): x is Ergebnis => !!x);
  return Object.fromEntries(ERGEBNISSE.map((e) => [e, da.length ? (100 * da.filter((x) => x === e).length) / da.length : 0])) as Record<Ergebnis, number>;
}
