// Neu laden, ohne laufende Prozesse abzubrechen (Leon 22.12.: Ein Generator-Lauf brach ab, weil die App sich selbst
// neu lud). Eine neue Fassung wird im Hintergrund geladen und wartet, bis nichts mehr läuft – auch in anderen Fenstern
// der App nicht, denn mit der Umstellung verschwinden die nachladbaren Teile der alten Fassung.
import { registerSW } from 'virtual:pwa-register';
import { prozesse } from './prozesse.svelte';
import { drive } from './drive.svelte';
import { log } from './log.svelte';
import { schlaf } from './takt.svelte';

/** so lange ohne Eingabe, bevor eine neue Fassung ein sichtbares, schon benutztes Fenster neu lädt */
const RUHE = 5 * 60_000;
const SPERRE = 'horsey-lauf';

export const neuladen = $state({ wartet: false });
export const beschaeftigt = () => prozesse.liste.some((p) => p.laeuft) || prozesse.wartend.length > 0;

/** neu laden, sobald kein Prozess mehr läuft oder wartet (Knopf „Neu laden“) */
export async function neuLadenWennFrei() {
  if (neuladen.wartet) return;
  neuladen.wartet = true;
  while (beschaeftigt() || drive.laeuft) await schlaf(500);
  location.reload();
}

let eingabe = 0;
const ungestoert = () => !beschaeftigt() && !drive.laeuft && (!eingabe || document.visibilityState === 'hidden' || Date.now() - eingabe > RUHE);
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
  const umstellen = registerSW({
    immediate: true,
    onNeedRefresh() {
      log('Neue Fassung geladen, sie startet, sobald nichts mehr läuft');
      const versuch = (): Promise<void> => wennUngestoert(async () => (await alleFrei()) ? umstellen() : schlaf(5000).then(versuch));
      void versuch();
    },
    // auch wenn ein anderes Fenster umgestellt hat
    onNeedReload: () => void wennUngestoert(() => location.reload()),
  });
}
