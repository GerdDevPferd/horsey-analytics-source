// Einfach | Voll (Leon 13.12.): Einsteiger sehen nur den Kern – Startseite, Editor, Eröffnungs-Trainer, Spielen,
// Partien (Abweichungen vom Repertoire) und das Analysebrett mit Stockfish. Alles andere bleibt in „Voll“.
// Neue Nutzer (noch nichts gespeichert) starten mit Einfach, wer die App schon benutzt, behält Voll.
const KEY = 'ansicht-modus';

function start(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (v) return v === 'einfach';
    const neu = localStorage.length === 0;
    localStorage.setItem(KEY, neu ? 'einfach' : 'voll');
    return neu;
  } catch {
    return false;
  }
}

export const modus = $state({ einfach: start() });

export function setEinfach(v: boolean) {
  modus.einfach = v;
  try {
    localStorage.setItem(KEY, v ? 'einfach' : 'voll');
  } catch { /* egal */ }
}
