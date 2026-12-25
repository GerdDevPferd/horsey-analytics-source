// Auswertung › Überblick (Leon 25.12.): Aus allen Auswertungen nur das, was die Zahl der Partien wirklich hergibt, und
// wann es auffiel: eine Weile lang und dann nicht mehr, oder erst seit Kurzem.
// Jede Aussage („Insight“) ist ein Wert je Partie, der gegen 0 oder gegen die übrigen Partien geprüft wird:
//  - Partien einer Sitzung hängen zusammen, deshalb zählt der Fehler des Mittelwerts Tage (Stand) oder Wochen (Wechsel).
//  - Ein Wechsel gilt nur, wenn sich die Abschnitte selbst deutlich unterscheiden. „Hier gesichert, dort nicht“ reicht
//    nicht: Das käme schon durch wenige Partien in einem Abschnitt zustande, und an der Grenze spränge es hin und her.
//  - Bei vielen Kennzahlen fallen immer einige zufällig auf. Gezeigt wird, was Benjamini-Hochberg übrig lässt; besteht es
//    auch die strengere Prüfung nach Holm, gilt es als sicher, sonst steht „wahrscheinlich“ dabei.
//  - Was gesichert, aber winzig ist, bleibt weg (Mindestgröße je Kennzahl).
// Gegner ändern sich mit dem Rating: Punkte zählen gegenüber der Erwartung aus beiden Ratings, alles andere gegenüber dem
// Gegner derselben Partie.
import { cpNach, STUFEN, zuegeSammeln, type Phase } from './fehlerKarte';
import { ownResult, type Color, type GameEntry } from './games';
import * as LC from './lc';
import { bedenkzeit, uhrNach } from './zeitnutzung';

export const NIVEAU = 0.05;
export const QUOTE = { stand: 0.05, wechsel: 0.1 } as const;
/** so viele Partien braucht jede Seite eines Vergleichs */
export const MIN_GRUPPE = 30;
/** und so viele eine Eröffnung: darunter waren in der Probe die meisten Fehlalarme */
export const MIN_EROEFFNUNG = 40;
/** nach einem Wechsel wird erst ab so vielen Partien gesucht, und so viele braucht jeder Abschnitt */
export const MIN_WECHSEL = 200;
export const MIN_ABSCHNITT = 50;
/** so viele (gleich große) Tage bzw. Wochen braucht jede Seite, sonst lässt sich die Streuung nicht schätzen */
export const MIN_BLOECKE = 5;
/** nach diesem Zug wird die Uhr verglichen (wie die große Zahl in Auswertung › Zeit) */
export const UHR_ZUG = 20;
const TAG = 86_400_000;

export type Kennzahl = 'uhr' | 'aufZeit' | 'treue' | 'nachEroeffnung' | 'farbe' | 'eroeffnung' | 'abweichenPunkte' | 'phase';
/** 1 = fällt nach oben auf, −1 = nach unten, 0 = fällt nicht auf */
export type Zustand = 1 | -1 | 0;

