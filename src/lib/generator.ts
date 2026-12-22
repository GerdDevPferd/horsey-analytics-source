// Repertoire-Generator (Leon 19.12., Punkt 4): baut aus der Lichess-Datenbank (und auf Wunsch Stockfish) ein
// Repertoire bis zu einer Tiefe. Eigene Züge werden nicht gierig Zug für Zug gewählt: Jeder Kandidat bekommt
// einen Wert aus eigenen Merkmalen PLUS dem erwarteten Wert der besten Fortsetzung nach den häufigsten
// Gegenantworten (Vorausschau, Rückwärtsbewertung). So kann ein Zug gewinnen, der erst später Vorteile bringt.
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import type { ExplorerResult } from './explorer.svelte';

export type Farbe = 'white' | 'black';

export interface Gewichte {
  /** Ausbeute in der Datenbank */
  ausbeute: number;
  /** Stockfish-Bewertung */
  stockfish: number;
  /** wie oft der Zug gespielt wird (bewährt) */
  praxis: number;
  /** selten gespielt, aber gut (Überraschung) */
  selten: number;
  /** Gegner hat danach wenige sinnvolle Antworten (wenig Theorie) */
  wenigTheorie: number;
  /** wie stark der gewünschte Stil (Einst.stilZiel) zählt */
  stil: number;
  /** führt in eine Stellung, die schon im Repertoire/Baum steht */
  transposition: number;
}

export interface Einst {
  farbe: Farbe;
  /** Startzüge in SAN (z. B. „e4“ oder „d4 Nf6 c4“) */
  start: string;
  /** Leon 22.12.: Tiefe in der Partie – bis zu diesem eigenen Zug, die eigenen Startzüge zählen mit */
  tiefe: number;
  /** Leon 21.12.: Abdeckung in % bis zur Tiefe – so viel der Partien (nach Lichess-Häufigkeit) bleibt bis zum letzten
   *  eigenen Zug im Repertoire. Ersetzt „Gegnerzüge ab %“ und „höchstens Antworten“ (bleiben nur für alte Einstellungen). */
  abdeckung: number;
  minAnteil?: number;
  maxAntworten?: number;
  /** 'wahrscheinlich' (Standard, Leon 22.12.) = alle Linien, die mindestens 1-mal in einsVon Partien vorkommen;
   *  'abdeckung' = Abdeckung % bis zur Tiefe; 'anzahl' = genau so viele eigene Stellungen, die häufigsten zuerst */
  modus: 'wahrscheinlich' | 'abdeckung' | 'anzahl';
  /** modus 'wahrscheinlich': keine Stellungen, die seltener als 1 von einsVon Partien sind */
  einsVon: number;
  /** Untergrenze (Leon 22.12.): Gewinnchance nach dem eigenen Zug laut Stockfish in %, 0 = aus */
  minGewinn: number;
  /** genaue Zahl eigener Stellungen (modus 'anzahl') */
  anzahl: number;
  /** Abdeckung: auch tiefer gehen, solange eine Linie nicht seltener ist als die seltenste, die das Ziel braucht */
  tiefer: boolean;
  /** woher die Wahrscheinlichkeit der Gegnerzüge kommt: Lichess-Datenbank oder Maia (Stärke maiaElo) */
  gegner: 'db' | 'maia';
  maiaElo: number;
  /** Kandidaten je eigener Stellung */
  kandidaten: number;
  /** 1 = nur eigene Merkmale, 2–3 = mit Vorausschau */
  vorausschau: number;
  /** alt (Leon 21.12. entfernt): Ausbeute wird jetzt bei wenigen Partien zur Ausbeute der Stellung hin gezogen */
  minPartien?: number;
  /** ms Stockfish je Kandidat (0 = aus) */
  sfMs: number;
  /** höchstens so viele eigene Stellungen (Zeit und Lichess-Anfragen begrenzen) */
  maxStellungen: number;
  /** gewünschter Stellungstyp (Leon 20.12.: offen, halboffen, geschlossen); '' = egal */
  stilZiel: StilZiel;
  gewichte: Gewichte;
  /** Fassung der Einstellungen: 2 = Tiefe zählt ab dem 1. Zug der Partie */
  v?: number;
}

