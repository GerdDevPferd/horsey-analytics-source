// Neu laden, ohne laufende Prozesse abzubrechen (Leon 22.12.: Ein Generator-Lauf brach ab, weil die App sich selbst
// neu lud). Eine neue Fassung wird im Hintergrund geladen und wartet, bis nichts mehr läuft – auch in anderen Fenstern
// der App nicht, denn mit der Umstellung verschwinden die nachladbaren Teile der alten Fassung.
// Leon 27.12.: Auf dem iPhone lief eine zwei Tage alte Fassung. Die installierte App wird dort nur angehalten und
// fortgesetzt, nie neu geöffnet, und suchte darum nicht nach neuen Fassungen; lange Läufe hielten das Neuladen auf.
// Jetzt sucht sie bei jeder Rückkehr und stündlich, und solange ein Lauf bremst, geht es auf Knopfdruck sofort.
import { registerSW } from 'virtual:pwa-register';
import { prozesse, unfertigAufnehmen } from './prozesse.svelte';
import { drive } from './drive.svelte';
import { log } from './log.svelte';
import { schlaf } from './takt.svelte';

/** so lange ohne Eingabe, bevor eine neue Fassung ein sichtbares, schon benutztes Fenster neu lädt */
const RUHE = 5 * 60_000;
const SPERRE = 'horsey-lauf';

const FORTSETZEN = 'nach-neuladen-fortsetzen';
/** höchstens so oft nach einer neuen Fassung suchen */
const SUCHE = 10 * 60_000;

/** wartet: „Neu laden“ gedrückt; fassung: eine neue Fassung ist geladen und noch nicht gestartet */
export const neuladen = $state({ wartet: false, fassung: false });
export const beschaeftigt = () => prozesse.liste.some((p) => p.laeuft) || prozesse.wartend.length > 0;

/** neu laden, sobald kein Prozess mehr läuft oder wartet (Knopf „Neu laden“) */
export async function neuLadenWennFrei() {
  if (neuladen.wartet) return;
  neuladen.wartet = true;
  while (beschaeftigt() || drive.laeuft) await schlaf(500);
  location.reload();
}

let umstellen: (() => Promise<void>) | undefined;
let sofort = false;
/** neu laden, obwohl etwas läuft (Leon 27.12.); die Läufe machen danach von selbst weiter */
export async function sofortNeuLaden() {
  if (sofort) return;
  sofort = true;
  if (beschaeftigt()) sessionStorage.setItem(FORTSETZEN, '1');
  // ein angefangener Abgleich darf noch fertig werden, hält aber nicht ewig auf
  for (let i = 0; i < 20 && drive.laeuft; i++) await schlaf(500);
  if (neuladen.fassung) {
    void umstellen?.(); // lädt über onNeedReload neu, sobald die neue Fassung übernommen hat
    await schlaf(4000);
  }
  location.reload();
}
/** nach sofortNeuLaden: unterbrochene Läufe ohne Nachfrage wieder aufnehmen */
export function nachNeuladenFortsetzen() {
  if (!sessionStorage.getItem(FORTSETZEN)) return;
  sessionStorage.removeItem(FORTSETZEN);
  void unfertigAufnehmen();
}

let eingabe = 0;
const ungestoert = () => sofort || !beschaeftigt() && !drive.laeuft && (!eingabe || document.visibilityState === 'hidden' || Date.now() - eingabe > RUHE);
async function wennUngestoert(f: () => unknown) {
  while (!ungestoert()) await schlaf(2000);
  await f();
}

/** Solange hier etwas läuft, hält das Fenster eine geteilte Sperre; andere Fenster stellen dann nicht um. */
function laufSperre() {
  let frei: (() => void) | null = null;
  $effect.root(() => {
    $effect(() => {
      if (beschaeftigt()) {
        if (!frei) void navigator.locks?.request(SPERRE, { mode: 'shared' }, () => new Promise<void>((r) => (frei = r))).catch(() => {});
      } else {
        frei?.();
        frei = null;
      }
    });
  });
}
const alleFrei = async () => !navigator.locks || (await navigator.locks.request(SPERRE, { ifAvailable: true }, (l) => !!l));

export function fassungenBeobachten() {
  for (const art of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) addEventListener(art, () => (eingabe = Date.now()), { passive: true, capture: true });
  laufSperre();
  umstellen = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (neuladen.fassung) return; // eine noch neuere: der laufende Versuch startet sie gleich mit
      neuladen.fassung = true;
      log('Neue Fassung geladen, sie startet, sobald nichts mehr läuft');
      const versuch = (): Promise<void> => wennUngestoert(async () => (await alleFrei()) ? umstellen!() : schlaf(5000).then(versuch));
      void versuch();
    },
    onRegisteredSW(_url, r) {
      if (!r) return;
      let zuletzt = Date.now();
      const suchen = () => {
        if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - zuletzt < SUCHE) return;
        zuletzt = Date.now();
        r.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', suchen);
      setInterval(suchen, 3600_000);
    },
    // auch wenn ein anderes Fenster umgestellt hat
    onNeedReload: () => void wennUngestoert(() => location.reload()),
  });
}