export interface Punkt {
  /** Mitte des Abschnitts */
  zeit: number;
  wert: number;
  n: number;
  zustand: Zustand;
}
/** Zeitraum, in dem sich nichts Deutliches geändert hat */
export interface Abschnitt {
  von: number;
  /** Zeit der letzten Partie darin */
  bis: number;
  zustand: Zustand;
  /** die beiden Werte für die Anzeige (Gruppe und Vergleich, oder du und Gegner) */
  a: number;
  b: number;
  diff: number;
  n: number;
}
export type Lage = 'neu' | 'vorbei' | 'durchgehend';
/** Eine übergeordnete Eröffnung ohne ihre Untervarianten, die in dieselbe Richtung auffallen */
export interface Ohne {
  /** Namen der weggelassenen Untervarianten */
  namen: string[];
  n: number;
  /** Punkte gegenüber der Erwartung ohne sie */
  a: number;
  /** daran = der Rest ist höchstens halb so auffällig, auch = fällt auch ohne sie auf, unklar = weder noch, wenige = zu wenig übrig */
  art: 'daran' | 'auch' | 'unklar' | 'wenige';
}
export interface Aussage {
  id: string;
  kennzahl: Kennzahl;
  tempo: string;
  /** neu = fällt erst jetzt auf (oder wieder), vorbei = fiel eine Weile auf, durchgehend = ohne Wechsel */
  lage: Lage;
  /** über alle Partien */
  gesamt: Abschnitt;
  /** nach Zeit; bei Aussagen ohne Wechsel nur einer */
  abschnitte: Abschnitt[];
  /** der auffällige Abschnitt, um den es geht: der jetzige, bei „vorbei“ der letzte auffällige */
  zeigt: Abschnitt;
  /** 1 = gut für dich, −1 = schlecht, 0 = ohne Urteil; bei „vorbei“ ist das Ende einer Schwäche gut */
  gut: 1 | -1 | 0;
  /** besteht auch die strengere Prüfung (nur bei gezeigten Aussagen) */
  sicher?: boolean;
  p: number;
  verlauf: Punkt[];
  farbe?: Color;
  /** Name der Eröffnung oder Phase */
  name?: string;
  /** Id der nächsten übergeordneten Eröffnung, die auch gezeigt wird */
  unter?: string;
  ohne?: Ohne;
  /** Uhr: häufigste Grundzeit in Sekunden, um den Anteil in Sekunden zu zeigen */
  basis?: number;
}
export interface Ergebnis {
  /** Gezeigtes */
  aussagen: Aussage[];
  /** alle Prüfungen, die genug Partien hatten */
  geprueft: Aussage[];
  /** je Tempo die Zahl der Partien */
  partien: Record<string, number>;
}

interface Wert {
  v: number;
  t: number;
  /** Schicht für die Veränderung: Plattform und Bedenkzeit */
  s?: string;
  /** Fehlerquoten für die Anzeige (Phasen) */
  ich?: number;
  er?: number;
}
const mittel = (l: { v: number }[]) => l.reduce((s, x) => s + x.v, 0) / l.length;

/** Zweiseitiger p-Wert der t-Verteilung (Simpson über die Dichte; genau genug für die Entscheidung) */
export function pWert(t: number, df: number): number {
  const x = Math.abs(t);
  // darüber gleicht sie der Normalverteilung, und die Spitze würde für die Schritte zu schmal
  df = Math.min(df, 400);
  if (!Number.isFinite(x)) return x === Infinity ? 0 : 1;
  // Ersetzung t = √df·tan(θ): Integral von cos^(df−1) über [0, θ] geteilt durch das über [0, π/2]
  const f = (o: number) => Math.cos(o) ** (df - 1);
  const flaeche = (von: number, bis: number) => {
    const n = 400;
    const h = (bis - von) / n;
    let s = f(von) + f(bis);
    for (let i = 1; i < n; i++) s += f(von + i * h) * (i % 2 ? 4 : 2);
    return (s * h) / 3;
  };
  const o = Math.atan(x / Math.sqrt(df));
  const rest = flaeche(o, Math.PI / 2);
  return Math.min(1, rest / (flaeche(0, o) + rest));
}

/** Ein Block (Tag oder Woche): Summe seiner Abweichungen und sein Anteil an der eigenen Seite */
interface Block {
  u: number;
  seiten: number[];
}
/**
 * p-Wert eines Unterschieds aus den Einflüssen der einzelnen Partien. Vorsichtig gerechnet, weil wenige und ungleich große
 * Blöcke die Streuung unterschätzen: Ein großer Block zählt stärker (wie beim Weglassen je eines Blocks), es gilt der größere
 * Fehler aus Blöcken und einzelnen Partien, und viele kleine Blöcke zählen bei den Freiheitsgraden wenig.
 * Geprüft an Leons Partien mit zufällig vertauschten Tagen und Seiten.
 */