export type StilZiel = '' | 'offen' | 'halboffen' | 'geschlossen';

export const VORGABEN: Record<string, Partial<Gewichte>> = {
  solide: { ausbeute: 1, stockfish: 2, praxis: 1.5, selten: 0, wenigTheorie: 0.5, transposition: 0.5 },
  praktisch: { ausbeute: 2.5, stockfish: 1, praxis: 0.5, selten: 0, wenigTheorie: 0.5, transposition: 0.5 },
  ueberraschung: { ausbeute: 1.5, stockfish: 1, praxis: 0, selten: 2, wenigTheorie: 0, transposition: 0 },
  wenigTheorie: { ausbeute: 1, stockfish: 1, praxis: 0.5, selten: 0, wenigTheorie: 2.5, transposition: 1.5 },
};

export const STD: Einst = {
  farbe: 'white',
  start: '',
  tiefe: 5,
  abdeckung: 50,
  modus: 'wahrscheinlich',
  einsVon: 1000,
  minGewinn: 45,
  anzahl: 60,
  tiefer: false,
  gegner: 'db',
  maiaElo: 1600,
  kandidaten: 3,
  vorausschau: 2,
  sfMs: 300,
  maxStellungen: 1000,
  stilZiel: '',
  gewichte: { ausbeute: 1, stockfish: 2, praxis: 1.5, selten: 0, wenigTheorie: 0.5, stil: 0, transposition: 0.5 },
  v: 2,
};

export interface GKnoten {
  san: string;
  uci: string;
  eigen: boolean;
  kinder: GKnoten[];
  /** eigener Zug: Begründung; Gegnerzug: Anteil in % */
  info?: { ausbeute?: number; sf?: number; anteil?: number; n?: number; wert?: number; trans?: boolean; maia?: boolean };
}

export interface Abhaengig {
  explore: (fen: string) => Promise<ExplorerResult | null>;
  /** Gewinnchance (0..1) aus Sicht von Weiß für die Stellung nach dem Zug, oder null */
  sf?: (fen: string) => Promise<number | null>;
  fortschritt?: (text: string) => void;
  abbruch?: () => boolean;
  /** Maia: Wahrscheinlichkeit jedes Zugs (UCI) für die Seite am Zug, absteigend, und [Verlust, Remis, Gewinn] für sie –
   *  Spielstärke wie im Filter (oder Maia-Stärke) */
  maia?: (fen: string) => Promise<{ zuege: { uci: string; p: number }[]; wdl: [number, number, number] }>;
  /** Stockfish: die n besten Züge (UCI) für die Seite am Zug */
  sfBeste?: (fen: string, n: number) => Promise<string[]>;
  /** Stellungen (EPD), die schon im Repertoire dieser Farbe stehen */
  bekannt?: Set<string>;
}

export class Abgebrochen extends Error {}

const epd = (p: Position) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');
const fenVon = (p: Position) => makeFen(p.toSetup());
const summe = (r: { white: number; draws: number; black: number }) => r.white + r.draws + r.black;
const punkte = (r: { white: number; draws: number; black: number }, f: Farbe) => {
  const n = summe(r);
  return n ? ((f === 'white' ? r.white : r.black) + r.draws / 2) / n : 0.5;
};

/** grob: wie offen ist die Stellung (0..1) – fehlende Bauern und Linien ohne Bauern */
export function offenheit(p: Position): number {
  const bauern = p.board.pawn.size();
  let freieLinien = 0;
  for (let f = 0; f < 8; f++) {
    let leer = true;
    for (let r = 0; r < 8; r++) if (p.board.pawn.has(r * 8 + f)) leer = false;
    if (leer) freieLinien++;
  }
  return Math.min(1, ((16 - bauern) / 16) * 0.5 + (freieLinien / 8) * 0.8);
}

