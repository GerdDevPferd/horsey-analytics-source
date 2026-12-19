// Feedback und Fehlerberichte an Leon (Leon 15.12.): ohne Server, per E-Mail-Programm (mailto) oder zum Kopieren.
// Die Adresse steht in feedbackConfig.ts.
import { protokoll } from './log.svelte';
import { FEEDBACK_MAIL } from './feedbackConfig';

declare const __BUILD__: string;
export const STAND = typeof __BUILD__ === 'string' ? __BUILD__ : '';
export { FEEDBACK_MAIL };

export const ARTEN = ['fehler', 'kritik', 'lob', 'vorschlag', 'funktion', 'nutzung'] as const;
export type Art = (typeof ARTEN)[number];

/** Angaben zum Gerät, die mitgehen (keine Daten aus dem Repertoire, keine Namen) */
export function geraet(sprache: string): string {
  const installiert = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches;
  return [
    `Horsey Analytics ${STAND}`,
    navigator.userAgent,
    `${innerWidth}×${innerHeight} · ${installiert ? 'installiert' : 'Browser'} · ${sprache}`,
  ].join('\n');
}

/** Protokoll ohne Zeilen, die Zugangsdaten enthalten könnten */
export function protokollSauber(): string {
  return protokoll.text
    .split('\n')
    .filter((z) => !/token|authorization|bearer/i.test(z))
    .join('\n');
}

/** Ganzer Text (zum Kopieren) */
export function volltext(kopf: string, text: string, info: string, mitLog: boolean): string {
  return `${kopf ? kopf + '\n\n' : ''}${text.trim()}\n\n---\n${info}${mitLog ? '\n\n--- Protokoll ---\n' + protokollSauber() : ''}\n`;
}

/** mailto-Link; lange Protokolle passen nicht in eine Adresse, dann nur ihr Ende */
export function mailLink(betreff: string, kopf: string, text: string, info: string, mitLog: boolean, gekuerzt: string): string {
  if (!FEEDBACK_MAIL) return '';
  const MAX = 1800; // Zeichen im Text, damit Mailprogramme den Link noch annehmen
  let body = `${kopf ? kopf + '\n\n' : ''}${text.trim()}\n\n---\n${info}`;
  if (mitLog) {
    const rest = MAX - body.length - 60;
    const log = protokollSauber();
    if (rest > 200) body += `\n\n--- Protokoll${log.length > rest ? ' (' + gekuerzt + ')' : ''} ---\n` + (log.length > rest ? log.slice(-rest) : log);
  }
  return `mailto:${FEEDBACK_MAIL}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(body)}`;
}
