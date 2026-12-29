// Schmaler Bildschirm (Handy): dieselbe Grenze wie in den @media-Regeln.
import { MediaQuery } from 'svelte/reactivity';
import { innerWidth } from 'svelte/reactivity/window';

export const HANDY = 'max-width: 700px';
export const schmal = new MediaQuery(HANDY);

/** Zeichenbreite einer Grafik: Am Handy so breit wie der Bildschirm gezeichnet statt verkleinert, sonst wird die Schrift
 *  unlesbar klein. Der Report (#report) wird auf Papier gedruckt und behält die volle Breite. */
export const grafikBreite = (pc: number) =>
  schmal.current && !location.hash.startsWith('#report') ? Math.min(pc, Math.max(280, (innerWidth.current ?? 390) - 20)) : pc;

/** Aktiven Knopf einer waagerecht rollenden Leiste ins Bild holen (nur die Leiste rollt, nicht die Seite) */
export function inSicht(el: HTMLElement, aktiv: boolean) {
  const holen = (a: boolean) => {
    const leiste = el.parentElement;
    if (a && leiste) requestAnimationFrame(() => (leiste.scrollLeft = el.offsetLeft - leiste.offsetLeft - (leiste.clientWidth - el.offsetWidth) / 2));
  };
  holen(aktiv);
  return { update: holen };
}

/** Platz für die Berichte der Auswertung am PC (setzt Games.svelte, solange sie zu sehen ist; 0 = Breite wie im Report) */
export const platz = $state({ b: 0 });
/** wie grafikBreite, nutzt am PC aber den ganzen Platz neben den Filtern (Leon 29.12.) */
export const berichtBreite = (pc: number) => (!schmal.current && platz.b > pc ? platz.b : grafikBreite(pc));
