// Eigene Rückfragen statt confirm()/prompt()/alert() (wie DIALOG_SKRIPT im alten Programm: dlgFrage, dlgEingabe, dlgMeldung).
export interface DialogState {
  kind: 'ask' | 'input' | 'message';
  text: string;
  value: string;
  resolve: (v: string | boolean | null) => void;
}

export const dialog = $state<{ cur: DialogState | null }>({ cur: null });

function open<T>(kind: DialogState['kind'], text: string, value = ''): Promise<T> {
  return new Promise((resolve) => {
    dialog.cur?.resolve(kind === 'ask' ? false : null);
    dialog.cur = { kind, text, value, resolve: resolve as (v: string | boolean | null) => void };
  });
}

/** Ja/Nein-Frage; true = Ja. */
export const ask = (text: string) => open<boolean>('ask', text);
/** Eingabe; null = abgebrochen. */
export const promptText = (text: string, value = '') => open<string | null>('input', text, value);
export const message = (text: string) => open<null>('message', text);

export function close(v: string | boolean | null) {
  const c = dialog.cur;
  dialog.cur = null;
  c?.resolve(v);
}
