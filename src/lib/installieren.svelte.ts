// Als App installieren: Chrome und Edge bieten es über ein Ereignis an, das nur einmal kurz nach dem Laden kommt.
// Deshalb hört dieses Modul von Anfang an zu (main.ts); Startseite und Optionen zeigen den Knopf.
type Angebot = Event & { prompt: () => Promise<void> };
export const inst = $state<{ event: Angebot | null }>({ event: null });
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  inst.event = e as Angebot;
});
export async function installieren() {
  await inst.event?.prompt();
  inst.event = null;
}
export const installiert = matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches;
const ua = navigator.userAgent;
export const browser: 'ios' | 'firefox' | 'safari' | 'android' | 'chromium' =
  /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
    ? 'ios'
    : /Firefox\//.test(ua)
      ? 'firefox'
      : /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)
        ? 'safari'
        : /Android/.test(ua)
          ? 'android'
          : 'chromium';

/** Erst anbieten, wenn jemand die App an drei verschiedenen Tagen benutzt hat (Leon 22.12.: nicht gleich am Anfang) */
const LS_TAGE = 'tage-benutzt';
const LS_NEIN = 'install-nein';
export const hinweisZeigen = (() => {
  try {
    if (installiert || browser === 'firefox' || localStorage.getItem(LS_NEIN)) return false;
    const heute = new Date().toDateString();
    const tage = JSON.parse(localStorage.getItem(LS_TAGE) ?? '[]') as string[];
    // ganz am Anfang nichts speichern: ein leerer Speicher zeigt der App, dass jemand neu ist (modus.svelte.ts)
    if (!tage.includes(heute) && localStorage.getItem('willkommen')) localStorage.setItem(LS_TAGE, JSON.stringify([...tage, heute].slice(-3)));
    return new Set([...tage, heute]).size >= 3;
  } catch {
    return false;
  }
})();
export function hinweisWeg() {
  try {
    localStorage.setItem(LS_NEIN, '1');
  } catch { /* egal */ }
}
