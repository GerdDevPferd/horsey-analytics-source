// Bausteine des Partien-Checks wie im alten Programm (lichess_check.py): Messpunkte, Bewertungen,
// Eröffnungsgruppen, Zugfolgen-Suche, Zeitraum.
import { get, set } from './db';
import type { Color, GameEntry } from './games';

export const BEWERTUNG_NACH_ZUG = 10; // Messpunkt „nach Zug 10“ = Halbzug 20
export const GENAU_ZUEGE = 5; // „Nach dem Repertoire: Bewertung 5 Züge später“
export const NEUERUNG_MIN = 5; // Standard-Schwelle der Ranglisten
export const EROEFFNUNG_UNBEKANNT = 'Übrige';
export type Messpunkt = 'rep' | 'z10' | 'li';
export const MESSPUNKTE: Messpunkt[] = ['rep', 'z10', 'li'];

export function messPly(g: GameEntry, mp: Messpunkt): number {
  if (mp === 'rep') return g.check?.halbzuege ?? 0;
  if (mp === 'z10') return 2 * BEWERTUNG_NACH_ZUG;
  return g.mittel ?? 0;
}

export function plyCount(g: GameEntry): number {
  return g.moves.split(' ').filter(Boolean).length;
}

/** Bewertung in Bauern aus DEINER Sicht am Messpunkt: Lichess-Analyse hat Vorrang, sonst dein Stockfish. */
export function bewertung(g: GameEntry, mp: Messpunkt): { w: number; lokal: boolean } | null {
  const ply = messPly(g, mp);
  if (ply <= 0) return null;
  let cp: number | null = null;
  let lokal = false;
  const k = g.evals;
  if (k && ply <= k.length && k[ply - 1] !== null && k[ply - 1] !== undefined) cp = k[ply - 1]!;
  else if (g.evals_lokal?.[ply] !== undefined) {
    cp = g.evals_lokal[ply];
    lokal = true;
  }
  if (cp === null) return null;
  return { w: (g.farbe === 'white' ? cp : -cp) / 100, lokal };
}

/** Halbzug der Stellung GENAU_ZUEGE Züge nach dem Repertoire-Ende (bei kürzeren Partien: Schlussstellung). */
export function genauEndPly(g: GameEntry): number {
  const r = g.check?.halbzuege ?? 0;
  return Math.min(r + 2 * GENAU_ZUEGE, plyCount(g));
}

/** Lichess-Eröffnungsname ohne ECO, sonst „Übrige“. */
export function eroeffnungName(g: GameEntry): string {
  const n = (g.opening ?? '').replace(/^[A-E]\d\d\s+/, '').trim();
  return n || EROEFFNUNG_UNBEKANNT;
}

/** Jede Partie genau einmal der tiefsten Stufe ihres Eröffnungsnamens („Familie: Variante, Untervariante“)
 *  zuordnen, die je Farbe mindestens `mindest` Partien hat. Seltene Äste fallen auf die Elternvariante zurück;
 *  hat diese auch tiefere eigene Gruppen, heißt sie „… (übrige)“. */
export function eroeffnungenZuordnen(games: GameEntry[], mindest = 10): Map<string, { farbe: Color; name: string; games: GameEntry[] }> {
  const out = new Map<string, { farbe: Color; name: string; games: GameEntry[] }>();
  for (const farbe of ['white', 'black'] as Color[]) {
    const liste: [string[], GameEntry][] = [];
    for (const g of games) {
      if (g.farbe !== farbe) continue;
      const name = eroeffnungName(g);
      const i = name.indexOf(':');
      const fam = (i >= 0 ? name.slice(0, i) : name).trim();
      const stufen = [fam];
      if (i >= 0) {
        const teile = name.slice(i + 1).split(',').map((x) => x.trim());
        for (let j = 0; j < teile.length; j++) stufen.push(fam + ': ' + teile.slice(0, j + 1).join(', '));
      }
      liste.push([stufen, g]);
    }
    const zahl = new Map<string, number>();
    for (const [st] of liste) for (const s of st) zahl.set(s, (zahl.get(s) ?? 0) + 1);
    const gruppen = new Map<string, GameEntry[]>();
    for (const [st, g] of liste) {
      let ziel = st[0];
      for (const s of st) if ((zahl.get(s) ?? 0) >= mindest) ziel = s;
      let l = gruppen.get(ziel);
      if (!l) gruppen.set(ziel, (l = []));
      l.push(g);
    }
    for (const [name, gl] of gruppen) {
      const tiefer = [...gruppen.keys()].some((x) => x !== name && (x.startsWith(name + ':') || x.startsWith(name + ',')));
      const n = name + (tiefer ? ' (übrige)' : '');
      out.set(`${farbe}|${n}`, { farbe, name: n, games: gl });
    }
  }
  return out;
}

