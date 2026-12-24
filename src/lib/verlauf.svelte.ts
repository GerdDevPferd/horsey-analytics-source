// Zurück/Vor zwischen Reitern und Unterreitern (wie im Browser; Alt+← / Alt+→ und Pfeile oben links).
// Jeder Reiterwechsel legt einen Verlaufseintrag an (pushState); zurück/vor löst hashchange aus,
// auf das App und Unterreiter schon hören. Die Stelle im Verlauf steht in history.state.hv.
import { url } from './adressen';

const KEY = 'verlauf-max';

function stelle(): number {
  const s = history.state as { hv?: number } | null;
  return typeof s?.hv === 'number' ? s.hv : 0;
}

export const verlauf = $state({ pos: 0, max: 0 });

function lies() {
  verlauf.pos = stelle();
  verlauf.max = Math.max(verlauf.pos, +(sessionStorage.getItem(KEY) ?? 0));
}

/** alte deutsche Adresse (Lesezeichen, geteilter Link) in der Adresszeile durch die englische ersetzen */
function aufEnglisch() {
  const neu = url(location.hash);
  if (neu !== location.hash) history.replaceState(history.state, '', neu);
}

if (typeof window !== 'undefined') {
  aufEnglisch();
  if (stelle() === 0 && history.state?.hv === undefined) history.replaceState({ ...(history.state ?? {}), hv: 0 }, '');
  lies();
  window.addEventListener('popstate', lies);
  // Leon 20.12.: Alt+← ging nicht immer zurück. Wechsel über location.hash = … (Links, Startseite) legen einen
  // Eintrag OHNE Stelle an – dann stimmte die Zählung nicht mehr. Solche Einträge bekommen hier ihre Stelle.
  window.addEventListener('hashchange', () => {
    aufEnglisch();
    if (typeof (history.state as { hv?: number } | null)?.hv === 'number') return lies();
    const hv = verlauf.pos + 1;
    history.replaceState({ ...((history.state as object | null) ?? {}), hv }, '');
    sessionStorage.setItem(KEY, String(hv));
    verlauf.pos = hv;
    verlauf.max = hv;
  });
}

/** Neuer Verlaufseintrag für einen Reiterwechsel (nichts, wenn der Hash schon stimmt). */
export function schritt(ziel: string) {
  const hash = url(ziel);
  if (location.hash === hash) return;
  const hv = stelle() + 1;
  history.pushState({ hv }, '', hash);
  sessionStorage.setItem(KEY, String(hv));
  verlauf.pos = hv;
  verlauf.max = hv;
}

export const zurueck = () => verlauf.pos > 0 && history.back();
export const vor = () => verlauf.pos < verlauf.max && history.forward();
