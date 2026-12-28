// Schmaler Bildschirm (Handy): dieselbe Grenze wie in den @media-Regeln.
import { MediaQuery } from 'svelte/reactivity';
import { innerWidth } from 'svelte/reactivity/window';

export const HANDY = 'max-width: 700px';
export const schmal = new MediaQuery(HANDY);

/** Zeichenbreite einer Grafik: Am Handy so breit wie der Bildschirm gezeichnet statt verkleinert, sonst wird die Schrift
 *  unlesbar klein. Der Report (#report) wird auf Papier gedruckt und behält die volle Breite. */
export const grafikBreite = (pc: number) =>
  schmal.current && !location.hash.startsWith('#report') ? Math.min(pc, Math.max(280, (innerWidth.current ?? 390) - 20)) : pc;