function pAusEinfluss(diff: number, l: Einfluss[], gruppe: number, seiten: number): number | null {
  const n = Array.from({ length: seiten }, (_, i) => l.filter((x) => x.seite === i).length);
  const je = new Map<number, Block>();
  for (const x of l) {
    const k = Math.floor(x.t / gruppe);
    const b = je.get(k) ?? { u: 0, seiten: n.map(() => 0) };
    b.u += x.u;
    b.seiten[x.seite] += 1 / n[x.seite];
    je.set(k, b);
  }
  const bl = [...je.values()];
  const wirksam = Math.min(...n.map((_, i) => 1 / bl.reduce((s, b) => s + b.seiten[i] ** 2, 0)));
  if (wirksam < MIN_BLOECKE) return null;
  const jeBlock = bl.reduce((s, b) => s + b.u ** 2 / (1 - Math.max(...b.seiten)), 0);
  const jePartie = l.reduce((s, x) => s + (x.u * (1 + 1 / n[x.seite])) ** 2, 0);
  const se = Math.sqrt(Math.max(jeBlock, jePartie));
  // Welch-Satterthwaite: Jeder Block trägt so viel zur Streuung bei, wie sein Anteil an seiner Seite erwarten lässt
  const beitrag = bl.map((b) => b.seiten.reduce((s, h, i) => s + h / n[i], 0));
  const df = beitrag.reduce((s, x) => s + x, 0) ** 2 / beitrag.reduce((s, x) => s + x * x, 0) - seiten;
  return se ? pWert(diff / se, Math.max(1, df)) : 1;
}

/** Unterschied der Mittelwerte a − b (ohne b: a gegen 0); Partien derselben `gruppe` (Tag, Woche) gelten als abhängig. */
export function vergleich(a: Wert[], b: Wert[] | null, gruppe: number): { diff: number; p: number } | null {
  const seiten = b ? [a, b] : [a];
  const m = seiten.map(mittel);
  const diff = m[0] - (m[1] ?? 0);
  const p = pAusEinfluss(diff, seiten.flatMap((l, seite) => l.map((x) => ({ u: ((seite ? -1 : 1) * (x.v - m[seite])) / l.length, t: x.t, seite }))), gruppe, seiten.length);
  return p === null ? null : { diff, p };
}

interface Einfluss {
  u: number;
  t: number;
  seite: number;
}
/** Veränderung ab dem Zeitpunkt `zeit` bei gleicher Mischung aus Plattform und Bedenkzeit: Wer zuletzt mehr 3+2 und weniger
 *  5+0 spielt, hat allein dadurch weniger Zeit übrig. Dazu der Einfluss jeder Partie darauf. */
function schichten(l: Wert[], zeit: number, mind: number): { diff: number; einfluss: Einfluss[] } | null {
  const je = new Map<string, { n: number; neu: number; v: number; vNeu: number }>();
  for (const x of l) {
    const k = x.s ?? '';
    const c = je.get(k) ?? { n: 0, neu: 0, v: 0, vNeu: 0 };
    c.n++;
    c.v += x.v;
    if (x.t >= zeit) (c.neu++, (c.vNeu += x.v));
    je.set(k, c);
  }
  // nur Schichten, die es vorher und danach gab
  const gilt = l.map((x) => ({ x, neu: x.t >= zeit, c: je.get(x.s ?? '')! })).filter(({ c }) => c.neu && c.neu < c.n);
  const nNeu = gilt.filter((g) => g.neu).length;
  if (nNeu < mind || gilt.length - nNeu < mind) return null;
  let oben = 0;
  let unten = 0;
  for (const c of new Set(gilt.map((g) => g.c))) {
    oben += c.vNeu - (c.neu * c.v) / c.n;
    unten += c.neu - c.neu ** 2 / c.n;
  }
  const diff = oben / unten;
  return {
    diff,
    einfluss: gilt.map(({ x, neu, c }) => ({ u: ((+neu - c.neu / c.n) * (x.v - (c.v - diff * c.neu) / c.n - (neu ? diff : 0))) / unten, t: x.t, seite: +neu })),
  };
}
/** Hat sich der Wert bei `zeit` geändert? Mit Vergleichspartien: stärker als bei ihnen */
export function veraenderung(a: Wert[], b: Wert[] | null, zeit: number): { diff: number; p: number } | null {
  const x = schichten(a, zeit, MIN_ABSCHNITT);
  const y = b && schichten(b, zeit, MIN_ABSCHNITT);
  if (!x || (b && !y)) return null;
  const diff = x.diff - (y?.diff ?? 0);
  const p = pAusEinfluss(diff, [...x.einfluss, ...(y?.einfluss ?? []).map((e) => ({ ...e, u: -e.u, seite: e.seite + 2 }))], 7 * TAG, y ? 4 : 2);
  return p === null ? null : { diff, p };
}

