// Erstes Ergebnis nach dem Laden (Leon 24.12.): Mit eigenem Repertoire, wie oft und wo man zuerst abweicht.
// Ohne Repertoire die häufigsten Eröffnungen und der wiederholte Zug, der am meisten Gewinnchance kostet.
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import type { DGame } from './derive';
import type { Color, RepIndex } from './games';
import { epd } from './trainer';
import { wp } from './blunder';
import { STUFEN } from './fehlerKarte';

/** ein eigener Zug, der in derselben Stellung mehrfach vorkam */
export interface Stelle {
  farbe: Color;
  /** Züge bis zur Stellung (UCI, aus der neuesten Partie) */
  weg: string[];
  pos: Position;
  uci: string;
  san: string;
  /** so oft gespielt */
  n: number;
  /** so oft stand die Stellung mit dir am Zug auf dem Brett */
  gesamt: number;
  /** was besser wäre: Züge des Repertoires oder Stockfishs bester Zug */
  besser: { uci: string; san: string }[];
  /** Verlust an Gewinnchance in Prozentpunkten */
  verlust?: number;
}

/** dieselbe Stelle, derselbe Zug */
export const schluessel = (s: Stelle) => `${epd(s.pos)}|${s.uci}`;

const farbeVon = (g: DGame): Color => (g.w ? 'white' : 'black');
const zug = (pos: Position, uci: string) => ({ uci, san: makeSan(pos, parseUci(uci)!) });
/** spielt die Partie nach; f liefert false, wenn es nicht weitergehen soll */
function spielen(g: DGame, maxPly: number, f: (pos: Position, uci: string, ply: number) => boolean) {
  const pos = Chess.default();
  for (let ply = 0; ply < Math.min(g.z.length, maxPly); ply++) {
    if (!f(pos, g.z[ply], ply)) return;
    pos.play(parseUci(g.z[ply])!);
  }
}

export interface Abweichung {
  /** nur für diese Farbe gibt es ein Repertoire; null = für beide */
  farbe: Color | null;
  /** Partien, deren Farbe ein Repertoire hat */
  partien: number;
  /** davon: du hast das Repertoire zuerst verlassen */
  zuerst: number;
  haeufigste: Stelle | null;
}
/** Wie im Partien-Check: der Partie folgen, solange jeder Zug im Repertoire steht. */
export function abweichungen(spiele: DGame[], idx: RepIndex): Abweichung {
  const r: Abweichung = { farbe: !idx.black.size ? 'white' : !idx.white.size ? 'black' : null, partien: 0, zuerst: 0, haeufigste: null };
  const erreicht = new Map<string, number>();
  const m = new Map<string, Stelle & { epd: string }>();
  for (const g of spiele) {
    const farbe = farbeVon(g);
    const rep = idx[farbe];
    if (!rep.size) continue;
    r.partien++;
    spielen(g, Infinity, (pos, uci, ply) => {
      const e = epd(pos);
      const erlaubt = rep.get(e);
      if (!erlaubt?.size) return false;
      const eigen = pos.turn === farbe;
      const k = `${farbe}|${e}`;
      if (eigen) erreicht.set(k, (erreicht.get(k) ?? 0) + 1);
      if (erlaubt.has(uci)) return true;
      if (!eigen) return false;
      r.zuerst++;
      const s = m.get(`${k}|${uci}`);
      if (s) s.n++;
      else m.set(`${k}|${uci}`, { epd: k, farbe, weg: g.z.slice(0, ply), pos: pos.clone(), ...zug(pos, uci), n: 1, gesamt: 0, besser: [...erlaubt].map((u) => zug(pos, u)) });
      return false;
    });
  }
  for (const s of m.values()) if (!r.haeufigste || s.n > r.haeufigste.n) r.haeufigste = { ...s, gesamt: erreicht.get(s.epd)! };
  return r;
}

export interface Eroeffnung {
  name: string;
  n: number;
  /** Punkte in Prozent, null = kein Ergebnis bekannt */
  punkte: number | null;
}
/** Häufigste Eröffnungen einer Farbe, ohne Varianten („Sicilian Defense: Najdorf“ zählt bei „Sicilian Defense“) */
export function eroeffnungen(spiele: DGame[], farbe: Color, tab: Record<string, string>, max = 3): Eroeffnung[] {
  const m = new Map<string, { n: number; e: number[] }>();
  for (const g of spiele) {
    if (farbeVon(g) !== farbe) continue;
    let name = '';
    const merken = (pos: Position) => (name = tab[epd(pos)] ?? name);
    spielen(g, 16, (pos) => (merken(pos), true));
    if (!name) continue;
    const x = m.get((name = name.split(':')[0])) ?? { n: 0, e: [] };
    x.n++;
    if (g.e !== null) x.e.push(g.e);
    m.set(name, x);
  }
  return [...m]
    .map(([name, x]) => ({ name, n: x.n, punkte: x.e.length ? Math.round((100 * x.e.reduce((a, b) => a + b, 0)) / x.e.length) : null }))
    .sort((a, b) => b.n - a.n)
    .slice(0, max);
}

export interface Schwaechste extends Eroeffnung {
  farbe: Color;
  punkte: number;
  /** Punkte in Prozent über alle Partien */
  schnitt: number;
}
/**
 * Eröffnung mit der schlechtesten Ausbeute, wenn sie klar unter dem eigenen Schnitt liegt, sonst null.
 * Wenige Partien schwanken stark: mindestens minN, und der Abstand wird zum Schnitt hin gedämpft.
 */
