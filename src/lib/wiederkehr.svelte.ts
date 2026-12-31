// „Nichts mehr zu üben“ bleibt nicht stehen: Falsch Gelöstes kommt nach Minuten wieder, am nächsten Tag ist Neues fällig.
// Trainer und Taktik sahen danach erst beim Neuladen nach (Prüfung vom 31.12.).
import { untrack } from 'svelte';
import { istAktiv } from './ansicht.svelte';

const ALLE_MS = 5000;

/** Solange `leer()` gilt und die Ansicht zu sehen ist, läuft fn alle paar Sekunden, dazu bei jeder Rückkehr zur Ansicht.
 *  Muss beim Anlegen der Komponente aufgerufen werden. */
export function solangeLeer(leer: () => boolean, fn: () => void) {
  const aktiv = istAktiv();
  $effect(() => {
    if (!leer() || !aktiv()) return;
    const los = () => {
      if (document.visibilityState === 'visible') fn();
    };
    untrack(los);
    const id = setInterval(los, ALLE_MS);
    document.addEventListener('visibilitychange', los);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', los);
    };
  });
}