/** Punkte (0–100) minus Erwartung aus beiden Ratings; Weiß hat etwa 28 Punkte Anzugsvorteil */
export function ueberErwartung(g: GameEntry): number | null {
  const r = ownResult(g);
  if (!r || !g.eigeneElo || !g.gegnerElo) return null;
  const d = g.eigeneElo - g.gegnerElo + (g.farbe === 'white' ? 14 : -14);
  return (r === 'S' ? 100 : r === 'R' ? 50 : 0) - 100 / (1 + 10 ** (-d / 400));
}
const uhrVorsprung = (g: GameEntry): number | null => {
  const u = uhrNach(g, UHR_ZUG);
  const b = bedenkzeit(g);
  return u && b ? (100 * (u.ich - u.er)) / b.basis : null;
};
const mitRep = (g: GameEntry) => !!g.check && g.check.status !== 'nicht_im_rep';
/** ganz bewertet (nicht nur an den Messpunkten) */
const ganz = (g: GameEntry) => !!g.evals && g.evals.length > 0;

interface Quote {
  ich: number;
  er: number;
}
/** Fehlerquote beider Seiten in Prozent der Züge je Phase */
const quotenVon = new WeakMap<NonNullable<GameEntry['evals']>, Partial<Record<Phase, Quote>>>();
function quoten(g: GameEntry): Partial<Record<Phase, Quote>> {
  const da = quotenVon.get(g.evals!);
  if (da) return da;
  const n: Record<string, [number, number, number, number]> = {};
  for (const z of zuegeSammeln([g])) {
    const x = (n[z.phase] ??= [0, 0, 0, 0]);
    const i = z.eigen ? 0 : 2;
    x[i]++;
    if (z.verlust >= STUFEN.fehler) x[i + 1]++;
  }
  const q = Object.fromEntries(Object.entries(n).flatMap(([k, [a, b, c, d]]) => (a >= 5 && c >= 5 ? [[k, { ich: (100 * b) / a, er: (100 * d) / c }]] : [])));
  quotenVon.set(g.evals!, q);
  return q;
}

const werte = (l: GameEntry[], f: (g: GameEntry) => number | null): Wert[] =>
  l.flatMap((g) => {
    const v = f(g);
    return v === null ? [] : [{ v, t: g.zeit_ms, s: `${g.plattform}|${g.tc ?? ''}` }];
  });

/** Holm: von der kleinsten Wahrscheinlichkeit aufwärts, bis eine die Schwelle verfehlt */
export function holm<T extends { p: number }>(l: T[], niveau = NIVEAU): T[] {
  const s = [...l].sort((a, b) => a.p - b.p);
  const bis = s.findIndex((x, i) => x.p > niveau / (s.length - i));
  return bis < 0 ? s : s.slice(0, bis);
}
/** Benjamini-Hochberg: Von dem, was übrig bleibt, ist im Mittel höchstens der Anteil `quote` Zufall */
export function bh<T extends { p: number }>(l: T[], quote: number): T[] {
  const s = [...l].sort((a, b) => a.p - b.p);
  let n = 0;
  s.forEach((x, i) => x.p <= (quote * (i + 1)) / s.length && (n = i + 1));
  return s.slice(0, n);
}

