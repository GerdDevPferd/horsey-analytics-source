// Auswertung › Überblick (Leon 25.12.): Aus allen Auswertungen nur das, was die Zahl der Partien wirklich hergibt.
// Jede Aussage ist ein Vergleich von Werten je Partie, geprüft wird für alle gemeinsam:
//  - Partien einer Sitzung hängen zusammen, deshalb zählt der Fehler des Mittelwerts Tage (Stand) oder Wochen (Veränderung).
//  - Bei vielen Kennzahlen fallen immer einige zufällig auf. Gezeigt wird, was Benjamini-Hochberg übrig lässt; besteht es
//    auch die strengere Prüfung nach Holm, gilt es als sicher, sonst steht „wahrscheinlich“ dabei.
//    Probe an Leons 2.146 Partien mit zufällig vertauschten Tagen und Seiten: siehe QUOTE.
//  - Was gesichert, aber winzig ist, bleibt weg (Mindestgröße je Kennzahl).
// Gegner ändern sich mit dem Rating: Punkte zählen gegenüber der Erwartung aus beiden Ratings, Uhr und Fehler gegenüber dem
// Gegner derselben Partie, die Leistung aus dem Rating der Gegner.
import { cpNach, STUFEN, zuegeSammeln, type Phase } from './fehlerKarte';
import { ownResult, type Color, type GameEntry } from './games';
import * as LC from './lc';
import { bedenkzeit, uhrNach } from './zeitnutzung';

export const NIVEAU = 0.05;
/** Die Prüfung der Veränderungen ist vorsichtiger als nötig, deshalb dort die höhere Quote */
export const QUOTE = { stand: 0.05, trend: 0.1 } as const;
/** so viele Partien braucht jede Seite eines Vergleichs */
export const MIN_GRUPPE = 30;
/** und so viele eine Eröffnung: darunter waren in der Probe die meisten Fehlalarme */
export const MIN_EROEFFNUNG = 40;
/** „zuletzt“ = letzte 90 Tage, mindestens aber so viele Partien */
export const ZULETZT_TAGE = 90;
export const ZULETZT_PARTIEN = 100;
/** so viele (gleich große) Tage bzw. Wochen braucht jede Seite, sonst lässt sich die Streuung nicht schätzen */
export const MIN_BLOECKE = 5;
/** nach diesem Zug wird die Uhr verglichen (wie die große Zahl in Auswertung › Zeit) */
export const UHR_ZUG = 20;
const TAG = 86_400_000;

export type Kennzahl = 'leistung' | 'uhr' | 'aufZeit' | 'treue' | 'nachEroeffnung' | 'farbe' | 'eroeffnung' | 'abweichenPunkte' | 'phase';

export interface Punkt {
  /** Mitte des Abschnitts */
  zeit: number;
  wert: number;
  n: number;
  /** gehört zum Abschnitt „zuletzt“ */
  neu: boolean;
}
export interface Aussage {
  id: string;
  art: 'stand' | 'trend';
  kennzahl: Kennzahl;
  tempo: string;
  /** Stand: der Wert der Gruppe, Trend: der Wert zuletzt */
  a: number;
  /** Stand: der Vergleichswert, Trend: der Wert davor */
  b: number;
  nA: number;
  nB: number;
  /** a − b, wie geprüft */
  diff: number;
  p: number;
  /** 1 = gut für dich, −1 = schlecht, 0 = ohne Urteil */
  gut: 1 | -1 | 0;
  /** besteht auch die strengere Prüfung (nur bei gezeigten Aussagen) */
  sicher?: boolean;
  /** Beginn von „zuletzt“ (nur Trend) */
  seit?: number;
  verlauf?: Punkt[];
  farbe?: Color;
  /** Name der Eröffnung, Konto oder Phase */
  name?: string;
  /** Uhr: häufigste Grundzeit in Sekunden, um den Anteil in Sekunden zu zeigen */
  basis?: number;
}
export interface Ergebnis {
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
}
const mittel = (l: Wert[]) => l.reduce((s, x) => s + x.v, 0) / l.length;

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
 * Fehler aus Blöcken und einzelnen Partien, und die Freiheitsgrade zählen gleich große Blöcke.
 * Geprüft an Leons Partien mit zufällig vertauschten Tagen und Seiten.
 */
function pAusEinfluss(diff: number, l: { u: number; t: number; seite: number }[], gruppe: number, seiten: number): number | null {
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
  return se ? pWert(diff / se, wirksam - 1) : 1;
}

