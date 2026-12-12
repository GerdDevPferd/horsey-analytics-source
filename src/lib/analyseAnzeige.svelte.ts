// Zusätze zur Stockfish-Analyse (Ideen aus Ruru): Bewertungsbalken, Bedrohung und Lichess-Tablebase.
// EnginePanel schreibt hier hinein, Board zeigt Balken und Bedrohungspfeil, wenn die Stellung passt.
import { Engine, type EngineLine } from './engine';

export const anzeige = $state<{
  /** aktuelle Bewertung (beste Linie) für fen */
  fen: string;
  linie: EngineLine | null;
  /** Bedrohung an/aus (Taste X) und der Pfeil für fen */
  bedrohungAn: boolean;
  bedrohung: { fen: string; orig: string; dest: string } | null;
}>({ fen: '', linie: null, bedrohungAn: false, bedrohung: null });

/** Gewinnchance für Weiß in % (Lichess-Formel; Matt = 100/0) */
export function gewinnchance(l: EngineLine): number {
  if (l.mate !== undefined && l.mate !== null) return l.mate > 0 ? 100 : 0;
  const cp = Math.max(-1000, Math.min(1000, l.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Stellung mit der anderen Seite am Zug („Was droht?“); null, wenn Schach (dann gibt es keinen Nullzug) */
export function nullzugFen(fen: string): string | null {
  const t = fen.split(' ');
  if (t.length < 4) return null;
  t[1] = t[1] === 'w' ? 'b' : 'w';
  t[3] = '-';
  return t.join(' ');
}

let eng: Engine | null = null;
let lauf = 0;
/** Bester Zug der Gegenseite, wenn sie jetzt am Zug wäre (eigene Stockfish-Instanz, 0,6 s) */
export async function bedrohungRechnen(fen: string, imSchach: boolean) {
  const n = ++lauf;
  if (anzeige.bedrohung?.fen !== fen) anzeige.bedrohung = null;
  const nf = imSchach ? null : nullzugFen(fen);
  if (!nf) return;
  eng ??= new Engine();
  await eng.whenReady();
  const r = await eng.evalOnce(nf, 600);
  if (n !== lauf || !r.best || !anzeige.bedrohungAn) return;
  anzeige.bedrohung = { fen, orig: r.best.slice(0, 2), dest: r.best.slice(2, 4) };
}

// ---------------- Lichess-Tablebase (bis 7 Steine)
export interface TbErgebnis {
  category: string;
  dtz?: number | null;
  dtm?: number | null;
  moves: { uci: string; san: string; category: string; dtz?: number | null; dtm?: number | null }[];
}
const TB_CACHE = new Map<string, TbErgebnis | null>();
export async function tablebase(fen: string): Promise<TbErgebnis | null> {
  if (TB_CACHE.has(fen)) return TB_CACHE.get(fen)!;
  try {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch('https://tablebase.lichess.ovh/standard?fen=' + encodeURIComponent(fen), { signal: ctl.signal });
    clearTimeout(tm);
    if (!r.ok) return null;
    const d = (await r.json()) as TbErgebnis;
    TB_CACHE.set(fen, d);
    return d;
  } catch {
    return null;
  }
}