/** halboffen (0..1): Linien mit Bauern nur einer Farbe (Sizilianisch, Französisch nach Tausch …), aber nicht ganz offen */
export function halboffenheit(p: Position): number {
  let halb = 0;
  for (let f = 0; f < 8; f++) {
    let w = false;
    let b = false;
    for (let r = 0; r < 8; r++) {
      const sq = r * 8 + f;
      if (!p.board.pawn.has(sq)) continue;
      if (p.board.white.has(sq)) w = true;
      else b = true;
    }
    if (w !== b) halb++;
  }
  return Math.min(1, halb / 2) * (1 - 0.6 * offenheit(p));
}

/** wie gut passt die Stellung zum gewünschten Stil (0..1) */
export function stilWert(p: Position, ziel: StilZiel): number {
  if (ziel === 'offen') return offenheit(p);
  if (ziel === 'geschlossen') return 1 - offenheit(p);
  if (ziel === 'halboffen') return halboffenheit(p);
  return 0;
}

/** alte Einstellung (stil −1/0/+1 als Richtung) auf stilZiel + Gewicht umstellen */
export function einstMigrieren(x: Partial<Einst>): Einst {
  const e: Einst = { ...STD, ...x, gewichte: { ...STD.gewichte, ...x.gewichte } };
  if (x.stilZiel === undefined) {
    const alt = x.gewichte?.stil ?? 0;
    e.stilZiel = alt > 0 ? 'offen' : alt < 0 ? 'geschlossen' : '';
    e.gewichte.stil = Math.abs(alt);
  }
  if ((x.v ?? 1) < 2) {
    // Leon 22.12.: neuer Standard für den Umfang; Gewichte, Filter und Startzüge bleiben
    e.modus = STD.modus;
    e.tiefe = STD.tiefe;
    e.abdeckung = STD.abdeckung;
    e.tiefer = STD.tiefer;
    e.maxStellungen = Math.max(e.maxStellungen, STD.maxStellungen);
    e.v = 2;
  }
  return e;
}

export interface Ergebnis {
  wurzel: GKnoten;
  startPos: Position;
  anfragen: number;
  /** verschiedene eigene Stellungen (Zugumstellungen einmal) */
  stellungen: number;
  /** Anteil der Partien, in denen die vorgegebenen Gegnerzüge kommen (0..1) */
  startAnteil: number;
  /** Obergrenze maxStellungen erreicht: seltenere Linien fehlen */
  gekappt: boolean;
}

/** Startzüge („1. e4 c5“) in SAN-Teile zerlegen */
export const startZuege = (s: string) => s.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean);