/** Unterschied der Mittelwerte a − b (ohne b: a gegen 0); Partien derselben `gruppe` (Tag, Woche) gelten als abhängig. */
export function vergleich(a: Wert[], b: Wert[] | null, gruppe: number): { diff: number; p: number } | null {
  const seiten = b ? [a, b] : [a];
  const m = seiten.map(mittel);
  const diff = m[0] - (m[1] ?? 0);
  const p = pAusEinfluss(diff, seiten.flatMap((l, seite) => l.map((x) => ({ u: ((seite ? -1 : 1) * (x.v - m[seite])) / l.length, t: x.t, seite }))), gruppe, seiten.length);
  return p === null ? null : { diff, p };
}

/** Veränderung ab Stelle `ab` in nach Zeit sortierten Werten, bei gleicher Mischung aus Plattform und Bedenkzeit: Wer
 *  zuletzt mehr 3+2 und weniger 5+0 spielt, hat allein dadurch weniger Zeit übrig. Liefert auch die bereinigten Werte. */
export function veraenderung(l: Wert[], ab: number): { diff: number; p: number; neu: Wert[]; alt: Wert[] } | null {
  const je = new Map<string, { n: number; neu: number; v: number; vNeu: number }>();
  l.forEach((x, i) => {
    const k = x.s ?? '';
    const c = je.get(k) ?? { n: 0, neu: 0, v: 0, vNeu: 0 };
    c.n++;
    c.v += x.v;
    if (i >= ab) (c.neu++, (c.vNeu += x.v));
    je.set(k, c);
  });
  // nur Schichten, die es vorher und zuletzt gab
  const gilt = l.map((x, i) => ({ x, neu: i >= ab, c: je.get(x.s ?? '')! })).filter(({ c }) => c.neu && c.neu < c.n);
  if (gilt.length < 2 * MIN_GRUPPE || gilt.filter((g) => g.neu).length < MIN_GRUPPE || gilt.filter((g) => !g.neu).length < MIN_GRUPPE) return null;
  let oben = 0;
  let unten = 0;
  for (const c of new Set(gilt.map((g) => g.c))) {
    oben += c.vNeu - (c.neu * c.v) / c.n;
    unten += c.neu - c.neu ** 2 / c.n;
  }
  const diff = oben / unten;
  /** Schnitt der Schicht ohne die Veränderung */
  const basis = (c: { n: number; neu: number; v: number }) => (c.v - diff * c.neu) / c.n;
  const mitte = gilt.reduce((s, g) => s + (g.neu ? basis(g.c) : 0), 0) / gilt.filter((g) => g.neu).length;
  const p = pAusEinfluss(diff, gilt.map(({ x, neu, c }) => ({ u: ((+neu - c.neu / c.n) * (x.v - basis(c) - (neu ? diff : 0))) / unten, t: x.t, seite: +neu })), 7 * TAG, 2);
  if (p === null) return null;
  const bereinigt = (neu: boolean) => gilt.filter((g) => g.neu === neu).map(({ x, c }) => ({ t: x.t, v: x.v - basis(c) + mitte }));
  return { diff, p, neu: bereinigt(true), alt: bereinigt(false) };
}

