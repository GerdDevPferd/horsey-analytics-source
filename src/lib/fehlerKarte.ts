// Fehler-Heatmap (Leon 19.12.): wo auf dem Brett sich Fehler häufen, relativ zur Zahl der Züge dorthin,
// und welche Züge wie oft Fehler sind, relativ zu ihrer Häufigkeit. Eigene oder Gegnerzüge.
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeSquare } from 'chessops/util';
import type { Role } from 'chessops/types';
import type { GameEntry } from './games';
import { wp } from './blunder';
import { wegDer } from './weg';
import { atmen } from './atmen';
import { phasenfolge, type Phase } from './phase';

export interface ZugInfo {
  eigen: boolean;
  weiss: boolean;
  figur: Role;
  von: string;
  nach: string;
  /** SAN ohne +/# */
  san: string;
  phase: Phase;
  /** Verlust an Gewinnchance in Prozentpunkten (Sicht des Ziehenden), 0 wenn besser */
  verlust: number;
}

/** Schwellen in Prozentpunkten Gewinnchance (wie Lichess: 10/20/30 % auf der Skala −1…1) */
export const STUFEN = { ungenau: 5, fehler: 10, blunder: 15 } as const;
export type Stufe = keyof typeof STUFEN;

export function cpNach(g: GameEntry, ply: number): number | null {
  if (ply === 0) return 20;
  const k = g.evals;
  if (k && ply <= k.length && k[ply - 1] !== null && k[ply - 1] !== undefined) return k[ply - 1]!;
  return g.evals_lokal?.[ply] ?? null;
}

/** alle bewerteten Züge aller Partien (einmal je Partienstand berechnen, die Filter danach sind billig) */
export const zuegeSammeln = (partien: GameEntry[]): ZugInfo[] => partien.flatMap(zuegeDerPartie);

/** Ergebnis je Partie merken, bis sich ihre Bewertungen ändern: Beim Nachrechnen im Hintergrund kommen laufend welche dazu */
export function jePartieMerken<T>(f: (g: GameEntry) => T): (g: GameEntry) => T {
  const da = new WeakMap<GameEntry, { aus: unknown[]; w: T }>();
  return (g) => {
    const aus = [g.evals, g.evals_lokal, g.tc];
    const alt = da.get(g);
    if (alt?.aus.every((x, i) => x === aus[i])) return alt.w;
    const w = f(g);
    da.set(g, { aus, w });
    return w;
  };
}

/** Alle Partien vorab in Stücken nachspielen, damit die Seite beim ersten Öffnen eines Berichts bedienbar bleibt. Danach ist
 *  alles gemerkt und die Berichte rechnen sofort. weiter() = false bricht ab; liefert, ob alles fertig ist. */
export async function vorrechnen(partien: GameEntry[], stand: (n: number) => void, weiter: () => boolean): Promise<boolean> {
  const atme = atmen();
  for (const [i, g] of partien.entries()) {
    const p = atme();
    if (p) {
      stand(i);
      await p;
      if (!weiter()) return false;
    }
    wegDer(g, 41);
    zuegeDerPartie(g);
  }
  return true;
}

