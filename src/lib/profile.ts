// Profile (Leons Liste 26, Entwurf 13.12. bestätigt): mehrere Spieler oder Zwecke in einer App.
// Jedes Profil hat eine eigene Browser-Datenbank (Partien, Trainer, Ordner, Lichess-Anmeldung …);
// das Standardprofil nutzt die bisherige Datenbank, damit nichts verloren geht.
// Design, Sprache, Tasten und Optionen gelten für alle Profile (GLOBAL in db.ts).
import { deleteDB } from 'idb';

export interface Profil {
  id: string;
  name: string;
}
interface Stand {
  aktiv: string;
  liste: Profil[];
}
export const STANDARD_ID = 'standard';
const LS = 'profile';

function lesen(): Stand {
  try {
    const s = JSON.parse(localStorage.getItem(LS) ?? 'null') as Stand | null;
    if (s?.liste?.length) return s;
  } catch { /* neu */ }
  return { aktiv: STANDARD_ID, liste: [{ id: STANDARD_ID, name: '' }] };
}
function schreiben(s: Stand) {
  localStorage.setItem(LS, JSON.stringify(s));
}

export const profile = (): Profil[] => lesen().liste;
/** Das Profil dieser Seite steht beim Laden fest. Sonst griffe ein noch laufender Vorgang (Abgleich, Partien-Check) beim
 *  Wechsel oder nach einem Wechsel in einem zweiten Fenster auf die Datenbank des anderen Profils zu (Leon 22.12.). */
const GELADEN = (() => {
  const s = lesen();
  return (s.liste.find((p) => p.id === s.aktiv) ?? s.liste[0]).id;
})();
export const aktivesProfil = (): Profil => lesen().liste.find((p) => p.id === GELADEN) ?? { id: GELADEN, name: '' };
/** Name der Browser-Datenbank eines Profils */
export const dbName = (id: string) => (id === STANDARD_ID ? 'horsey-analytics' : 'horsey-analytics-p-' + id);

export function profilAnlegen(name: string): Profil {
  const s = lesen();
  const p = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name.trim() };
  s.liste.push(p);
  schreiben(s);
  return p;
}
export function profilUmbenennen(id: string, name: string) {
  const s = lesen();
  const p = s.liste.find((x) => x.id === id);
  if (p) p.name = name.trim();
  schreiben(s);
}
export async function profilLoeschen(id: string) {
  if (id === STANDARD_ID) return;
  const s = lesen();
  s.liste = s.liste.filter((p) => p.id !== id);
  const offen = GELADEN === id;
  if (s.aktiv === id) s.aktiv = STANDARD_ID;
  schreiben(s);
  // Die Datenbank des aktiven Profils ist noch offen, das Löschen würde ewig warten: beim nächsten Start nachholen
  if (offen) localStorage.setItem(LS_WEG, JSON.stringify([...wegListe(), id]));
  else await deleteDB(dbName(id));
}
const LS_WEG = 'profile-weg';
const wegListe = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(LS_WEG) ?? '[]') as string[];
  } catch {
    return [];
  }
};
/** beim Start: Datenbanken gelöschter Profile wirklich entfernen */
export async function profileAufraeumen() {
  const weg = wegListe().filter((id) => id !== aktivesProfil().id && id !== STANDARD_ID);
  for (const id of weg) await deleteDB(dbName(id));
  if (weg.length) localStorage.removeItem(LS_WEG);
}
/** Wechselt das Profil; die App lädt danach neu */
export function profilWechseln(id: string) {
  const s = lesen();
  if (!s.liste.some((p) => p.id === id)) return;
  s.aktiv = id;
  schreiben(s);
  location.hash = '#start';
  location.reload();
}
/** Profil mit fester Kennung anlegen (falls nötig) und aktiv setzen; neu laden muss der Aufrufer (Beispiel) */
export function profilMitId(id: string, name: string) {
  const s = lesen();
  const p = s.liste.find((x) => x.id === id);
  if (p) p.name = name;
  else s.liste.push({ id, name });
  s.aktiv = id;
  schreiben(s);
}
/** Profil aus der Liste nehmen, ohne die Datenbank zu löschen (die ist noch offen); danach gilt `dann` */
export function profilAbmelden(id: string, dann: string) {
  const s = lesen();
  s.liste = s.liste.filter((p) => p.id !== id);
  if (s.aktiv === id) s.aktiv = s.liste.some((p) => p.id === dann) ? dann : STANDARD_ID;
  schreiben(s);
}
