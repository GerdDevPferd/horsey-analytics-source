// Reiter bleiben bis zum Neustart erhalten (Leon 13.12.): App hält Trainer, Repertoire, Partien und Analyse
// nach dem ersten Besuch versteckt im Speicher, statt sie beim Wechsel abzubauen. Dadurch hören versteckte
// Ansichten weiter auf Tasten – jede Ansicht fragt deshalb istAktiv(), bevor sie auf eine Taste reagiert.
import { getContext, setContext, untrack } from 'svelte';

const KEY = Symbol('ansicht-aktiv');

/** Im Wrapper: diese Ansicht (und alles darin) ist gerade sichtbar, wenn f() true liefert. */
export function setzeAktiv(f: () => boolean) {
  const eltern = getContext<(() => boolean) | undefined>(KEY);
  setContext(KEY, eltern ? () => eltern() && f() : f);
}

/** Ist die Ansicht, in der diese Komponente steckt, gerade sichtbar? Außerhalb eines Wrappers immer true. */
export function istAktiv(): () => boolean {
  return getContext<(() => boolean) | undefined>(KEY) ?? (() => true);
}

/** fn läuft, wenn die Ansicht nach dem Verstecken wieder sichtbar wird (nicht beim ersten Anzeigen);
 *  weg (optional), wenn sie versteckt wird. Muss beim Anlegen der Komponente aufgerufen werden. */
export function beiWechsel(an: () => void, weg?: () => void) {
  const aktiv = istAktiv();
  let vorher = untrack(aktiv);
  $effect(() => {
    const jetzt = aktiv();
    if (jetzt === vorher) return;
    vorher = jetzt;
    untrack(() => (jetzt ? an() : weg?.()));
  });
}