/** Mindestgröße, ab der eine gesicherte Aussage auch nennenswert ist */
export const MINDEST: Record<Kennzahl, number> = { uhr: 5, aufZeit: 5, treue: 10, nachEroeffnung: 2, farbe: 6, eroeffnung: 8, abweichenPunkte: 6, phase: 1.5 };
/** Ist ein höherer Wert gut für dich? Die Uhr bleibt ohne Urteil: Zeit im Repertoire zum Erinnern ist in Ordnung (Leon).
 *  Eine schwächere Farbe ist immer eine Schwäche. */
const HOCH_GUT: Record<Kennzahl, 1 | -1 | 0> = { uhr: 0, aufZeit: 1, treue: 1, nachEroeffnung: 1, farbe: 1, eroeffnung: 1, abweichenPunkte: 1, phase: -1 };

function haeufigste(l: number[]): number {
  const n = new Map<number, number>();
  for (const x of l) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

interface Insight {
  kennzahl: Kennzahl;
  a: Wert[];
  /** Vergleichspartien; null = gegen 0 */
  b: Wert[] | null;
  /** Anteile „du“/„Gegner“ (−100/+100 je Partie) statt Mittelwerten zeigen */
  anteile?: boolean;
  farbe?: Color;
  name?: string;
  basis?: number;
  /** Eröffnung: ihre Partien */
  games?: GameEntry[];
}

function insights(partien: GameEntry[]): Insight[] {
  const ueber = (l: GameEntry[]) => werte(l, ueberErwartung);
  const out: Insight[] = [];
  out.push({ kennzahl: 'uhr', a: werte(partien, uhrVorsprung), b: null, basis: haeufigste(partien.flatMap((g) => bedenkzeit(g)?.basis ?? [])) });
  const mitEnde = partien.filter((g) => g.aufZeit !== undefined && g.uhr?.length);
  out.push({ kennzahl: 'aufZeit', a: werte(mitEnde, (g) => (!g.aufZeit ? 0 : ownResult(g) === 'N' ? -100 : 100)), b: null, anteile: true });
  const rep = partien.filter(mitRep);
  // wer verlässt das Repertoire zuerst?
  out.push({ kennzahl: 'treue', a: werte(rep, (g) => ({ abweichung: -100, neuerung: 100, ende: 0, nicht_im_rep: 0 })[g.check!.status]), b: null, anteile: true });
  out.push({
    kennzahl: 'nachEroeffnung',
    a: werte(partien, (g) => {
      const cp = cpNach(g, 2 * LC.BEWERTUNG_NACH_ZUG);
      return cp === null ? null : LC.gewinnchance(g.farbe === 'white' ? cp : -cp) - 50;
    }),
    b: null,
  });
  out.push({ kennzahl: 'farbe', a: ueber(partien.filter((g) => g.farbe === 'white')), b: ueber(partien.filter((g) => g.farbe === 'black')) });
  for (const gr of LC.eroeffnungenMitUnter(partien, MIN_EROEFFNUNG)) {
    const drin = new Set(gr.games);
    out.push({ kennzahl: 'eroeffnung', a: ueber(gr.games), b: ueber(partien.filter((g) => g.farbe === gr.farbe && !drin.has(g))), farbe: gr.farbe, name: gr.name, games: gr.games });
  }
  out.push({ kennzahl: 'abweichenPunkte', a: ueber(rep.filter((g) => g.check!.status === 'abweichung')), b: ueber(rep.filter((g) => g.check!.status !== 'abweichung')) });
  // Fehler: Wer Partien zum Analysieren aussucht, nimmt oft Niederlagen. Deshalb zählt nicht der Abstand zum Gegner selbst,
  // sondern ob er in einer Phase anders ist als in den übrigen Phasen derselben Partien.
  const PHASEN = ['eroeffnung', 'mittelspiel', 'endspiel'] as const;
  const bewertet = partien.filter(ganz).map((g) => ({ g, q: quoten(g) }));
  for (const ph of PHASEN) {
    const a = bewertet.flatMap(({ g, q }): Wert[] => {
      const andere = PHASEN.filter((x) => x !== ph && q[x]).map((x) => q[x]!.ich - q[x]!.er);
      const e = q[ph];
      return e && andere.length ? werte([g], () => e.ich - e.er - andere.reduce((x, y) => x + y, 0) / andere.length).map((w) => ({ ...w, ich: e.ich, er: e.er })) : [];
    });
    out.push({ kennzahl: 'phase', a, b: null, name: ph });
  }
  return out.filter((x) => x.a.length >= MIN_GRUPPE && (!x.b || x.b.length >= MIN_GRUPPE));
}

const im = (l: Wert[], von: number, bis: number) => l.filter((x) => x.t >= von && x.t < bis);
const anteil = (l: Wert[], v: number) => (100 * l.filter((x) => x.v === v).length) / l.length;

/** Werte eines Zeitraums [von, bis) und ob das Insight darin auffällt */
function abschnitt(x: Insight, von: number, bis: number): (Abschnitt & { p: number }) | null {
  const a = im(x.a, von, bis);
  const b = x.b && im(x.b, von, bis);
  if (a.length < MIN_GRUPPE || (b && b.length < MIN_GRUPPE)) return null;
  const v = vergleich(a, b, TAG);
  if (!v) return null;
  const [ma, mb] = x.anteile ? [anteil(a, -100), anteil(a, 100)] : x.kennzahl === 'phase' ? [mittel(a.map((w) => ({ v: w.ich! }))), mittel(a.map((w) => ({ v: w.er! })))] : [mittel(a), b ? mittel(b) : 0];
  const zustand = (v.p < NIVEAU && Math.abs(v.diff) >= MINDEST[x.kennzahl] ? Math.sign(v.diff) : 0) as Zustand;
  return { von: a[0].t, bis: a.at(-1)!.t, zustand, a: ma, b: mb, diff: v.diff, n: a.length, p: v.p };
}

/** Der Monatsanfang, an dem sich der Wert am deutlichsten ändert, mit p-Wert (die Suche ist eingerechnet) */
export function besterWechsel(x: Pick<Insight, 'a' | 'b'>, von: number, bis: number): { zeit: number; p: number } | null {
  const l = im(x.a, von, bis);
  if (l.length < 2 * MIN_ABSCHNITT) return null;
  const b = x.b && im(x.b, von, bis);
  let best: { zeit: number; p: number } | null = null;
  let k = 0;
  const d = new Date(l[0].t);
  for (let m = 1; ; m++) {
    const zeit = new Date(d.getFullYear(), d.getMonth() + m, 1).getTime();
    if (zeit > l.at(-1)!.t) break;
    const v = veraenderung(l, b, zeit);
    if (!v) continue;
    k++;
    if (!best || v.p < best.p) best = { zeit, p: v.p };
  }
  return best && { zeit: best.zeit, p: Math.min(1, best.p * SUCHE(k)) };
}
/** Unter vielen möglichen Monaten sieht immer einer nach Wechsel aus; benachbarte hängen aber stark zusammen.
 *  An 400 Fassungen von Leons Partien mit zufällig vertauschten Tagen und Seiten eingestellt: 9 % zeigten einen Wechsel. */
const SUCHE = (k: number) => k ** 0.75;

/** Zerlegt die Zeit an deutlichen Wechseln; benachbarte Abschnitte mit gleichem Zustand werden wieder eins */
function zerlegen(x: Insight, zeit: number): Abschnitt[] | null {
  const grenzen = [-Infinity, zeit, Infinity];
  for (let i = 0; i < grenzen.length - 1 && grenzen.length < 6; ) {
    const w = besterWechsel(x, grenzen[i], grenzen[i + 1]);
    if (w && w.p < NIVEAU / 5) grenzen.splice(i + 1, 0, w.zeit);
    else i++;
  }
  const bau = (g: number[]) => g.slice(1).map((bis, i) => abschnitt(x, g[i], bis));
  for (;;) {
    const l = bau(grenzen);
    if (l.some((s) => !s)) return null;
    const teile = l as Abschnitt[];
    // Neben einem auffälligen Abschnitt entscheidet auch der Vergleich mit ihm: Unauffällig ist, wovon höchstens die
    // Hälfte übrig ist, nicht was bloß unsicher ist. Und ein kleiner Rest unter einem Viertel zählt nicht als auffällig.
    const vorher = teile.map((s) => ({ ...s }));
    teile.forEach((s, i) => {
      const daneben = Math.max(0, ...[vorher[i - 1], vorher[i + 1]].filter((n) => n?.zustand && Math.sign(n.diff) === Math.sign(s.diff)).map((n) => Math.abs(n.diff)));
      const rest = daneben ? Math.abs(s.diff) / daneben : 1;
      if (s.zustand && rest < 1 / 4) s.zustand = 0;
      else if (!s.zustand && daneben && rest > 1 / 2 && Math.abs(s.diff) >= MINDEST[x.kennzahl]) s.zustand = Math.sign(s.diff) as Zustand;
    });
    const gleich = teile.findIndex((s, i) => i > 0 && s.zustand === teile[i - 1].zustand);
    if (gleich < 0) return teile;
    grenzen.splice(gleich, 1);
    if (grenzen.length === 2) return null;
  }
}

/** Verlauf in Punkten mit ähnlich vielen Partien; an jedem Wechsel beginnt ein neuer */
function verlaufVon(x: Insight, teile: Abschnitt[]): Punkt[] {
  const mb = x.b ? mittel(x.b) : 0;
  return teile.flatMap((s) => {
    const l = x.a.filter((w) => w.t >= s.von && w.t <= s.bis);
    const n = Math.max(1, Math.min(8, Math.round((10 * l.length) / x.a.length), Math.floor(l.length / 20)));
    return Array.from({ length: n }, (_, i) => l.slice(Math.round((i * l.length) / n), Math.round(((i + 1) * l.length) / n))).map((t) => ({ zeit: t[t.length >> 1].t, wert: mittel(t) - mb, n: t.length, zustand: s.zustand }));
  });
}

/** Hängt gezeigte Untervarianten an ihre übergeordnete Eröffnung und rechnet, wie diese ohne sie dasteht */
function verknuepfen(aussagen: Aussage[], von: Map<Aussage, Insight>) {
  const er = aussagen.filter((x) => x.kennzahl === 'eroeffnung');
  // unter „nichts Klares“ nur, wo beide für sich genommen auffallen
  const auffaellig = (x: Aussage) => x.sicher !== undefined || !!x.zeigt.zustand;
  for (const x of er) {
    // die nächste: der längste passende Name
    const ueber = er.filter((y) => y.tempo === x.tempo && y.farbe === x.farbe && LC.eroeffnungUnter(x.name!, y.name!)).sort((a, b) => b.name!.length - a.name!.length)[0];
    if (ueber) x.unter = ueber.id;
  }
  for (const x of er) {
    const kinder = er.filter((y) => y.unter === x.id && auffaellig(y) && Math.sign(y.zeigt.diff) === Math.sign(x.zeigt.diff));
    if (!kinder.length || !auffaellig(x)) continue;
    const weg = new Set(kinder.flatMap((y) => von.get(y)!.games!));
    const { games, b } = von.get(x)!;
    const im = (w: Wert) => w.t >= x.zeigt.von && w.t <= x.zeigt.bis;
    const rest = werte(games!.filter((g) => !weg.has(g)), ueberErwartung).filter(im);
    const v = rest.length < MIN_EROEFFNUNG ? null : vergleich(rest, b!.filter(im), TAG);
    const anteil = v ? v.diff / x.zeigt.diff : 0;
    x.ohne = {
      namen: kinder.map((y) => y.name!),
      n: rest.length,
      a: rest.length ? mittel(rest) : 0,
      art: !v ? 'wenige' : v.p < NIVEAU && anteil > 0 && Math.abs(v.diff) >= MINDEST.eroeffnung ? 'auch' : anteil <= 1 / 2 ? 'daran' : 'unklar',
    };
  }
}

/** Alle Insights über alle Tempi; Stand und Wechsel sind jeweils gemeinsam abgesichert */
export function kernpunkte(partien: GameEntry[]): Ergebnis {
  const je = new Map<string, GameEntry[]>();
  for (const g of [...partien].sort((a, b) => a.zeit_ms - b.zeit_ms)) {
    if (!g.zeit_ms || !ownResult(g)) continue;
    const k = LC.tempoVon(g);
    const l = je.get(k);
    if (l) l.push(g);
    else je.set(k, [g]);
  }
  const alle = [...je].flatMap(([tempo, l]) =>
    insights(l).flatMap((x) => {
      const gesamt = abschnitt(x, -Infinity, Infinity);
      return gesamt ? [{ x, tempo, gesamt, p: gesamt.p, w: x.a.length < MIN_WECHSEL ? null : besterWechsel(x, -Infinity, Infinity) }] : [];
    }),
  );
  const mitWechsel = alle.flatMap((k) => (k.w ? [{ k, p: k.w.p }] : []));
  const wechsel = new Set(bh(mitWechsel, QUOTE.wechsel).map((y) => y.k));
  const wechselSicher = new Set(holm(mitWechsel).map((y) => y.k));
  const stand = new Set(bh(alle, QUOTE.stand));
  const standSicher = new Set(holm(alle));

  const aussagen: Aussage[] = [];
  const geprueft: Aussage[] = [];
  const quelle = new Map<Aussage, Insight>();
  for (const k of alle) {
    const { x, tempo, gesamt } = k;
    const teile = wechsel.has(k) ? zerlegen(x, k.w!.zeit) : null;
    const abschnitte = teile ?? [gesamt];
    const jetzt = abschnitte.at(-1)!;
    const lage: Lage = !teile ? 'durchgehend' : jetzt.zustand ? 'neu' : 'vorbei';
    const zeigt = lage === 'vorbei' ? abschnitte.at(-2)! : jetzt;
    const urteil = x.kennzahl === 'farbe' ? -1 : Math.sign(zeigt.diff) * HOCH_GUT[x.kennzahl];
    const { a: _a, b: _b, anteile: _c, games: _d, ...rest } = x;
    const out: Aussage = {
      ...rest, tempo, lage, gesamt, abschnitte, zeigt,
      id: [tempo, x.kennzahl, x.farbe, x.name].filter(Boolean).join('|'),
      gut: ((lage === 'vorbei' ? -urteil : urteil) || 0) as Aussage['gut'],
      p: teile ? k.w!.p : gesamt.p,
      verlauf: [],
    };
    geprueft.push(out);
    quelle.set(out, x);
    if (teile || (stand.has(k) && Math.abs(gesamt.diff) >= MINDEST[x.kennzahl])) {
      out.sicher = (teile ? wechselSicher : standSicher).has(k);
      if (!teile) gesamt.zustand = Math.sign(gesamt.diff) as Zustand;
      out.verlauf = verlaufVon(x, abschnitte);
      aussagen.push(out);
    }
  }
  verknuepfen(aussagen, quelle);
  verknuepfen(geprueft.filter((x) => x.sicher === undefined), quelle);
  return { aussagen, geprueft, partien: Object.fromEntries([...je].map(([k, l]) => [k, l.length])) };
}
