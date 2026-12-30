// Persönliche Bitte um Feedback (Leon 30.12.): eine Nachricht von Leon mit Textfeld, erst wenn jemand die App wirklich
// benutzt hat, nur auf der Startseite und höchstens zweimal. Hier die Zählung und die Entscheidung, Anzeige: FeedbackBitte.svelte.
export interface Stand {
  /** Sekunden, in denen die App offen war und bedient wurde */
  s: number;
  /** Zahl der Nutzungstage und der letzte davon */
  tage: number;
  tag: string;
  /** so oft gezeigt, zuletzt um */
  n: number;
  zuletzt: number;
  /** beantwortet oder abgelehnt */
  aus: boolean;
}

export const TAKT = 15; // Sekunden je Messung
export const GENUG = 20 * 60; // Sekunden insgesamt …
export const TAGE = 3; // … oder dieser Nutzungstag,
export const MINDEST = 3 * 60; // aber nie nach nur zwei Minuten: der Text sagt ja, dass man sie länger benutzt
export const PAUSE = 7 * 86_400_000;
export const HOECHSTENS = 2;

export const leer = (): Stand => ({ s: 0, tage: 0, tag: '', n: 0, zuletzt: 0, aus: false });

/** Ein Takt aktiver Nutzung mehr */
export function zaehlen(x: Stand, tag: string): Stand {
  return { ...x, s: x.s + TAKT, tage: x.tag === tag ? x.tage : x.tage + 1, tag };
}

export function faellig(x: Stand, jetzt: number): boolean {
  if (x.aus || x.n >= HOECHSTENS || (x.n > 0 && jetzt - x.zuletzt < PAUSE)) return false;
  return x.s >= GENUG || (x.tage >= TAGE && x.s >= MINDEST);
}

// ------------------------------------------------------------ Speicher (je Browser, für alle Profile)
const LS = 'feedback-bitte';
export function lesen(): Stand {
  try {
    const x = JSON.parse(localStorage.getItem(LS) ?? 'null') as Stand | null;
    if (x) return { ...leer(), ...x };
    // wer die App schon länger nutzt, fängt nicht bei null an (installieren.svelte.ts zählt bis zu drei Tage, auch heute)
    const alt = JSON.parse(localStorage.getItem('tage-benutzt') ?? '[]') as string[];
    return { ...leer(), tage: alt.length, tag: alt.at(-1) ?? '' };
  } catch {
    return { ...leer(), aus: true }; // ohne Speicher käme sie immer wieder
  }
}
export function schreiben(x: Stand) {
  try {
    localStorage.setItem(LS, JSON.stringify(x));
  } catch { /* egal */ }
}
/** Nie wieder zeigen; der Eintrag in der Datenbank geht beim Abgleich auf die anderen Geräte mit */
export const DB_AUS = 'feedback-bitte-aus';
export async function abschalten() {
  schreiben({ ...lesen(), aus: true });
  const { set } = await import('./db');
  await set(DB_AUS, Date.now()).catch(() => {});
}