/** Punkte (0–100) minus Erwartung aus beiden Ratings; Weiß hat etwa 28 Punkte Anzugsvorteil */
export function ueberErwartung(g: GameEntry): number | null {
  const r = ownResult(g);
  if (!r || !g.eigeneElo || !g.gegnerElo) return null;
  const d = g.eigeneElo - g.gegnerElo + (g.farbe === 'white' ? 14 : -14);
  return (r === 'S' ? 100 : r === 'R' ? 50 : 0) - 100 / (1 + 10 ** (-d / 400));
}
/** Leistung einer Partie in Rating-Punkten: Gegner ± 400; im Mittel die übliche Näherung der Turnierleistung */
export function leistung(g: GameEntry): number | null {
  const r = ownResult(g);
  return r && g.gegnerElo ? g.gegnerElo + (r === 'S' ? 400 : r === 'N' ? -400 : 0) : null;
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

/** Beginn des Abschnitts „zuletzt“ in nach Zeit sortierten Werten; null, wenn auf einer Seite zu wenig übrig bleibt */
export function schnitt(l: Wert[], jetzt: number): number | null {
  if (l.length < 2 * ZULETZT_PARTIEN) return null;
  const i = l.findIndex((x) => x.t >= jetzt - ZULETZT_TAGE * TAG);
  return Math.max(ZULETZT_PARTIEN, Math.min(i < 0 ? l.length : i, l.length - ZULETZT_PARTIEN));
}

/** Verlauf in Abschnitten mit gleich vielen Partien; an der Grenze zu „zuletzt“ beginnt immer ein neuer */
function verlaufVon(alt: Wert[], neu: Wert[]): Punkt[] {
  const teile = (l: Wert[], istNeu: boolean, max: number): Punkt[] => {
    const n = Math.max(1, Math.min(max, Math.floor(l.length / 40)));
    return Array.from({ length: n }, (_, i) => l.slice(Math.round((i * l.length) / n), Math.round(((i + 1) * l.length) / n))).map((s) => ({ zeit: s[s.length >> 1].t, wert: mittel(s), n: s.length, neu: istNeu }));
  };
  return [...teile(alt, false, 8), ...teile(neu, true, 4)];
}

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
export const MINDEST: Record<Kennzahl, number> = {
  leistung: 40, uhr: 5, aufZeit: 5, treue: 8, nachEroeffnung: 2, farbe: 6, eroeffnung: 8, abweichenPunkte: 6, phase: 1.5,
};
/** ist ein höherer Wert gut für dich? Die Uhr bleibt ohne Urteil: Zeit im Repertoire zum Erinnern ist in Ordnung (Leon) */
const HOCH_GUT: Record<Kennzahl, 1 | -1 | 0> = {
  leistung: 1, uhr: 0, aufZeit: 1, treue: 1, nachEroeffnung: 1, farbe: 1, eroeffnung: 1, abweichenPunkte: 1, phase: -1,
};

function haeufigste(l: number[]): number {
  const n = new Map<number, number>();
  for (const x of l) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

function pruefeTempo(tempo: string, partien: GameEntry[], jetzt: number): Aussage[] {
  const out: Aussage[] = [];
  const dazu = (x: Omit<Aussage, 'tempo' | 'gut'>) => out.push({ ...x, tempo, gut: (Math.sign(x.diff) * HOCH_GUT[x.kennzahl] || 0) as Aussage['gut'] });

  // ------------------------------------------------------------ Stand
  const stand = (kennzahl: Kennzahl, a: Wert[], b: Wert[] | null, zeigen: { a: number; b: number }, x: Partial<Aussage> = {}) => {
    if (a.length < MIN_GRUPPE || (b && b.length < MIN_GRUPPE)) return;
    const v = vergleich(a, b, TAG);
    if (v) dazu({ id: ['s', tempo, kennzahl, x.farbe, x.name].filter(Boolean).join('|'), art: 'stand', kennzahl, ...zeigen, nA: a.length, nB: b?.length ?? 0, ...v, ...x });
  };
  const ueber = (l: GameEntry[]) => werte(l, ueberErwartung);
  const m = (l: Wert[]) => (l.length ? mittel(l) : 0);

  const uhr = werte(partien, uhrVorsprung);
  const basis = haeufigste(partien.flatMap((g) => bedenkzeit(g)?.basis ?? []));
  stand('uhr', uhr, null, { a: m(uhr), b: 0 }, { basis });

  const mitEnde = partien.filter((g) => g.aufZeit !== undefined && g.uhr?.length);
  const zeit = werte(mitEnde, (g) => (!g.aufZeit ? 0 : ownResult(g) === 'N' ? -100 : 100));
  const anteil = (r: 'S' | 'N') => (100 * mitEnde.filter((g) => g.aufZeit && ownResult(g) === r).length) / Math.max(1, mitEnde.length);
  stand('aufZeit', zeit, null, { a: anteil('N'), b: anteil('S') });

  const [weiss, schwarz] = (['white', 'black'] as const).map((f) => partien.filter((g) => g.farbe === f));
  const [uw, us] = [ueber(weiss), ueber(schwarz)];
  // eine Prüfung für beide Farben: genannt wird die schwächere
  if (uw.length && us.length) {
    const schwach: Color = m(uw) < m(us) ? 'white' : 'black';
    const [a, b] = schwach === 'white' ? [uw, us] : [us, uw];
    stand('farbe', a, b, { a: m(a), b: m(b) }, { farbe: schwach });
  }
  for (const gr of LC.eroeffnungenZuordnen(partien, MIN_EROEFFNUNG).values()) {
    if (gr.name === LC.EROEFFNUNG_UNBEKANNT || gr.games.length < MIN_EROEFFNUNG) continue;
    const drin = new Set(gr.games);
    const a = ueber(gr.games);
    const b = ueber(partien.filter((g) => g.farbe === gr.farbe && !drin.has(g)));
    stand('eroeffnung', a, b, { a: m(a), b: m(b) }, { farbe: gr.farbe, name: gr.name });
  }
  const rep = partien.filter(mitRep);
  {
    const a = ueber(rep.filter((g) => g.check!.status === 'abweichung'));
    const b = ueber(rep.filter((g) => g.check!.status !== 'abweichung'));
    stand('abweichenPunkte', a, b, { a: m(a), b: m(b) });
  }
  // Fehler: Wer Partien zum Analysieren aussucht, nimmt oft Niederlagen. Deshalb zählt nicht der Abstand zum Gegner selbst,
  // sondern ob er in einer Phase anders ist als in den übrigen Phasen derselben Partien.
  const bewertet = partien.filter(ganz).map((g) => ({ t: g.zeit_ms, q: quoten(g) }));
  for (const ph of ['eroeffnung', 'mittelspiel', 'endspiel'] as const) {
    const l = bewertet.flatMap(({ t, q }) => {
      const andere = (['eroeffnung', 'mittelspiel', 'endspiel'] as const).filter((x) => x !== ph && q[x]).map((x) => q[x]!.ich - q[x]!.er);
      return q[ph] && andere.length ? [{ t, v: q[ph].ich - q[ph].er - andere.reduce((x, y) => x + y, 0) / andere.length, ich: q[ph].ich, er: q[ph].er }] : [];
    });
    if (l.length < MIN_GRUPPE) continue;
    stand('phase', l, null, { a: m(l.map((x) => ({ v: x.ich, t: 0 }))), b: m(l.map((x) => ({ v: x.er, t: 0 }))) }, { name: ph });
  }

  // ------------------------------------------------------------ Veränderung
  const trend = (kennzahl: Kennzahl, l: Wert[], x: Partial<Aussage> = {}) => {
    l.sort((a, b) => a.t - b.t);
    const ab = schnitt(l, jetzt);
    if (ab === null) return;
    const v = veraenderung(l, ab);
    if (!v) return;
    const { alt, neu, diff, p } = v;
    dazu({ id: ['t', tempo, kennzahl, x.name].filter(Boolean).join('|'), art: 'trend', kennzahl, a: mittel(neu), b: mittel(alt), nA: neu.length, nB: alt.length, seit: l[ab].t, verlauf: verlaufVon(alt, neu), diff, p, ...x });
  };
  // Ratings verschiedener Plattformen und Konten lassen sich nicht mischen
  const konten = new Map<string, GameEntry[]>();
  for (const g of partien) if (g.rated !== false) konten.set(LC.kontoVon(g), [...(konten.get(LC.kontoVon(g)) ?? []), g]);
  for (const [k, l] of konten) trend('leistung', werte(l, leistung), { name: k });
  trend('uhr', uhr, { basis });
  // alles so herum, dass mehr besser ist: Dann steigt die Kurve, wenn es besser wird
  trend('aufZeit', zeit);
  trend('treue', werte(rep, (g) => (g.check!.status === 'abweichung' ? 0 : 100)));
  trend('nachEroeffnung', werte(partien, (g) => {
    const cp = cpNach(g, 2 * LC.BEWERTUNG_NACH_ZUG);
    return cp === null ? null : LC.gewinnchance(g.farbe === 'white' ? cp : -cp) - 50;
  }));
  return out;
}

/** Alle Prüfungen über alle Tempi; Veränderungen und Stand sind zwei Listen, jede für sich abgesichert */
export function kernpunkte(partien: GameEntry[]): Ergebnis {
  // „zuletzt“ zählt ab der neuesten Partie, nicht ab heute: So gilt es auch bei gewähltem Zeitraum und nach einer Pause
  const jetzt = partien.reduce((a, g) => Math.max(a, g.zeit_ms), 0);
  const je = new Map<string, GameEntry[]>();
  for (const g of partien) {
    if (!g.zeit_ms || !ownResult(g)) continue;
    const k = LC.tempoVon(g);
    je.set(k, [...(je.get(k) ?? []), g]);
  }
  const geprueft = [...je].flatMap(([tempo, l]) => pruefeTempo(tempo, l, jetzt));
  const aussagen: Aussage[] = [];
  for (const art of ['trend', 'stand'] as const) {
    const l = geprueft.filter((x) => x.art === art);
    const sicher = new Set(holm(l));
    for (const x of bh(l, QUOTE[art])) {
      if (Math.abs(x.diff) < MINDEST[x.kennzahl]) continue;
      x.sicher = sicher.has(x);
      aussagen.push(x);
    }
  }
  return { aussagen, geprueft, partien: Object.fromEntries([...je].map(([k, l]) => [k, l.length])) };
}
