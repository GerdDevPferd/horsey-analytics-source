// Häufigste Fehler je Repertoire (Leon 22.12.): dieselbe Stellung, derselbe eigene Zug, mehrfach falsch.
// Ein Fehler ist ein eigener Zug gegen das Repertoire oder einer, der im Schnitt zu viel Gewinnchance kostet.
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { epd } from './trainer';
import { wp } from './blunder';
import { cpNach } from './fehlerKarte';
import { buildIndex, type Color, type GameEntry } from './games';
import type { LoadedRep } from './repertoires';

/** weiter wird nicht verglichen: spätere Stellungen wiederholen sich kaum */
export const MAX_ZUG = 20;

export interface Fehler {
  key: string;
  /** Stellung vor dem Fehler */
  pos: Position;
  /** Züge bis zu dieser Stellung (aus der neuesten Partie) */
  sans: string[];
  san: string;
  uci: string;
  /** Züge des Repertoires in dieser Stellung, wenn der Zug davon abweicht; sonst leer */
  erwartet: { uci: string; san: string }[];
  /** Schnitt des Verlusts an Gewinnchance in Prozentpunkten, null = keine Partie bewertet */
  verlust: number | null;
  games: { g: GameEntry; ply: number }[];
  /** so oft stand die Stellung mit dir am Zug auf dem Brett */
  gesamt: number;
}
export interface RepFehler {
  pfad: string;
  name: string;
  farbe: Color;
  /** Partien, die diesem Repertoire zugeordnet sind */
  partien: number;
  fehler: Fehler[];
}

interface Schritt {
  epd: string;
  uci: string;
  san: string;
}
// Die Züge einer Partie ändern sich nicht mehr: einmal nachspielen genügt
const gespielt = new WeakMap<GameEntry, Schritt[]>();
function schritte(g: GameEntry): Schritt[] {
  let l = gespielt.get(g);
  if (l) return l;
  l = [];
  const pos = Chess.default();
  for (const san of g.moves.split(' ').filter(Boolean).slice(0, MAX_ZUG * 2 + 1)) {
    const m = parseSan(pos, san);
    if (!m) break;
    l.push({ epd: epd(pos), uci: makeUci(normalizeMove(pos, m)), san });
    pos.play(m);
  }
  gespielt.set(g, l);
  return l;
}

/** Halbzüge, die die Partie im Repertoire bleibt (Zugumstellungen zählen mit); 0 = gehört nicht dazu */
function tiefe(l: Schritt[], rep: Map<string, Set<string>>): number {
  for (let i = l.length - 1; i > 0; i--) if (rep.has(l[i].epd)) return i;
  return 0;
}

/**
 * Jede Partie zählt bei dem Repertoire ihrer Farbe, dessen Linien sie am weitesten folgt (bei Gleichstand bei allen).
 * grenze: Verlust an Gewinnchance, ab dem ein Zug außerhalb des Repertoires ein Fehler ist.
 */
export function haeufigsteFehler(partien: GameEntry[], reps: LoadedRep[], grenze: number, minN = 2): RepFehler[] {
  const sammlung = reps.map((r) => ({
    r,
    idx: buildIndex([r])[r.color],
    partien: 0,
    stellungen: new Map<string, number>(),
    zuege: new Map<string, { s: Schritt; games: Fehler['games']; verluste: number[] }>(),
  }));
  for (const g of partien) {
    const l = schritte(g);
    const passend = sammlung.filter((x) => x.r.color === g.farbe).map((x) => ({ x, t: tiefe(l, x.idx) }));
    const max = Math.max(0, ...passend.map((p) => p.t));
    if (!max) continue;
    const vz = g.farbe === 'white' ? 1 : -1;
    for (const { x, t } of passend) {
      if (t < max) continue;
      x.partien++;
      for (let ply = g.farbe === 'white' ? 0 : 1; ply < Math.min(l.length, MAX_ZUG * 2); ply += 2) {
        const s = l[ply];
        x.stellungen.set(s.epd, (x.stellungen.get(s.epd) ?? 0) + 1);
        const erlaubt = x.idx.get(s.epd);
        if (erlaubt?.has(s.uci)) continue;
        const key = `${s.epd}|${s.uci}`;
        let z = x.zuege.get(key);
        if (!z) x.zuege.set(key, (z = { s, games: [], verluste: [] }));
        z.games.push({ g, ply });
        const a = cpNach(g, ply);
        const b = cpNach(g, ply + 1);
        if (a !== null && b !== null) z.verluste.push(Math.max(0, wp(vz * a) - wp(vz * b)));
      }
    }
  }
  return sammlung.map(({ r, idx, partien: n, stellungen, zuege }) => {
    const fehler: Fehler[] = [];
    for (const [key, z] of zuege) {
      if (z.games.length < minN) continue;
      const verlust = z.verluste.length ? z.verluste.reduce((a, b) => a + b, 0) / z.verluste.length : null;
      z.games.sort((a, b) => b.g.zeit_ms - a.g.zeit_ms);
      const { g, ply } = z.games[0];
      const sans = schritte(g).slice(0, ply).map((s) => s.san);
      const pos = Chess.default();
      for (const s of sans) pos.play(parseSan(pos, s)!);
      // führt der Zug über eine Zugumstellung zurück ins Repertoire, ist er keine Abweichung
      const danach = pos.clone();
      danach.play(parseUci(z.s.uci)!);
      const erwartet = idx.has(epd(danach)) ? [] : [...(idx.get(z.s.epd) ?? [])].map((uci) => ({ uci, san: makeSan(pos, parseUci(uci)!) }));
      if (!erwartet.length && (verlust === null || verlust < grenze)) continue;
      fehler.push({ key, pos, sans, san: z.s.san, uci: z.s.uci, erwartet, verlust, games: z.games, gesamt: stellungen.get(z.s.epd)! });
    }
    fehler.sort((a, b) => b.games.length - a.games.length || (b.verlust ?? 0) - (a.verlust ?? 0));
    return { pfad: r.file.path, name: r.name, farbe: r.color, partien: n, fehler };
  });
}
