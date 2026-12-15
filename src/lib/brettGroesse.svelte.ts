// Eine Brettgröße für alle Seiten (Leons Liste 10/13/39): am Brett-Eck ziehen wie bei Lichess,
// Doppelklick setzt zurück. Gespeichert im Browser; wirkt über die CSS-Variable --brett.
import { get, set } from './db';

export const BRETT_STANDARD = 'min(880px, calc(100vh - 160px))';
export const brett = $state({ px: null as number | null });

function anwenden() {
  document.documentElement.style.setProperty('--brett', brett.px ? `${brett.px}px` : BRETT_STANDARD);
  // dasselbe, wenn die Kopfzeile in der Titelleiste steht (app.css, html.wco): 32 px mehr Höhe
  document.documentElement.style.setProperty('--brett-oben', brett.px ? `${brett.px}px` : 'min(880px, calc(100vh - 128px))');
}

export async function loadBrett() {
  brett.px = (await get<number | null>('brett-px')) ?? null;
  anwenden();
}

/** live beim Ziehen; speichern erst am Ende (speichern = true) */
export function setBrett(px: number | null, speichern = false) {
  brett.px = px == null ? null : Math.round(Math.max(240, Math.min(1400, px)));
  anwenden();
  if (speichern) set('brett-px', brett.px);
}
