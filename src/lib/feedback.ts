// Feedback und Fehlerberichte an Leon (Leon 15.12.; 24.12.: Formular): direkt aus der App über functions/api/feedback.ts,
// ersatzweise per E-Mail-Programm (mailto) oder zum Kopieren.
// Die Adresse steht in feedbackConfig.ts.
import { protokoll } from './log.svelte';
import { FEEDBACK_MAIL } from './feedbackConfig';
import { abschalten } from './feedbackBitte';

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

/** Kann die App selbst senden? (nein: ohne Netz, im Entwicklungsserver oder ohne Schlüssel bei Cloudflare) */
export async function sendenMoeglich(): Promise<boolean> {
  try {
    const r = await fetch('/api/feedback', { signal: AbortSignal.timeout(8000) });
    return (await r.json()).bereit === true;
  } catch {
    return false;
  }
}

/** Schickt das Formular ab; '' = angekommen, sonst der Grund */
export async function senden(b: { text: string; mail: string; info: string; log: string; falle: string }): Promise<string> {
  try {
    const r = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(b),
      signal: AbortSignal.timeout(20000),
    });
    const j = await r.json();
    if (!r.ok || j.ok !== true) return j.error || 'versand';
    void abschalten(); // wer geschrieben hat, wird nicht mehr darum gebeten
    return '';
  } catch {
    return 'versand';
  }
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
