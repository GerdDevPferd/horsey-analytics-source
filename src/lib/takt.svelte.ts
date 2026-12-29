// Pausen und Bildschirm für lange Läufe (Leon 22.12.: „Der Prozess scheint anzuhalten, schon wenn der Bildschirm ausgeht“).
// 1. Ist das Fenster verdeckt oder minimiert, bremsen Chrome und Edge setTimeout der Seite bis auf einmal je Minute.
//    Zeitgeber in einem Worker sind davon nicht betroffen, darum wartet schlaf() dort.
// 2. Viele Windows-Laptops (Modern Standby) halten Programme an, sobald der Bildschirm ausgeht. Dagegen hilft nur,
//    den Bildschirm anzulassen, solange etwas läuft (Screen Wake Lock); das geht, solange die App sichtbar ist.
import { prozesse } from './prozesse.svelte';

let uhr: Worker | null | undefined;
let naechste = 1;
const offen = new Map<number, () => void>();

function wecker(): Worker | null {
  if (uhr !== undefined) return uhr;
  try {
    const quelle = 'onmessage=(e)=>setTimeout(()=>postMessage(e.data[0]),e.data[1])';
    const url = URL.createObjectURL(new Blob([quelle], { type: 'text/javascript' }));
    uhr = new Worker(url);
    URL.revokeObjectURL(url);
    uhr.onmessage = (e: MessageEvent<number>) => {
      offen.get(e.data)?.();
      offen.delete(e.data);
    };
    uhr.onerror = () => {
      // Worker gesperrt: ab jetzt normale Zeitgeber, Wartende sofort weiterlassen
      uhr = null;
      for (const f of offen.values()) f();
      offen.clear();
    };
  } catch {
    uhr = null;
  }
  return uhr;
}

/** wartet ms Millisekunden, auch wenn das Fenster im Hintergrund ist */
export function schlaf(ms: number): Promise<void> {
  const w = wecker();
  if (!w) return new Promise((r) => setTimeout(r, ms));
  return new Promise((r) => {
    const id = naechste++;
    offen.set(id, r);
    w.postMessage([id, ms]);
    // iOS beendet Worker im Hintergrund mitunter ganz: dann weckt der Zeitgeber der Seite
    setTimeout(() => {
      offen.get(id)?.();
      offen.delete(id);
    }, ms + 1000);
  });
}

const LS = 'bildschirm-an';
export const kannBildschirm = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
export const bildschirm = $state({ an: lesen() });
function lesen(): boolean {
  try {
    return localStorage.getItem(LS) !== '0';
  } catch {
    return true;
  }
}
export function bildschirmSetzen(an: boolean) {
  bildschirm.an = an;
  try {
    localStorage.setItem(LS, an ? '1' : '0');
  } catch { /* gilt dann nur bis zum Schließen */ }
}

let sperre: WakeLockSentinel | null = null;
let holt = false;
async function abgleichen(soll: boolean) {
  if (!soll) {
    const s = sperre;
    sperre = null;
    await s?.release().catch(() => {});
    return;
  }
  if (sperre || holt || document.visibilityState !== 'visible') return;
  holt = true;
  try {
    const s = await navigator.wakeLock.request('screen');
    s.addEventListener('release', () => {
      if (sperre === s) sperre = null;
    });
    sperre = s;
  } catch {
    /* z. B. Energiesparmodus: dann geht der Bildschirm eben aus */
  } finally {
    holt = false;
  }
  if (!noetig()) await abgleichen(false);
}
const noetig = () => bildschirm.an && prozesse.liste.some((p) => p.laeuft);

/** einmal beim Start: Bildschirm anlassen, solange ein Prozess läuft */
export function bildschirmWache() {
  if (!kannBildschirm) return;
  $effect.root(() => {
    $effect(() => void abgleichen(noetig()));
  });
  // Beim Verstecken gibt der Browser die Sperre frei; beim Zurückkommen neu holen
  document.addEventListener('visibilitychange', () => void abgleichen(noetig()));
}
