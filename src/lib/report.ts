// Auswertungen des Partien-Checks (wie die Ranglisten im alten Bericht).
import { Chess, type Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { epd } from './stellung';
import { wegDer } from './weg';
import { clampCp, ownResult, type Color, type GameEntry, type RepIndex } from './games';

export interface Group {
  key: string;
  farbe: Color;
  /** Stellung, die das Diagramm zeigt */
  fen: Position;
  lastMove?: string; // SAN des letzten Zugs (Neuerung bzw. Gegnerzug)
  path: string;
  games: { g: GameEntry; ply: number }[];
  answers: Map<string, number>;
  points: number | null;
  last: number;
}

/** Stellung nach n Halbzügen (oder am Ende der Partie); null = ein Zug davor ist unlesbar */
function nach(g: GameEntry, n: number): { epd: string; sans: string[] } | null {
  const w = wegDer(g, n);
  const bis = Math.min(n, w.sans.length);
  return w.ucis.length < bis ? null : { epd: w.epds[bis], sans: w.sans };
}
/** dieselbe Stellung zum Zeigen, mit Zugnummer: nur einmal je Gruppe nötig */
function replay(sans: string[], n: number): Position {
  const pos = Chess.default();
  for (const san of sans.slice(0, n)) pos.play(parseSan(pos, san)!);
  return pos;
}

export function pathText(sans: string[], n: number): string {
  return sans
    .slice(0, n)
    .map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s))
    .join(' ');
}

function finish(groups: Map<string, Group>): Group[] {
  for (const gr of groups.values()) {
    const res = gr.games.map(({ g }) => ownResult(g)).filter(Boolean);
    gr.points = res.length ? Math.round(((res.filter((r) => r === 'S').length + 0.5 * res.filter((r) => r === 'R').length) * 100) / res.length) : null;
    gr.last = Math.max(...gr.games.map(({ g }) => g.zeit_ms));
    gr.games.sort((a, b) => b.g.zeit_ms - a.g.zeit_ms);
  }
  return [...groups.values()].sort((a, b) => b.games.length - a.games.length || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Häufigste Neuerungen: Stellungen nach einem Gegnerzug, den dein Repertoire nicht kennt.
 *  Zugumstellungen zählen zusammen; was inzwischen im Repertoire steht, fällt heraus. */
export function novelties(games: GameEntry[], idx: RepIndex): Group[] {
  const groups = new Map<string, Group>();
  for (const g of games) {
    const c = g.check;
    if (c?.status !== 'neuerung') continue;
    const r = nach(g, c.halbzuege + 1);
    if (!r) continue;
    const key = `${g.farbe}|${r.epd}`;
    if (idx[g.farbe].has(r.epd)) continue;
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { key, farbe: g.farbe, fen: replay(r.sans, c.halbzuege + 1), lastMove: r.sans[c.halbzuege], path: pathText(r.sans, c.halbzuege + 1), games: [], answers: new Map(), points: null, last: 0 }));
    gr.games.push({ g, ply: c.halbzuege + 1 });
    const mine = r.sans[c.halbzuege + 1];
    if (mine) gr.answers.set(mine, (gr.answers.get(mine) ?? 0) + 1);
  }
  return finish(groups);
}

/** Häufige Gegnerzüge am Ende deines Repertoires – die Kandidaten zum Verlängern. */
export function ends(games: GameEntry[], idx: RepIndex): Group[] {
  const groups = new Map<string, Group>();
  for (const g of games) {
    const c = g.check;
    if (c?.status !== 'ende' || !c.halbzuege) continue;
    let r = nach(g, c.halbzuege);
    if (!r) continue;
    let ply = c.halbzuege;
    if ((ply % 2 ? 'black' : 'white') !== g.farbe) {
      // Linie endet nach deinem Zug: der folgende Gegnerzug zählt
      if (ply >= r.sans.length) continue;
      r = nach(g, ply + 1);
      if (!r) continue;
      ply++;
    }
    const key = `${g.farbe}|${r.epd}`;
    if (idx[g.farbe].get(r.epd)?.size) continue;
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { key, farbe: g.farbe, fen: replay(r.sans, ply), lastMove: r.sans[ply - 1], path: pathText(r.sans, ply), games: [], answers: new Map(), points: null, last: 0 }));
    gr.games.push({ g, ply });
    const mine = r.sans[ply];
    if (mine) gr.answers.set(mine, (gr.answers.get(mine) ?? 0) + 1);
  }
  return finish(groups);
}

/** Wo du am häufigsten vom eigenen Repertoire abweichst. */
export function deviations(games: GameEntry[]): Group[] {
  const groups = new Map<string, Group>();
  for (const g of games) {
    const c = g.check;
    if (c?.status !== 'abweichung') continue;
    const r = nach(g, c.halbzuege);
    if (!r) continue;
    const key = `${g.farbe}|${c.epd}`;
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { key, farbe: g.farbe, fen: replay(r.sans, c.halbzuege), lastMove: (c.erwartet ?? []).join(', '), path: pathText(r.sans, c.halbzuege), games: [], answers: new Map(), points: null, last: 0 }));
    gr.games.push({ g, ply: c.halbzuege });
    gr.answers.set(c.gespielt!, (gr.answers.get(c.gespielt!) ?? 0) + 1);
  }
  return finish(groups);
}