export async function erzeugen(e: Einst, d: Abhaengig): Promise<Ergebnis> {
  const w = { ...STD.gewichte, ...e.gewichte };
  let anfragen = 0;
  const exCache = new Map<string, ExplorerResult | null>();
  const ex = async (p: Position) => {
    if (d.abbruch?.()) throw new Abgebrochen();
    const k = epd(p);
    if (!exCache.has(k)) {
      exCache.set(k, await d.explore(fenVon(p)));
      anfragen++;
    }
    return exCache.get(k)!;
  };
  const sfCache = new Map<string, number | null>();
  const sf = async (p: Position) => {
    if (!d.sf || !e.sfMs || (!w.stockfish && !e.minGewinn)) return null;
    const k = epd(p);
    if (!sfCache.has(k)) sfCache.set(k, await d.sf(fenVon(p)));
    const v = sfCache.get(k)!;
    return v === null ? null : e.farbe === 'white' ? v : 1 - v;
  };
  const imBaum = new Set<string>(d.bekannt ?? []);
  // Gegnerzüge mit Wahrscheinlichkeit: aus der Datenbank (Anteil der Partien) oder von Maia (Leon 21.12.)
  type MaiaE = { zuege: { uci: string; p: number }[]; wdl: [number, number, number] };
  const maiaCache = new Map<string, MaiaE>();
  const maia = async (p: Position): Promise<MaiaE> => {
    if (d.abbruch?.()) throw new Abgebrochen();
    const k = epd(p);
    if (!maiaCache.has(k)) maiaCache.set(k, await d.maia!(fenVon(p)));
    return maiaCache.get(k)!;
  };
  // Leon 21.12.: hat die Stellung selbst kaum Partien, rechnet Maia (Gegner) gegen Stockfish (eigene Züge)
  const duenn = (r: ExplorerResult | null) => !!d.maia && (!r || summe(r) < DUENN_PARTIEN);
  async function gegnerVerteilung(p: Position): Promise<{ uci: string; anteil: number }[]> {
    if (d.maia && (e.gegner === 'maia' || duenn(await ex(p)))) return (await maia(p)).zuege.map((m) => ({ uci: m.uci, anteil: m.p }));
    const r = await ex(p);
    if (!r) return [];
    const n = summe(r);
    return r.moves.map((m) => ({ uci: m.uci, anteil: n ? summe(m) / n : 0 }));
  }
  /** erwartete Punkte für dich nach deinem Zug (Gegner am Zug) laut Maia: Gewinnchance passend zur Spielstärke */
  const maiaPunkte = async (nach: Position) => {
    const [v, r] = (await maia(nach)).wdl;
    return v + r / 2;
  };

  // Startstellung
  const startPos = Chess.default();
  const wurzel: GKnoten = { san: '', uci: '', eigen: false, kinder: [] };
  let an = wurzel;
  // Leon 22.12.: Tiefe und Wahrscheinlichkeit zählen ab dem 1. Zug der Partie, also mit den vorgegebenen Zügen
  let startAnteil = 1;
  let eigeneVorab = 0;
  for (const s of startZuege(e.start)) {
    const m = parseSan(startPos, s);
    if (!m) throw new Error(`Startzug „${s}“ passt nicht`);
    const k: GKnoten = { san: makeSan(startPos, m), uci: makeUci(normalizeMove(startPos, m)), eigen: startPos.turn === e.farbe, kinder: [] };
    if (k.eigen) eigeneVorab++;
    else startAnteil *= Math.max(MIN_ANTEIL, (await gegnerVerteilung(startPos)).find((g) => normUci(startPos, g.uci) === k.uci)?.anteil ?? 0);
    an.kinder.push(k);
    an = k;
    startPos.play(m);
  }

  interface Kandidat {
    uci: string;
    san: string;
    nach: Position;
    lokal: number;
    info: NonNullable<GKnoten['info']>;
  }

  /** eigene Kandidaten an einer Stellung mit lokalem Wert (0..~1 je Gewicht, gewichtet gemittelt) */
  async function kandidaten(p: Position, mitSf: boolean): Promise<Kandidat[]> {
    const r = await ex(p);
    if (duenn(r)) return kandidatenDuenn(p, mitSf);
    if (!r) return [];
    const n = summe(r);
    // Leon 21.12.: statt „Kandidat ab Partien“ zählt die Ausbeute erst mit genug Partien voll: bei wenigen Partien
    // wird sie zur Ausbeute der ganzen Stellung hin gezogen (wie VORAB_PARTIEN zusätzliche Partien mit deren Ausbeute)
    const basis = punkte(r, e.farbe);
    const out: Kandidat[] = [];
    for (const m of r.moves) {
      const mv = parseUci(m.uci);
      if (!mv) continue;
      const nm = normalizeMove(p, mv);
      if (!p.isLegal(nm)) continue;
      const nach = p.clone();
      nach.play(nm);
      const nm2 = summe(m);
      const ausbeute = (punkte(m, e.farbe) * nm2 + basis * VORAB_PARTIEN) / (nm2 + VORAB_PARTIEN);
      out.push({ uci: makeUci(nm), san: makeSan(p, nm), nach, lokal: 0, info: { ausbeute, anteil: n ? nm2 / n : 0, n: nm2 } });
    }
    // vorsortieren nach Ausbeute + Anteil, damit Stockfish nur die besten rechnet
    out.sort((a, b) => b.info.ausbeute! + b.info.anteil! - (a.info.ausbeute! + a.info.anteil!));
    // in der Vorausschau nur die vorsortierten Kandidaten, ohne Zusatzanfragen (spart Lichess-Anfragen)
    const engere = out.slice(0, mitSf ? Math.max(e.kandidaten * 2, 4) : e.kandidaten);
    // Leon 22.12.: Stockfishs bester Zug ist immer Kandidat, auch wenn er in der Datenbank selten ist
    if (mitSf && d.sfBeste && e.sfMs && (w.stockfish || e.minGewinn)) {
      const u = (await d.sfBeste(fenVon(p), 1))[0];
      const uci = u && normUci(p, u);
      if (uci && !engere.some((k) => k.uci === uci)) {
        const da = out.find((k) => k.uci === uci);
        const mv = parseUci(uci)!;
        if (da) engere.push(da);
        else if (p.isLegal(mv)) {
          const nach = p.clone();
          nach.play(mv);
          engere.push({ uci, san: makeSan(p, mv), nach, lokal: 0, info: { ausbeute: basis, anteil: 0, n: 0 } });
        }
      }
    }
    return bewerten(engere, mitSf);
  }

  /** Stellung mit kaum Partien: Kandidaten von Stockfish (sonst Maia für deine Seite), Häufigkeit von Maia,
   *  Ausbeute = Maias Gewinnchance nach dem Zug (passend zur Spielstärke) */
  async function kandidatenDuenn(p: Position, mitSf: boolean): Promise<Kandidat[]> {
    if (!d.maia) return [];
    const eigen = await maia(p);
    const zahl = mitSf ? Math.max(e.kandidaten * 2, 4) : e.kandidaten;
    let ucis: string[] = [];
    if (mitSf && d.sfBeste && e.sfMs && (w.stockfish || e.minGewinn)) ucis = await d.sfBeste(fenVon(p), zahl);
    if (!ucis.length) ucis = eigen.zuege.slice(0, zahl).map((z) => z.uci);
    const out: Kandidat[] = [];
    for (const u of ucis) {
      const mv = parseUci(u);
      if (!mv) continue;
      const nm = normalizeMove(p, mv);
      if (!p.isLegal(nm)) continue;
      const uci = makeUci(nm);
      const nach = p.clone();
      nach.play(nm);
      const anteil = eigen.zuege.find((z) => z.uci === uci || z.uci === u)?.p ?? 0;
      out.push({ uci, san: makeSan(p, nm), nach, lokal: 0, info: { ausbeute: await maiaPunkte(nach), anteil, n: 0, maia: true } });
    }
    return bewerten(out, mitSf);
  }

  /** Untergrenze: nur Züge, nach denen Stockfish dir mindestens minGewinn % gibt. Erreicht das keiner (schlechte
   *  Stellung), bleiben die, die höchstens GRENZE_SPIEL schlechter sind als der beste. */
  function ueberUntergrenze(ks: Kandidat[]): Kandidat[] {
    const mit = ks.filter((k) => k.info.sf !== undefined);
    if (!e.minGewinn || !mit.length) return ks;
    const grenze = Math.min(e.minGewinn / 100, Math.max(...mit.map((k) => k.info.sf!)) - GRENZE_SPIEL);
    const gut = mit.filter((k) => k.info.sf! >= e.minGewinn / 100);
    return gut.length ? gut : mit.filter((k) => k.info.sf! >= grenze);
  }

  async function bewerten(engere: Kandidat[], mitSf: boolean): Promise<Kandidat[]> {
    const stilW = e.stilZiel ? w.stil : 0;
    const sumW = w.ausbeute + w.stockfish + w.praxis + w.selten + w.wenigTheorie + stilW + w.transposition || 1;
    for (const k of engere) {
      const s = mitSf ? await sf(k.nach) : null;
      if (s !== null) k.info.sf = s;
      let wert = w.ausbeute * norm(k.info.ausbeute!, 0.35, 0.65);
      wert += w.stockfish * (s === null ? norm(k.info.ausbeute!, 0.35, 0.65) : norm(s, 0.3, 0.7));
      wert += w.praxis * Math.min(1, Math.sqrt(k.info.anteil!));
      wert += w.selten * (1 - Math.min(1, Math.sqrt(k.info.anteil!) * 1.5));
      if (stilW) wert += stilW * stilWert(k.nach, e.stilZiel);
      if (w.transposition && imBaum.has(epd(k.nach))) {
        wert += w.transposition;
        k.info.trans = true;
      }
      if (w.wenigTheorie && !mitSf) wert += w.wenigTheorie * 0.5;
      else if (w.wenigTheorie) {
        const g = await gegnerVerteilung(k.nach);
        const top = g.length ? g[0].anteil : 0.5;
        wert += w.wenigTheorie * top;
      }
      k.lokal = wert / sumW;
    }
    return ueberUntergrenze(engere).sort((a, b) => b.lokal - a.lokal).slice(0, e.kandidaten);
  }

  // Abdeckung: an jeder Gegner-Stellung so viele Antworten (häufigste zuerst), bis ihr Anteil zusammen c erreicht.
  // c = Ziel^(1/m) mit m = Zahl der Gegner-Entscheidungen bis zur Tiefe – dann deckt der Baum insgesamt mindestens
  // das Ziel ab (z. B. 50 % über 3 Gegnerzüge: je Stellung 79 %).
  // Leon 22.12.: m zählt ab dem 1. Zug der Partie, vorgegebene Gegnerzüge also mit – so ist ein Teilrepertoire genauso
  // dicht wie derselbe Teil eines ganzen Repertoires.
  const gegnerSchichten = Math.max(1, e.farbe === 'white' ? e.tiefe - 1 : e.tiefe);
  const jeStellung = Math.pow(Math.min(99.5, Math.max(1, e.abdeckung)) / 100, 1 / gegnerSchichten);

  /** Gegnerzüge an einer Stellung: häufigste zuerst, bis zusammen der Anteil jeStellung erreicht ist (Vorausschau: höchstens max) */
  async function antworten(p: Position, max = Infinity, bis = jeStellung, abAnteil = 0): Promise<{ uci: string; san: string; nach: Position; anteil: number }[]> {
    const out = [];
    let zusammen = 0;
    for (const { uci, anteil } of await gegnerVerteilung(p)) {
      if (zusammen >= bis - 1e-9 || out.length >= max) break;
      if (anteil <= 0 || anteil < abAnteil) break;
      const m = { uci };
      const mv = parseUci(m.uci);
      if (!mv) continue;
      const nm = normalizeMove(p, mv);
      if (!p.isLegal(nm)) continue;
      const nach = p.clone();
      nach.play(nm);
      out.push({ uci: makeUci(nm), san: makeSan(p, nm), nach, anteil });
      zusammen += anteil;
    }
    return out;
  }

  /** Wert einer eigenen Stellung mit Vorausschau v (Rückwärtsbewertung) */
  async function wertEigen(p: Position, v: number, oben = true): Promise<{ wert: number; beste: Kandidat | null; alle: Kandidat[] }> {
    // Stockfish nur für die Entscheidung selbst, in der Vorausschau zählt die Datenbank
    const ks = await kandidaten(p, oben);
    if (!ks.length) return { wert: 0, beste: null, alle: [] };
    let beste: Kandidat | null = null;
    let bw = -Infinity;
    for (const k of ks) {
      let wert = k.lokal;
      if (v > 1) {
        // erwarteter Wert nach den zwei häufigsten Gegenantworten
        const as = await antworten(k.nach, 2);
        let s = 0;
        let sw = 0;
        for (const a of as) {
          const unten = await wertEigen(a.nach, v - 1, false);
          if (!unten.beste) continue;
          s += a.anteil * unten.wert;
          sw += a.anteil;
        }
        if (sw > 0) wert = 0.5 * k.lokal + 0.5 * (s / sw);
      }
      k.info.wert = wert;
      if (wert > bw) {
        bw = wert;
        beste = k;
      }
    }
    return { wert: bw, beste, alle: ks };
  }

  let eigeneKnoten = 0;
  let gekappt = false;
  // schon gewählte eigene Züge je Stellung: nach einer Zugumstellung derselbe Zug, dahinter nicht noch einmal rechnen
  const gewaehlt = new Map<string, Kandidat>();
  // haengtAn: Gegnerzug, der erst in den Baum kommt, wenn auch die eigene Antwort darauf steht (sonst endeten Linien
  // auf einem Gegnerzug ohne Antwort)
  type Eintrag = { knoten: GKnoten; p: Position; rest: number; prob: number; ply: number; haengtAn?: GKnoten };
  /** eigenen Zug an einer Stellung wählen und anhängen; gibt die Stellung danach zurück */
  async function eigenerZug(x: Eintrag, v: number): Promise<Eintrag | null> {
    d.fortschritt?.(`${eigeneKnoten} / ${anfragen}`);
    const bekannt = gewaehlt.get(epd(x.p));
    const beste = bekannt ?? (await wertEigen(x.p, v)).beste;
    if (!beste) return null;
    if (!bekannt) {
      eigeneKnoten++;
      gewaehlt.set(epd(x.p), beste);
    }
    if (x.haengtAn) {
      x.haengtAn.kinder.push(x.knoten);
      x.haengtAn = undefined;
    }
    imBaum.add(epd(beste.nach));
    const k: GKnoten = { san: beste.san, uci: beste.uci, eigen: true, kinder: [], info: beste.info };
    x.knoten.kinder.push(k);
    if (bekannt) return null;
    return { knoten: k, p: beste.nach, rest: x.rest - 1, prob: x.prob, ply: x.ply + 1 };
  }
  const gegnerKnoten = (x: Eintrag, a: { san: string; uci: string; nach: Position; anteil: number }, spaeter = false): Eintrag => {
    const k: GKnoten = { san: a.san, uci: a.uci, eigen: false, kinder: [], info: { anteil: a.anteil } };
    if (!spaeter) x.knoten.kinder.push(k);
    return { knoten: k, p: a.nach, rest: x.rest, prob: x.prob * a.anteil, ply: x.ply + 1, haengtAn: spaeter ? x.knoten : undefined };
  };

  /** Bester zuerst nach Wahrscheinlichkeit der Linie: wächst, bis grenze (seltenste Linie) oder limit eigene Stellungen */
  async function wachsen(start: Eintrag[], grenze: number, limit: number) {
    const offen = [...start].sort((a, b) => b.prob - a.prob);
    const rein = (x: Eintrag) => {
      let i = offen.findIndex((y) => y.prob < x.prob);
      if (i < 0) i = offen.length;
      offen.splice(i, 0, x);
    };
    while (offen.length) {
      if (d.abbruch?.()) throw new Abgebrochen();
      const x = offen.shift()!;
      if (x.prob < grenze * (1 - 1e-9) || x.ply >= MAX_PLY) continue;
      if (eigeneKnoten >= limit) {
        gekappt = true;
        break;
      }
      if (x.p.turn === e.farbe) {
        const n = await eigenerZug(x, e.vorausschau);
        if (n) rein(n);
      } else {
        // nur Antworten, deren Linie nicht seltener als die Grenze ist (Anzahl-Modus: ab 0,5 %, Rest kommt nie dran)
        for (const a of await antworten(x.p, Infinity, 1, grenze > 0 ? grenze / x.prob : 0.005)) rein(gegnerKnoten(x, a, true));
      }
    }
  }

  const ende = (): Ergebnis => ({ wurzel, startPos, anfragen, stellungen: eigeneKnoten, startAnteil, gekappt });
  const start: Eintrag = { knoten: an, p: startPos, rest: e.tiefe - eigeneVorab, prob: startAnteil, ply: 0 };
  if (e.modus === 'anzahl') {
    await wachsen([start], 0, Math.max(1, e.anzahl));
    gekappt = false; // die Zahl ist hier das Ziel
    return ende();
  }
  if (e.modus === 'wahrscheinlich') {
    await wachsen([start], 1 / Math.max(1, e.einsVon), e.maxStellungen);
    return ende();
  }

  // Abdeckung: Breite zuerst bis zur Tiefe – bei der Obergrenze an Stellungen ist der Baum überall gleich tief
  const schlange: Eintrag[] = [start];
  const blaetter: Eintrag[] = [];
  while (schlange.length) {
    const x = schlange.shift()!;
    if (x.rest <= 0) {
      blaetter.push(x);
      continue;
    }
    if (d.abbruch?.()) throw new Abgebrochen();
    if (x.p.turn === e.farbe) {
      if (eigeneKnoten >= e.maxStellungen) {
        gekappt = true;
        continue;
      }
      const n = await eigenerZug(x, Math.min(e.vorausschau, x.rest));
      if (n) schlange.push(n);
    } else {
      for (const a of await antworten(x.p)) schlange.push(gegnerKnoten(x, a));
    }
  }
  // Leon 21.12.: danach tiefer, solange eine Linie nicht seltener ist als die seltenste, die das Abdeckungsziel braucht
  if (e.tiefer && blaetter.length && eigeneKnoten < e.maxStellungen) {
    const grenze = Math.min(...blaetter.map((x) => x.prob));
    await wachsen(blaetter, grenze, e.maxStellungen);
  }
  return ende();
}