export function schwaechsteEroeffnung(spiele: DGame[], tab: Record<string, string>, minN = 15, abstand = 7): Schwaechste | null {
  const e = spiele.flatMap((g) => (g.e === null ? [] : [g.e]));
  if (!e.length) return null;
  const schnitt = (100 * e.reduce((a, b) => a + b, 0)) / e.length;
  let beste: Schwaechste | null = null;
  let max = abstand;
  for (const farbe of ['white', 'black'] as const) {
    for (const o of eroeffnungen(spiele, farbe, tab, Infinity)) {
      if (o.n < minN || o.punkte === null) continue;
      const d = ((schnitt - o.punkte) * o.n) / (o.n + 10);
      if (d < max) continue;
      max = d;
      beste = { ...o, punkte: o.punkte, farbe, schnitt: Math.round(schnitt) };
    }
  }
  return beste;
}

/** Eigene Züge, die mindestens minN-mal in derselben Stellung kamen, häufigste zuerst (der erste Zug zählt nicht) */
export function wiederholteZuege(spiele: DGame[], minN = 3, maxPly = 24, max = 100): Stelle[] {
  const gesamt = new Map<string, number>();
  const m = new Map<string, Stelle & { epd: string }>();
  for (const g of spiele) {
    const farbe = farbeVon(g);
    spielen(g, maxPly, (pos, uci, ply) => {
      if (pos.turn !== farbe || ply === 0) return true;
      const k = `${farbe}|${epd(pos)}`;
      gesamt.set(k, (gesamt.get(k) ?? 0) + 1);
      const s = m.get(`${k}|${uci}`);
      if (s) s.n++;
      else m.set(`${k}|${uci}`, { epd: k, farbe, weg: g.z.slice(0, ply), pos: pos.clone(), ...zug(pos, uci), n: 1, gesamt: 0, besser: [] });
      return true;
    });
  }
  return [...m.values()]
    .filter((s) => s.n >= minN)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((s) => ({ ...s, gesamt: gesamt.get(s.epd)! }));
}

/** cp aus Sicht von Weiß, bester Zug in chessops-Schreibweise */
export type Bewerten = (fen: string, ms: number) => Promise<{ cp: number; best: string | null }>;
// Gemessen an 48 Lichess-Spielern (Juni 2015, je 194–300 Partien, 800–2170): So findet die Suche bei 46 einen Zug,
// mit nur 50 Zügen bei 43. Die häufigsten 50 sind bei stärkeren Spielern fast nur Buchzüge.
export const KURZ_MS = 60;
export const LANG_MS = 800;

async function messen(s: Stelle, bewerten: Bewerten, ms: number): Promise<Stelle> {
  const vor = await bewerten(makeFen(s.pos.toSetup()), ms);
  if (!vor.best || vor.best === s.uci) return { ...s, verlust: 0 };
  const danach = s.pos.clone();
  danach.play(parseUci(s.uci)!);
  if (danach.isEnd()) return { ...s, verlust: 0 };
  const nach = await bewerten(makeFen(danach.toSetup()), ms);
  const vz = s.farbe === 'white' ? 1 : -1;
  return { ...s, verlust: Math.max(0, wp(vz * vor.cp) - wp(vz * nach.cp)), besser: [zug(s.pos, vor.best)] };
}
const kosten = (s: Stelle) => s.n * s.verlust!;
export interface Suche {
  teuer: Stelle | null;
  /** gründlich nachgerechnet */
  bestaetigt: Stelle[];
  /** nach der kurzen Rechnung verdächtig, aber noch nicht nachgerechnet */
  verdacht: Stelle[];
}
/**
 * Der wiederholte Zug, der insgesamt am meisten kostet (Häufigkeit × Verlust); erst Fehler, sonst Ungenauigkeiten.
 * Kurz über alle rechnen, dann die Spitze gründlich nachrechnen, damit kein guter Zug als Fehler dasteht.
 */
export async function teureZuege(zuege: Stelle[], bewerten: Bewerten, fortschritt: (i: number, n: number) => void): Promise<Suche> {
  const gemessen: Stelle[] = [];
  for (const [i, s] of zuege.entries()) {
    fortschritt(i, zuege.length);
    gemessen.push(await messen(s, bewerten, KURZ_MS));
  }
  const auffaellig = gemessen.filter((x) => x.verlust! >= STUFEN.ungenau).sort((a, b) => kosten(b) - kosten(a));
  const spitze: Stelle[] = [];
  for (const s of auffaellig.slice(0, 5)) spitze.push(await messen(s, bewerten, LANG_MS));
  spitze.sort((a, b) => kosten(b) - kosten(a));
  const teuer = spitze.find((s) => s.verlust! >= STUFEN.fehler) ?? spitze.find((s) => s.verlust! >= STUFEN.ungenau) ?? null;
  return { teuer, bestaetigt: spitze, verdacht: auffaellig.slice(5) };
}
export const teuersterZug = async (...a: Parameters<typeof teureZuege>) => (await teureZuege(...a)).teuer;

/**
 * Was außer dem teuersten Zug aus dem Start-Repertoire heraus soll: nur echte Fehler, gründlich nachgerechnet.
 * Bloße Ungenauigkeiten bleiben, darunter sind viele gespielte Gambits.
 */
export async function weitereFehler(s: Suche, ungeprueft: Stelle[], bewerten: Bewerten): Promise<Stelle[]> {
  const verdacht = [...s.verdacht];
  for (const x of ungeprueft) {
    const m = await messen(x, bewerten, KURZ_MS);
    if (m.verlust! >= STUFEN.ungenau) verdacht.push(m);
  }
  const fehler = s.bestaetigt.filter((x) => x !== s.teuer);
  for (const x of verdacht.sort((a, b) => kosten(b) - kosten(a)).slice(0, 15)) fehler.push(await messen(x, bewerten, LANG_MS));
  return fehler.filter((x) => x.verlust! >= STUFEN.fehler);
}
