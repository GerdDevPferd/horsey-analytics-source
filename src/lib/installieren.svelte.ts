// Als App installieren: Chrome und Edge bieten es über ein Ereignis an, das nur einmal kurz nach dem Laden kommt.
// Deshalb hört dieses Modul von Anfang an zu (main.ts).
// Leon 30.12.: iPhone/iPad gleich im Willkommen, bevor Daten eingegeben sind (Safari und die App auf dem Home-Bildschirm
// speichern getrennt); sonst ein Hinweis auf der Startseite nach dem ersten Erfolg; dazu ein fester Eintrag in der
// Leiste, solange die Seite nicht als installierte App läuft.
type Angebot = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };
const alsApp = matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)');
export const inst = $state<{ event: Angebot | null; laeuft: boolean; hilfe: boolean }>({
  event: null,
  /** läuft als installierte App oder wurde gerade installiert */
  laeuft: alsApp.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
  /** Anleitung offen (InstallDialog.svelte) */
  hilfe: false,
});
// Chrome macht aus dem Tab beim Installieren gleich das App-Fenster, ohne neu zu laden
alsApp.addEventListener('change', (e) => e.matches && (inst.laeuft = true));
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  inst.event = e as Angebot;
});
window.addEventListener('appinstalled', () => {
  inst.event = null;
  inst.laeuft = true;
});
/** Fenster des Browsers öffnen, sonst die Anleitung */
export async function installieren() {
  const e = inst.event;
  if (!e) return void (inst.hilfe = true);
  inst.event = null;
  await e.prompt();
  if ((await e.userChoice)?.outcome === 'dismissed') hinweisWeg();
}

const ua = navigator.userAgent;
export const browser: 'ios' | 'firefox' | 'safari' | 'android' | 'chromium' =
  /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
    ? 'ios'
    : /Android/.test(ua)
      ? 'android'
      : /Firefox\//.test(ua)
        ? 'firefox'
        : /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)
          ? 'safari'
          : 'chromium';
/** Safari und die installierte App teilen keine Daten (WebKit-Fehler 181849, Apple-Support 104996) */
export const getrennt = browser === 'ios' || browser === 'safari';

const LS_TAGE = 'tage-benutzt';
const LS_NEIN = 'install-nein';
const LS_ERFOLG = 'erster-erfolg';
const LS_GEZEIGT = 'install-gezeigt';
const lies = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const schreib = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch { /* egal */ }
};
const heute = () => new Date().toDateString();
const tage = (k: string): string[] => {
  try {
    return JSON.parse(lies(k) ?? '[]');
  } catch {
    return [];
  }
};
// Wer die App schon länger benutzt, hatte seinen ersten Erfolg vor dieser Fassung.
// Ganz am Anfang nichts speichern: ein leerer Speicher zeigt der App, dass jemand neu ist (modus.svelte.ts)
if (lies('willkommen') && !tage(LS_TAGE).includes(heute())) schreib(LS_TAGE, JSON.stringify([...tage(LS_TAGE), heute()].slice(-3)));

const stand = $state({
  nein: !!lies(LS_NEIN),
  erfolg: !!lies(LS_ERFOLG) || tage(LS_TAGE).length >= 3,
  /** an drei verschiedenen Tagen gezeigt: dann nur noch der Eintrag in der Leiste */
  genug: tage(LS_GEZEIGT).filter((x) => x !== heute()).length >= 3,
});
/** Darf der Hinweis auf der Startseite stehen? Andere Hinweise warten so lange. */
export const installHinweis = (): boolean =>
  !inst.laeuft &&
  !stand.nein &&
  !stand.genug &&
  // Chrome und Edge ohne Angebot: meist schon installiert, dann nicht noch einmal anbieten
  (browser === 'ios' ? true : browser === 'safari' ? stand.erfolg : browser === 'firefox' ? false : stand.erfolg && !!inst.event);
export function hinweisGezeigt() {
  const l = tage(LS_GEZEIGT);
  if (!l.includes(heute())) schreib(LS_GEZEIGT, JSON.stringify([...l, heute()]));
}
export function hinweisWeg() {
  stand.nein = true;
  schreib(LS_NEIN, '1');
}
/** erste Übung oder erstes Ergebnis aus eigenen Partien */
export function erfolgMerken() {
  if (stand.erfolg) return;
  stand.erfolg = true;
  schreib(LS_ERFOLG, String(Date.now()));
}
export const erfolgDa = () => stand.erfolg;
