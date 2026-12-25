// Gegner, der sich menschlich wehrt (Leon 25.12., Trainer › Vorteil verwerten). Maia allein rechnet nicht und verliert
// Endspiele um ein Tempo; Stockfish allein wehrt sich anders als ein Mensch. Darum:
//   bis 7 Steine: nur Züge, die laut Lichess-Tablebase das Ergebnis halten; darunter wählt Maia
//   sonst, und wenn ohnehin alles verliert: Maia wählt, Stockfish sortiert grobe Patzer aus
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import type { EvalResult } from './engine';
import type { Ev } from './endgames';
import { tbZugUci } from './endgames';
import { auslosen } from './maia';
import { winChance } from './prognose';

export interface Kandidat {
  uci: string;
  p: number;
}
export interface TbAntwort {
  category?: string;
  dtm?: number | null;
  dtz?: number | null;
  moves?: { uci: string; category?: string; dtm?: number | null; dtz?: number | null }[];
}
export interface GegnerDeps {
  /** Züge mit Wahrscheinlichkeit, wahrscheinlichster zuerst */
  maia: (p: Position) => Promise<Kandidat[]>;
  ev: Ev;
  tb: (fen: string) => Promise<TbAntwort | null>;
  zufall?: () => number;
  /** Bewertung nach dem letzten Zug des Gegners (sonst der Anfangsstellung) aus seiner Sicht */
  vorher?: number;
}
export interface GegnerZug {
  uci: string;
  /** Stand vor dem Zug aus Sicht des Gegners: Tablebase-Ergebnis oder Bewertung */
  tb?: 'gewinn' | 'remis' | 'verlust';
  cp?: number;
  /** Maia war nicht zu laden, der Zug kommt allein von Stockfish */
  ohneMaia?: boolean;
  /** Bewertung nach dem Zug aus Sicht des Gegners, für `vorher` beim nächsten Mal */
  nach?: number;
}

/** so viele der wahrscheinlichsten Maia-Züge prüft Stockfish */
export const KANDIDATEN = 8;
/** grober Patzer: so viele Prozentpunkte Gewinnchance oder so viele Centipawns schlechter als der beste Zug */
export const PATZER_CHANCE = 10;
export const PATZER_CP = 250;
const MATT = 9000;
const ZEIT_BESTER = 250;
const ZEIT_KANDIDATEN = 350;

/** Kategorie eines Zugs steht aus Sicht dessen da, der danach am Zug ist: „loss“ gewinnt für den Ziehenden. */
const wert = (kategorie?: string): number | null => {
  if (!kategorie || kategorie === 'unknown') return null;
  if (kategorie === 'loss' || kategorie === 'maybe-loss' || kategorie === 'syzygy-loss') return 1;
  if (kategorie === 'win' || kategorie === 'maybe-win' || kategorie === 'syzygy-win') return -1;
  return 0; // Remis, auch wegen der 50-Züge-Regel
};

/**
 * Tablebase: Ergebnis der Stellung und die Züge, die es halten. Beim Gewinnen nur Züge, die auch vorankommen
 * (sonst zöge Maia im Kreis). Verliert jeder Zug, sagt die Tablebase nicht, was sich zäh wehrt: zuege = null.
 */
export function tbAuswahl(d: TbAntwort | null): { lage: 'gewinn' | 'remis' | 'verlust'; zuege: string[] | null } | null {
  const alle = (d?.moves ?? []).map((z) => ({ ...z, w: wert(z.category) }));
  if (!alle.length || alle.some((z) => z.w === null)) return null;
  const best = Math.max(...alle.map((z) => z.w!));
  if (best < 0) return { lage: 'verlust', zuege: null };
  let gut = alle.filter((z) => z.w === best);
  if (best > 0) {
    const mass = (['dtm', 'dtz'] as const).find((k) => gut.every((z) => typeof z[k] === 'number'));
    if (mass) {
      const kurz = Math.min(...gut.map((z) => Math.abs(z[mass]!)));
      gut = gut.filter((z) => Math.abs(z[mass]!) <= kurz + 2);
    } else gut = gut.slice(0, 1);
  }
  return { lage: best > 0 ? 'gewinn' : 'remis', zuege: gut.map((z) => z.uci) };
}

/** Ist der Zug gegenüber dem besten ein grober Patzer? Beide Werte aus Sicht des Ziehenden, Matt in n = ±(10000 − n). */
export function istPatzer(best: number, zug: number): boolean {
  if (zug <= -MATT) {
    if (best > -MATT) return true; // läuft ins Matt
    // Matt ist nicht zu verhindern: wenigstens halb so lange durchhalten wie möglich
    return 10000 + zug < (10000 + best) / 2;
  }
  const [b, z] = [best, zug].map((x) => Math.max(-1000, Math.min(1000, x)));
  return b - z >= PATZER_CP || winChance(b, true) - winChance(z, true) >= PATZER_CHANCE;
}

/**
 * Aus den Maia-Zügen die groben Patzer streichen; bleibt keiner, kommt der beste Zug.
 * Gemessen wird am Stand vor deinem Zug (vorher), falls der schlechter war als der beste Zug jetzt: Der Gegner stellt
 * nichts ein, aber deine Fehler bestraft er nur so oft wie ein Mensch. Sonst fände er jede Taktik.
 */
export function ohnePatzer(maia: Kandidat[], bester: string, werte: Record<string, number>, weiss: boolean, vorher = Infinity): Kandidat[] {
  const s = weiss ? 1 : -1;
  const best = Math.min(vorher, Math.max(...Object.values(werte).map((x) => x * s)));
  const gut = maia.filter((z) => werte[z.uci] !== undefined && !istPatzer(best, werte[z.uci] * s));
  return gut.length ? gut : [{ uci: bester, p: 1 }];
}

export async function gegnerZug(p: Position, deps: GegnerDeps): Promise<GegnerZug | null> {
  const fen = makeFen(p.toSetup());
  const weiss = p.turn === 'white';
  let maia: Kandidat[] | null = null;
  try {
    maia = await deps.maia(p);
  } catch {
    /* ohne Maia (offline, Speicher voll) spielt Stockfish */
  }
  const ohneMaia = !maia?.length || undefined;
  const tb = p.board.occupied.size() <= 7 ? tbAuswahl(await deps.tb(fen)) : null;
  if (tb?.zuege) {
    const erlaubt = tb.zuege.map((u) => tbZugUci(p, u));
    const zur = (maia ?? []).filter((z) => erlaubt.includes(z.uci));
    return { uci: auslosen(zur, deps.zufall)?.uci ?? erlaubt[0], tb: tb.lage, ohneMaia };
  }
  const erst: EvalResult = await deps.ev(fen, ZEIT_BESTER);
  if (!erst.best) return null;
  const cp = weiss ? erst.cp : -erst.cp;
  if (ohneMaia) return { uci: erst.best, tb: tb?.lage, cp, ohneMaia };
  const kandidaten = maia!.slice(0, KANDIDATEN);
  const zuege = [...new Set([erst.best, ...kandidaten.map((z) => z.uci)])];
  const werte = zuege.length > 1 ? (await deps.ev(fen, ZEIT_KANDIDATEN, zuege)).byMove : { [erst.best]: erst.cp };
  const uci = auslosen(ohnePatzer(kandidaten, erst.best, werte, weiss, deps.vorher), deps.zufall)?.uci ?? erst.best;
  const nach = werte[uci];
  return { uci, tb: tb?.lage, cp, nach: nach === undefined ? undefined : weiss ? nach : -nach };
}
