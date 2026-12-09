// Eigene Rückfragen statt confirm()/prompt()/alert() (wie DIALOG_SKRIPT im alten Programm: dlgFrage, dlgEingabe, dlgMeldung).
// Knöpfe wie dort: Hauptknopf zuerst, dann ein dritter Knopf, rechts Abbrechen; Esc und Klick daneben = letzter Knopf.
export type Antwort = string | boolean | number | null;
export interface Knopf {
  label: string;
  value: Antwort;
}
export interface DialogState {
  kind: 'ask' | 'input' | 'message';
  text: string;
  value: string;
  buttons: Knopf[];
  /** Knopf, der den Fokus bekommt (Enter) */
  std: number;
  resolve: (v: Antwort) => void;
}

export const dialog = $state<{ cur: DialogState | null }>({ cur: null });

function open<T>(kind: DialogState['kind'], text: string, buttons: Knopf[], value = '', std = 0): Promise<T> {
  return new Promise((resolve) => {
    const alt = dialog.cur;
    if (alt) alt.resolve(alt.buttons[alt.buttons.length - 1].value);
    dialog.cur = { kind, text, value, buttons, std, resolve: resolve as (v: Antwort) => void };
  });
}

import { t } from './i18n.svelte';

/** Ja/Nein-Frage; true = Ja. Mit drittem Knopf: 2. vorsicht: Enter = Abbrechen. */
export function ask(text: string): Promise<boolean>;
export function ask(text: string, ja: string, nein?: string): Promise<boolean>;
export function ask(text: string, ja: string, nein: string | undefined, dritte: string, vorsicht?: boolean): Promise<boolean | 2>;
export function ask(text: string, ja: string, nein: string | undefined, dritte: undefined, vorsicht: boolean): Promise<boolean>;
export function ask(text: string, ja?: string, nein?: string, dritte?: string, vorsicht = false): Promise<boolean | 2> {
  const k: Knopf[] = [{ label: ja ?? t('dlg.yes'), value: true }];
  if (dritte) k.push({ label: dritte, value: 2 });
  k.push({ label: nein ?? t('dlg.cancel'), value: false });
  return open<boolean | 2>('ask', text, k, '', vorsicht ? k.length - 1 : 0);
}
/** Eingabe; null = abgebrochen. */
export const promptText = (text: string, value = '', ja = t('dlg.ok')) =>
  open<string | null>('input', text, [{ label: ja, value: true }, { label: t('dlg.cancel'), value: null }], value);
export const message = (text: string) => open<null>('message', text, [{ label: 'OK', value: null }]);

export function close(v: Antwort) {
  const c = dialog.cur;
  dialog.cur = null;
  c?.resolve(v);
}