const zuegeDerPartie = jePartieMerken((g): ZugInfo[] => {
  const out: ZugInfo[] = [];
  if (!g.evals?.length && !g.evals_lokal) return out;
  const pos = Chess.default();
  const sans = g.moves.split(' ').filter(Boolean);
  const phaseBei = phasenfolge();
  for (let ply = 0; ply < sans.length; ply++) {
    const m = parseSan(pos, sans[ply]);
    if (!m || !('from' in m)) break;
    const a = cpNach(g, ply);
    const b = cpNach(g, ply + 1);
    const weiss = pos.turn === 'white';
    const phase = phaseBei(pos.board);
    if (a !== null && b !== null) {
      const vz = weiss ? 1 : -1;
      const figur = pos.board.get(m.from)?.role ?? 'pawn';
      out.push({
        eigen: (g.farbe === 'white') === weiss,
        weiss,
        figur,
        von: makeSquare(m.from),
        nach: makeSquare(m.to),
        san: sans[ply].replace(/[+#!?]/g, ''),
        phase,
        verlust: Math.max(0, wp(vz * a) - wp(vz * b)),
      });
    }
    pos.play(m);
  }
  return out;
});

export interface Filter {
  seite: 'eigen' | 'gegner';
  farbe: '' | 'white' | 'black';
  figur: '' | Role;
  phase: '' | Phase;
  stufe: Stufe;
  feld: 'nach' | 'von';
}

export function filtern(z: ZugInfo[], f: Filter): ZugInfo[] {
  return z.filter(
    (x) =>
      x.eigen === (f.seite === 'eigen') &&
      (!f.farbe || x.weiss === (f.farbe === 'white')) &&
      (!f.figur || x.figur === f.figur) &&
      (!f.phase || x.phase === f.phase),
  );
}

export interface Zelle {
  n: number;
  fehler: number;
}
export function felder(z: ZugInfo[], f: Filter): Map<string, Zelle> {
  const m = new Map<string, Zelle>();
  const grenze = STUFEN[f.stufe];
  for (const x of z) {
    const k = f.feld === 'von' ? x.von : x.nach;
    const c = m.get(k) ?? { n: 0, fehler: 0 };
    c.n++;
    if (x.verlust >= grenze) c.fehler++;
    m.set(k, c);
  }
  return m;
}

export interface ZugZeile {
  san: string;
  n: number;
  fehler: number;
  quote: number;
}
/** Züge nach Fehlerquote (mindestens minN-mal gespielt) */
export function zugListe(z: ZugInfo[], f: Filter, minN = 5): ZugZeile[] {
  const m = new Map<string, { n: number; fehler: number }>();
  const grenze = STUFEN[f.stufe];
  for (const x of z) {
    const c = m.get(x.san) ?? { n: 0, fehler: 0 };
    c.n++;
    if (x.verlust >= grenze) c.fehler++;
    m.set(x.san, c);
  }
  return [...m.entries()]
    .filter(([, c]) => c.n >= minN && c.fehler > 0)
    .map(([san, c]) => ({ san, ...c, quote: c.fehler / c.n }))
    .sort((a, b) => b.quote - a.quote || b.n - a.n);
}

export interface Pfeil {
  von: string;
  nach: string;
  figur: Role;
  weiss: boolean;
  n: number;
  /** davon Fehler (ab gewählter Schwere) */
  fehler: number;
  /** Anteil an allen passenden Zügen (0–1), bestimmt die Pfeilstärke */
  anteil: number;
}
/**
 * Häufigste Züge (Leon 20.12.: beim Hover über ein Feld oder eine Zeile der Liste),
 * gruppiert nach Farbe, Figur, von und nach; mit Zahl der Fehler je Zug.
 */
export function haeufigsteZuege(z: ZugInfo[], f: Filter, passt: (x: ZugInfo) => boolean, max = 5): Pfeil[] {
  const grenze = STUFEN[f.stufe];
  // Leon 21.12.: nur die Fehlerzüge (ab gewählter Schwere), nicht die korrekten
  const alle = z.filter((x) => passt(x) && x.verlust >= grenze);
  const m = new Map<string, Pfeil>();
  for (const x of alle) {
    const k = `${x.weiss ? 'w' : 'b'}${x.figur}${x.von}${x.nach}`;
    const p = m.get(k) ?? { von: x.von, nach: x.nach, figur: x.figur, weiss: x.weiss, n: 0, fehler: 0, anteil: 0 };
    p.n++;
    if (x.verlust >= grenze) p.fehler++;
    m.set(k, p);
  }
  return [...m.values()]
    .sort((a, b) => b.n - a.n || b.fehler - a.fehler)
    .slice(0, max)
    .map((p) => ({ ...p, anteil: p.n / alle.length }));
}
