// Das Menü ⚙︎ oben rechts (Leon 24.12.: „überall dasselbe ⚙︎“). Jede Ansicht meldet hier an, was sie außer der
// Hauptsache kann: benannte Einträge (punkte) oder Einstellungen (inhalt). Gezeigt werden sie von AnsichtMenue.svelte,
// durchsucht von Suche.svelte (Strg+K). Angemeldet wird meist über NavKachel, <Menu oben> oder <Mehr>.
import { onMount, type Snippet } from 'svelte';
import { istAktiv } from './ansicht.svelte';

export interface Punkt {
  icon: string;
  text: string;
  titel?: string;
  /** Aktion aus tasten.svelte.ts: ihr Kürzel steht rechts daneben */
  taste?: string;
  aus?: boolean;
  tun: () => void;
}
export interface Abschnitt {
  titel: () => string;
  /** Reihenfolge im Menü: kleine Zahlen oben */
  ord: number;
  punkte?: () => Punkt[];
  inhalt?: Snippet;
}

export const menue = $state({ offen: false, suche: false });
let alle = $state.raw<(Abschnitt & { aktiv: () => boolean })[]>([]);

/** Beim Anlegen der Komponente aufrufen; der Abschnitt gilt, solange sie besteht und ihre Ansicht zu sehen ist. */
export function anmelden(a: Abschnitt) {
  const neu = { ...a, aktiv: istAktiv() };
  onMount(() => {
    alle = [...alle, neu];
    return () => {
      alle = alle.filter((x) => x !== neu);
    };
  });
}

export const abschnitte = () => alle.filter((x) => x.aktiv()).sort((a, b) => a.ord - b.ord);
