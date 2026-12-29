// Praktische Engine-Züge (Leon 13.12., Punkt 23): Züge, die fast so gut sind wie der beste,
// dem Gegner aber nur eine gute Antwort lassen. Reine Stockfish-Rechnung (Multi-PV), ohne Datenbank.
import { Chess } from 'chessops/chess';
import { parseFen, makeFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { Engine, type EngineLine } from './engine';

/** Erwartete Punkte (0…1) aus Sicht von Weiß, Lichess-Formel */
export const punkte = (cp: number) => 1 / (1 + Math.exp(-0.00368208 * Math.max(-2000, Math.min(2000, cp))));
const zuCp = (l: { cp?: number; mate?: number }) => (l.mate !== undefined ? (l.mate >= 0 ? 10000 - l.mate : -10000 - l.mate) : (l.cp ?? 0));

/** Ein Zug ist „fast so gut“, wenn er höchstens so viel erwartete Punkte abgibt */
export const KANDIDAT_VERLUST = 0.06;
/** Eine Antwort des Gegners zählt als gut, wenn sie höchstens so viel schlechter ist als seine beste */
export const ANTWORT_VERLUST = 0.08;

export interface PraxisErgebnis {
  /** Zahl der guten Antworten des Gegners */
  gut: number;
  /** Zahl der legalen Antworten */
  legal: number;
}

/** Zahl der guten Antworten aus den Linien der Seite am Zug (Bewertungen aus Sicht von Weiß) */
export function guteZahl(lines: { cp: number }[], weiss: boolean): number {
  const sicht = (cp: number) => (weiss ? punkte(cp) : 1 - punkte(cp));
  const best = lines.length ? sicht(lines[0].cp) : 0;
  return lines.filter((l) => best - sicht(l.cp) <= ANTWORT_VERLUST).length;
}

let eng: Engine | null = null;
let lauf = 0;
const CACHE = new Map<string, PraxisErgebnis>();

export const ergebnisKey = (fen: string, u: string) => fen + '|' + u;
export const gecacht = (fen: string, u: string) => CACHE.get(ergebnisKey(fen, u));

/** Züge aus den Linien, die fast so gut wie der beste sind (Sicht der Seite am Zug) */
export function kandidaten(fen: string, lines: EngineLine[]): string[] {
  if (!lines.length) return [];
  const weiss = fen.split(' ')[1] !== 'b';
  const sicht = (l: EngineLine) => (weiss ? punkte(zuCp(l)) : 1 - punkte(zuCp(l)));
  const best = sicht(lines[0]);
  return lines.filter((l) => l.pv[0] && best - sicht(l) <= KANDIDAT_VERLUST).map((l) => l.pv[0]);
}

/**
 * Rechnet für jeden Kandidaten, wie viele gute Antworten der Gegner hat.
 * onErgebnis wird je Zug aufgerufen; ein neuer Aufruf bricht den alten ab.
 */
export async function praxisRechnen(fen: string, zuege: string[], onErgebnis: (u: string, e: PraxisErgebnis) => void, ms = 700) {
  const n = ++lauf;
  eng ??= new Engine();
  await eng.whenReady();
  for (const u of zuege) {
    if (n !== lauf) return;
    const k = ergebnisKey(fen, u);
    const alt = CACHE.get(k);
    if (alt) {
      onErgebnis(u, alt);
      continue;
    }
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const m = parseUci(u);
    if (!m || !pos.isLegal(m)) continue;
    pos.play(m);
    const legal = [...pos.allDests().values()].reduce((s, d) => s + d.size(), 0);
    let gut = 0;
    if (legal > 0) {
      const r = await eng.evalOnce(makeFen(pos.toSetup()), ms, undefined, Math.min(5, legal));
      if (n !== lauf) return;
      // Sicht des Gegners (er ist jetzt am Zug)
      gut = guteZahl(r.lines, pos.turn === 'white');
    }
    const e = { gut, legal };
    CACHE.set(k, e);
    onErgebnis(u, e);
  }
}

export function praxisStop() {
  lauf++;
}
