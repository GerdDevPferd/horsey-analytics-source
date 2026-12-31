// Anwendungsprofile (Leon 14.12., ersetzt Einfach | Voll vom 13.12.):
// „Einfach“ ist die Basis und immer da – Startseite, Analysebrett mit Stockfish und Datenbank, Repertoire-Editor,
// Trainer › Eröffnungen/Endspiele/Spielen, Partien (Abweichungen vom Repertoire).
// Darauf lassen sich beliebig viele Profile setzen; „Alles“ zeigt jede Funktion.
// Neue Nutzer starten mit der Basis, wer die App schon benutzt (früher „Voll“), behält „Alles“.
import { einstiegRest } from './einstiegRest';
import { istLinie } from './stellungsLink';

const KEY = 'ansicht-profile';
const ALT = 'ansicht-modus';

export type Profil = 'eroeffnungen' | 'lernen' | 'vorbereiten' | 'alles';
export const PROFILE: Profil[] = ['eroeffnungen', 'lernen', 'vorbereiten', 'alles'];

/** ganz neuer Nutzer (noch nichts im Browser gespeichert) – dann kommt der Willkommens-Ablauf */
export const ersterStart = (() => {
  try {
    return localStorage.length === 0;
  } catch {
    return false;
  }
})();
/** Willkommens-Ablauf offen (auch von Hand aus den Optionen). Wer über eine geteilte Stellung kommt, sieht zuerst diese;
 *  die Startseite bietet den Einstieg danach weiter an (Leon 29.12.). */
export const willkommen = $state({ offen: !!einstiegRest?.willkommen || (ersterStart && !istLinie(globalThis.location?.hash ?? '') && !(() => { try { return localStorage.getItem('willkommen'); } catch { return '1'; } })()) });

/** Am ersten Tag bleibt alles still, was noch niemandem etwas sagt (Leon 30.12.) */
export const ersterTag = (): boolean => {
  if (willkommen.offen) return true;
  try {
    return Date.now() - (Number(localStorage.getItem('willkommen')) || 0) < 86_400_000;
  } catch {
    return false;
  }
};

function start(): Profil[] {
  try {
    const v = localStorage.getItem(KEY);
    if (v) return (JSON.parse(v) as Profil[]).filter((p) => PROFILE.includes(p));
    const alt = localStorage.getItem(ALT);
    const neu = localStorage.length === 0;
    const p: Profil[] = alt ? (alt === 'einfach' ? [] : ['alles']) : neu ? [] : ['alles'];
    localStorage.setItem(KEY, JSON.stringify(p));
    return p;
  } catch {
    return ['alles'];
  }
}

class Modus {
  profile = $state<Profil[]>(start());
  /** nur die Basis (kein Profil gewählt) */
  get einfach() {
    return this.profile.length === 0;
  }
}
export const modus = new Modus();

/** Gehört eine Funktion zu einem der gewählten Profile? („Alles“ zeigt immer alles) */
export function hat(...p: Profil[]): boolean {
  return modus.profile.includes('alles') || p.some((x) => modus.profile.includes(x));
}

function speichern() {
  try {
    localStorage.setItem(KEY, JSON.stringify(modus.profile));
    localStorage.setItem(ALT, modus.einfach ? 'einfach' : 'voll');
  } catch { /* egal */ }
}

export function setProfil(p: Profil, an: boolean) {
  // „Alles“ und die Einzelprofile schließen sich aus (Leon 15.12.)
  let neu = an ? [...new Set([...modus.profile, p])] : modus.profile.filter((x) => x !== p);
  if (an) neu = p === 'alles' ? ['alles'] : neu.filter((x) => x !== 'alles');
  modus.profile = PROFILE.filter((x) => neu.includes(x));
  speichern();
}

export function setProfile(l: Profil[]) {
  modus.profile = PROFILE.filter((x) => l.includes(x));
  speichern();
}