/** Bewertung (cp, Sicht von Weiß) nach `ply` Halbzügen: Lichess-Analyse, sonst eigene Stockfish-Bewertung. */
export function cpAt(g: GameEntry, ply: number): number | null {
  if (ply <= 0) return 15; // Grundstellung
  const v = g.evals?.[ply - 1];
  if (v !== undefined && v !== null) return clampCp(v);
  const l = g.evals_lokal?.[ply];
  return l === undefined || l === null ? null : clampCp(l);
}

/** Bewertung in Bauern aus deiner Sicht nach `ply` Halbzügen, gekappt auf ±10. */
export function evalAt(g: GameEntry, ply: number): number | null {
  const v = cpAt(g, ply);
  if (v === null) return null;
  const own = (g.farbe === 'white' ? v : -v) / 100;
  return Math.max(-10, Math.min(10, own));
}

export interface OpeningRow {
  name: string;
  farbe: Color;
  n: number;
  points: number;
  evalRep: number | null;
  evalN: number;
}

/** Ausbeute je Eröffnung (Lichess-Name bis zum Doppelpunkt) und Farbe, mit Ø-Bewertung am Ende deines Repertoires. */
export function openings(games: GameEntry[]): OpeningRow[] {
  const map = new Map<string, { farbe: Color; name: string; res: string[]; ev: number[] }>();
  for (const g of games) {
    const name = (g.opening ?? '').replace(/^[A-E]\d\d\s+/, '').split(':')[0].trim() || '–';
    const key = `${g.farbe}|${name}`;
    let e = map.get(key);
    if (!e) map.set(key, (e = { farbe: g.farbe, name, res: [], ev: [] }));
    const r = ownResult(g);
    if (r) e.res.push(r);
    if (g.check && g.check.status !== 'nicht_im_rep' && g.check.halbzuege > 0) {
      const v = evalAt(g, g.check.halbzuege);
      if (v !== null) e.ev.push(v);
    }
  }
  return [...map.values()]
    .map((e) => ({
      name: e.name,
      farbe: e.farbe,
      n: e.res.length,
      points: e.res.length ? Math.round(((e.res.filter((r) => r === 'S').length + 0.5 * e.res.filter((r) => r === 'R').length) * 100) / e.res.length) : 0,
      evalRep: e.ev.length ? e.ev.reduce((a, b) => a + b, 0) / e.ev.length : null,
      evalN: e.ev.length,
    }))
    .sort((a, b) => b.n - a.n);
}

/** Form: Partien und Punkte je Woche (Montag), letzte n Wochen; Rating-Verlauf je Tempo. */
export function form(games: GameEntry[], weeks = 12) {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const start = monday.getTime() - (weeks - 1) * 7 * 86400000;
  const perWeek = Array.from({ length: weeks }, (_, i) => ({ start: start + i * 7 * 86400000, n: 0, pts: 0 }));
  const ratings = new Map<string, { first: number; last: number; firstT: number; lastT: number }>();
  for (const g of games) {
    if (g.zeit_ms < start) continue;
    const w = perWeek[Math.floor((g.zeit_ms - start) / (7 * 86400000))];
    if (w) {
      w.n++;
      const r = ownResult(g);
      w.pts += r === 'S' ? 1 : r === 'R' ? 0.5 : 0;
    }
    if (g.eigeneElo && g.rated !== false && g.plattform === 'lichess') {
      const e = ratings.get(g.tempo);
      if (!e) ratings.set(g.tempo, { first: g.eigeneElo, last: g.eigeneElo, firstT: g.zeit_ms, lastT: g.zeit_ms });
      else {
        if (g.zeit_ms < e.firstT) Object.assign(e, { first: g.eigeneElo, firstT: g.zeit_ms });
        if (g.zeit_ms > e.lastT) Object.assign(e, { last: g.eigeneElo, lastT: g.zeit_ms });
      }
    }
  }
  return { perWeek, ratings: [...ratings.entries()].map(([tempo, r]) => ({ tempo, rating: r.last, delta: r.last - r.first })) };
}

export interface Counter {
  art: 'neuerung' | 'abweichung' | 'ende';
  /** das wievielte Mal bis einschließlich dieser Partie */
  n: number;
  /** wie oft insgesamt */
  ges: number;
}

/** Zähler je Partie wie im alten Bericht: Neuerung und Repertoire-Ende genau wie in den Ranglisten gruppiert
 *  (gleiche Stellung, Aufgenommenes fällt weg), Abweichung je Stellung. Immer über alle Partien. */