/** Anteil für einen vorgegebenen Gegnerzug, den die Datenbank nicht kennt */
const MIN_ANTEIL = 0.0001;
/** so viel schlechter als der beste darf ein Zug sein, wenn keiner die Untergrenze erreicht */
const GRENZE_SPIEL = 0.02;
const normUci = (p: Position, u: string) => {
  const m = parseUci(u);
  return m ? makeUci(normalizeMove(p, m)) : u;
};

/** so viele „gedachte“ Partien mit der Ausbeute der Stellung kommen zu jedem Kandidaten dazu */
export const VORAB_PARTIEN = 30;
/** unter so vielen Partien in der Stellung rechnet Maia gegen Stockfish statt der Datenbank */
export const DUENN_PARTIEN = 30;
/** Sicherheitsgrenze in Halbzügen ab der Startstellung */
const MAX_PLY = 60;

function norm(x: number, lo: number, hi: number) {
  return Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
}

/** Baum als PGN-Zugtext mit Varianten und kurzen Kommentaren */
export function alsPgn(wurzel: GKnoten, en = false, mitKommentar = true): string {
  const out: string[] = [];
  const pos = Chess.default();
  const kommentar = (k: GKnoten) => {
    if (!mitKommentar || !k.info) return '';
    const i = k.info;
    const teile: string[] = [];
    if (k.eigen) {
      if (i.ausbeute !== undefined) teile.push(`${en ? 'score' : 'Ausbeute'} ${Math.round(i.ausbeute * 100)}%`);
      if (i.sf !== undefined) teile.push(`SF ${Math.round(i.sf * 100)}%`);
      if (i.anteil !== undefined) teile.push(`${en ? 'played' : 'gespielt'} ${Math.round(i.anteil * 100)}%`);
      if (i.trans) teile.push(en ? 'transposes' : 'Zugumstellung');
      if (i.maia) teile.push(en ? 'Maia estimate' : 'Maia-Schätzung');
    } else if (i.anteil !== undefined) teile.push(`${Math.round(i.anteil * 100)}%`);
    return teile.length ? ` { ${teile.join(', ')} }` : '';
  };
  const zugNr = (p: Position, erzwingen: boolean) => (p.turn === 'white' ? `${p.fullmoves}. ` : erzwingen ? `${p.fullmoves}... ` : '');
  function linie(k: GKnoten, p: Position, erzwingen: boolean) {
    // k: Knoten, dessen Kinder gespielt werden; erstes Kind = Hauptlinie, weitere als Varianten
    if (!k.kinder.length) return;
    const [haupt, ...neben] = k.kinder;
    const m = parseUci(haupt.uci)!;
    out.push(zugNr(p, erzwingen) + haupt.san + kommentar(haupt));
    for (const n of neben) {
      const np = p.clone();
      const nm = parseUci(n.uci)!;
      out.push('(' + zugNr(p, true) + n.san + kommentar(n));
      np.play(nm);
      linie(n, np, false);
      out.push(')');
    }
    const hp = p.clone();
    hp.play(m);
    linie(haupt, hp, neben.length > 0);
  }
  linie(wurzel, pos, false);
  return out.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')') + ' *';
}

export function zaehlen(k: GKnoten): { eigene: number; linien: number } {
  let eigene = k.eigen && k.info ? 1 : 0;
  let linien = k.kinder.length ? 0 : 1;
  for (const c of k.kinder) {
    const z = zaehlen(c);
    eigene += z.eigene;
    linien += z.linien;
  }
  return { eigene, linien };
}
