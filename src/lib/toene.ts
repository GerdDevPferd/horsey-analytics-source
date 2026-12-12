// Zugtöne (Idee aus En Croissant). Freie Lichess-Sätze von Enigmahack (AGPLv3+, public/licenses/lichess-sounds.txt);
// der Lichess-Standardsatz ist nicht frei und deshalb nicht dabei.
import { opt } from './options.svelte';

export const TON_SAETZE = ['aus', 'sfx', 'nes', 'piano', 'futuristic'] as const;
export type TonArt = 'Move' | 'Capture' | 'Check';

const cache = new Map<string, HTMLAudioElement>();
let zuletzt = 0;

/** Ton abspielen; satz/lautstaerke nur für die Vorschau in den Optionen */
export function ton(art: TonArt, satz = opt.ton_satz, lautstaerke = opt.ton_lautstaerke) {
  if (!satz || satz === 'aus' || lautstaerke <= 0) return;
  const jetzt = performance.now();
  if (jetzt - zuletzt < 40) return; // mehrere Bretter / schnelles Blättern: nicht stapeln
  zuletzt = jetzt;
  const url = `${import.meta.env.BASE_URL}sound/${satz}/${art}.mp3`;
  let a = cache.get(url);
  if (!a) {
    a = new Audio(url);
    a.preload = 'auto';
    cache.set(url, a);
  }
  a.volume = Math.max(0, Math.min(1, lautstaerke / 100));
  a.currentTime = 0;
  a.play().catch(() => {});
}
