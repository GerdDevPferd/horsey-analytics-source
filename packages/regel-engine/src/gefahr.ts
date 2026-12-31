// Gefahren-Regel (Leon 27.12.): Hat der Gegner nach meinem Zug einen Zug, der gegen jede meiner Antworten Material gewinnt oder matt setzt?
// Anders als die Taktikprüfung in engine.ts sieht sie jeden Gegnerzug an, auch ruhige, und zählt Schachs zwischendurch mit.
import { MATT_WERT, type Brett } from './suche';

/** So viele Schlagfolgen je Zug, dann gilt er als ungefährlich (hält die Regel in verwickelten Stellungen kurz) */
const GENUG = 3000;
let gerechnet = 0;

/** Material nach Schlagfolgen für die Seite am Zug; Aufhören ist erlaubt, außer im Schach */
function ruhe(br: Brett, alpha: number, beta: number, tiefe: number): number {
  gerechnet++;
  const schach = br.schach();
  let best = -MATT_WERT;
  if (!schach || !tiefe) {
    best = br.mat * br.seite;
    if (best >= beta || !tiefe) return best;
    if (best > alpha) alpha = best;
  }
  const wert = (m: number) => Math.abs(br.b[(m >> 7) & 127]) * 10 - Math.abs(br.b[m & 127]);
  for (const m of br.zuege(!schach).sort((x, y) => wert(y) - wert(x))) {
    if (!br.ziehe(m)) continue;
    const w = -ruhe(br, -beta, -alpha, tiefe - 1);
    br.zurueck();
    if (w > best) best = w;
    if (w > alpha) alpha = w;
    if (alpha >= beta) break;
  }
  return best;
}
const gewinnt = (br: Brett, ziel: number) => ruhe(br, ziel - 1, ziel, 6) >= ziel;

/** Ein Zug (UCI), mit dem die Seite am Zug sofort matt setzt; '' = keiner */
export function mattZug(br: Brett): string {
  for (const m of br.zuege(false)) if (br.ziehe(m)) {
    const matt = br.schach() && !br.legale().length;
    br.zurueck();
    if (matt) return br.uci(m);
  }
  return '';
}

/** Ein Zug (UCI) der Seite am Zug, nach dem sie gegen jede Antwort mindestens `ziel` Material hat (null: matt setzt); '' = keiner */
export function droht(br: Brett, ziel: number | null): string {
  gerechnet = 0;
  const schlaege = (m: number) => (br.b[(m >> 7) & 127] ? 0 : 1);
  for (const m of br.zuege(false).sort((x, y) => schlaege(x) - schlaege(y))) {
    if (gerechnet > GENUG) return '';
    if (!br.ziehe(m)) continue;
    let sicher = true;
    let antworten = 0;
    for (const r of br.zuege(false)) {
      if (!br.ziehe(r)) continue;
      antworten++;
      gerechnet++;
      sicher = (ziel !== null && gewinnt(br, ziel)) || !!mattZug(br);
      br.zurueck();
      if (!sicher) break;
    }
    if (!antworten) sicher = br.schach();
    br.zurueck();
    if (sicher) return br.uci(m);
  }
  return '';
}