export function counters(games: GameEntry[], idx: RepIndex): Map<string, Counter> {
  const out = new Map<string, Counter>();
  const put = (art: Counter['art'], lists: GameEntry[][]) => {
    for (const l of lists) {
      const s = [...l].sort((a, b) => a.zeit_ms - b.zeit_ms);
      s.forEach((g, i) => out.set(g.id, { art, n: i + 1, ges: s.length }));
    }
  };
  put('neuerung', novelties(games, idx).map((gr) => gr.games.map((x) => x.g)));
  put('ende', ends(games, idx).map((gr) => gr.games.map((x) => x.g)));
  const dev = new Map<string, GameEntry[]>();
  for (const g of games) {
    if (g.check?.status !== 'abweichung' || !g.check.epd) continue;
    const k = `${g.farbe}|${g.check.epd}`;
    let l = dev.get(k);
    if (!l) dev.set(k, (l = []));
    l.push(g);
  }
  put('abweichung', [...dev.values()]);
  return out;
}

// ------------------------------------------------------------------ Reiter „Stellungen“

export const STUFEN: [string, number, number][] = [
  ['nie', 0, 0],
  ['1×', 1, 1],
  ['2–4×', 2, 4],
  ['5–9×', 5, 9],
  ['10–19×', 10, 19],
  ['20–49×', 20, 49],
  ['50+', 50, 1e9],
];
export const BEREICHE: [string, number, number][] = [
  ['1–5', 1, 10],
  ['6–10', 11, 20],
  ['11–15', 21, 30],
  ['16–20', 31, 40],
  ['21+', 41, 1e9],
];

export interface StellFarbe {
  farbe: Color;
  /** Stellungen, in denen du am Zug bist und einen Zug vorbereitet hast */
  gesamt: number;
  alle: number;
  partien: number;
  erreicht: number;
  stufen: { key: string; anz: number; anteil: number }[];
  tiefe: { key: string; n: number; ein: number; fuenf: number }[];
}

/** Zahl der Steine in einer EPD: Buchstaben bis zum ersten Leerzeichen */
function steine(e: string): number {
  let n = 0;
  for (let i = 0; e.charCodeAt(i) > 32; i++) if (e.charCodeAt(i) > 64) n++;
  return n;
}

/** Wie oft jede Stellung deines Repertoires in deinen Partien erreicht wurde (je Partie einmal, Zugumstellungen
 *  eingeschlossen, die ersten 40 Züge) – wie stellungs_haeufigkeit im alten Programm. */
export function stellungsHaeufigkeit(games: GameEntry[], idx: RepIndex): StellFarbe[] {
  const out: StellFarbe[] = [];
  for (const farbe of ['white', 'black'] as Color[]) {
    const rep = idx[farbe];
    if (!rep.size || !rep.get(epd(Chess.default()))?.size) continue;
    const zaehler = new Map<string, number>();
    let partien = 0;
    // Steine kommen nie dazu: Sind es weniger als in jeder Stellung des Repertoires, ist die Partie endgültig draußen
    let wenigste = 32;
    for (const k of rep.keys()) wenigste = Math.min(wenigste, steine(k));
    for (const g of games) {
      if (g.farbe !== farbe) continue;
      partien++;
      const seen = new Set<string>();
      for (let i = 1; i <= 80; i++) {
        const k = wegDer(g, i).epds[i];
        if (k === undefined) break;
        if (rep.has(k)) seen.add(k);
        else if (steine(k) < wenigste) break;
      }
      for (const k of seen) zaehler.set(k, (zaehler.get(k) ?? 0) + 1);
    }
    // kürzester Weg (Halbzüge) zu jeder Stellung des Repertoires
    const start = Chess.default();
    const tiefe = new Map<string, number>([[epd(start), 0]]);
    let welle: Position[] = [start];
    while (welle.length) {
      const neu: Position[] = [];
      for (const b of welle) {
        const kb = epd(b);
        for (const u of rep.get(kb) ?? []) {
          const m = parseUci(u);
          if (!m) continue;
          const nb = b.clone();
          nb.play(m);
          const k = epd(nb);
          if (rep.has(k) && !tiefe.has(k)) {
            tiefe.set(k, tiefe.get(kb)! + 1);
            neu.push(nb);
          }
        }
      }
      welle = neu;
    }
    const amZug = farbe === 'white' ? 'w' : 'b';
    const stellungen = [...tiefe.entries()].filter(([k, d]) => d > 0 && k.split(' ')[1] === amZug && rep.get(k)?.size).map(([k]) => k);
    const alle = [...tiefe.values()].filter((d) => d > 0).length;
    const gesamt = stellungen.length;
    if (!gesamt) continue;
    const z = (k: string) => zaehler.get(k) ?? 0;
    out.push({
      farbe,
      gesamt,
      alle,
      partien,
      erreicht: stellungen.filter((k) => z(k) > 0).length,
      stufen: STUFEN.map(([key, lo, hi]) => {
        const anz = stellungen.filter((k) => z(k) >= lo && z(k) <= hi).length;
        return { key, anz, anteil: (anz / gesamt) * 100 };
      }),
      tiefe: BEREICHE.map(([key, lo, hi]) => {
        const ks = stellungen.filter((k) => tiefe.get(k)! >= lo && tiefe.get(k)! <= hi);
        return { key, n: ks.length, ein: ks.filter((k) => z(k) >= 1).length, fuenf: ks.filter((k) => z(k) >= 5).length };
      }).filter((r) => r.n > 0),
    });
  }
  return out;
}