/** Die ersten n Halbzüge als „e4 c5 Nf3 …“ ohne x, +, #, !, ?, = – für die Zugfolgen-Suche. */
export function zugKette(g: GameEntry, n = 30): string[] {
  return g.moves
    .split(' ')
    .filter(Boolean)
    .slice(0, n)
    .map((t) => t.replace(/[x+#!?=]/g, '').replace(/0/g, 'O'));
}

/** Eingabe der Zugfolgen-Suche normalisieren (Zugnummern weg, deutsche Figurenbuchstaben). */
export function zfNorm(v: string): string[] {
  const m: Record<string, string> = { S: 'N', L: 'B', T: 'R', D: 'Q' };
  return v
    .replace(/[0-9]+[.]+/g, ' ')
    .trim()
    .split(/ +/)
    .filter(Boolean)
    .map((t) => {
      t = t.replace(/[x+#!?=]/g, '').replace(/0/g, 'O');
      if (m[t[0]]) t = m[t[0]] + t.slice(1);
      if (t.length > 2 && m[t[t.length - 1]]) t = t.slice(0, -1) + m[t[t.length - 1]];
      return t;
    });
}

export function zfMatch(kette: string[], t: string[]): boolean {
  return t.every((x, i) => (i < t.length - 1 ? kette[i] === x : (kette[i] ?? '').startsWith(x)));
}

// ------------------------------------------------------------------ Einstellungen des Reiters

export interface LcSettings {
  /** gewählte Repertoire-Dateien (Pfade); leer = alle */
  repertoires: string[];
  /** Zeitraum der Statistiken als „JJJJ-MM“, leer = ohne Grenze */
  von: string;
  bis: string;
  /** Schwelle der Ranglisten und der roten Zähler */
  schwelle: number;
  bewEinheit: 'gewinn' | 'cp';
  bewMass: 'mittel' | 'median';
  ohneStockfish: boolean;
  bewertungenNeu: boolean;
  offline: boolean;
}

export const lcDefaults = (): LcSettings => ({
  repertoires: [],
  von: '',
  bis: '',
  schwelle: NEUERUNG_MIN,
  bewEinheit: 'gewinn',
  bewMass: 'mittel',
  ohneStockfish: false,
  bewertungenNeu: false,
  offline: false,
});

export async function loadLc(): Promise<LcSettings> {
  return { ...lcDefaults(), ...((await get<Partial<LcSettings>>('lc-settings')) ?? {}) };
}
export async function saveLc(s: LcSettings) {
  await set('lc-settings', { ...s, repertoires: [...s.repertoires] });
}

/** Liegt die Partie im Statistik-Zeitraum (von/bis als „JJJJ-MM“, Monate einschließlich)? */
export function imZeitraum(g: GameEntry, von: string, bis: string): boolean {
  if (!von && !bis) return true;
  const d = new Date(g.zeit_ms);
  const m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  return (!von || m >= von) && (!bis || m <= bis);
}

export function monatText(m: string, lang = 'de'): string {
  if (!m) return '';
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString(lang, { month: 'short', year: 'numeric' });
}
