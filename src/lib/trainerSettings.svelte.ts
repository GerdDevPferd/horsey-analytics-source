import { get, set } from './db';
import { trEinst } from './trainer';

export const trSettings = $state({
  newPerDay: 20,
  rating: true, // Bewertung 1–4
  oneClick: false,
  commentMode: 'nachher' as 'nie' | 'nachher' | 'vorher' | 'falsch',
  files: [] as string[], // leer = alle
  // Leon 22.12.: neue Stellungen nach Häufigkeit in den Partien statt in der Reihenfolge der PGN
  haeufigZuerst: true,
  fromGames: true, // Partien zählen als Wiederholung
  ohneSelten: false, // Ohne seltene Stellungen (tr_ohne_selten)
  nurHaupt: false, // Nur Hauptzüge (★, erster eigener Zug) gelten als richtig (Leon 16.12.)
  // Leon 19.12. (Optionen › Trainer):
  fehlerMin: 1, // falsch gespielt → kommt nach so vielen Minuten wieder
  faktor: 1, // Wiederholungsabstände × Faktor (0,7 öfter … 1,5 seltener)
  vorspielen: 'normal' as 'aus' | 'schnell' | 'normal' | 'langsam',
  // Leon 21.12.: nach richtiger Antwort von selbst zur nächsten Stellung (Sekunden, 0 = aus)
  autoWeiter: 0,
  nameMode: 'nie' as 'nie' | 'vorher' | 'nachher' | 'falsch', // Eröffnungsname anzeigen
});

function uebertragen() {
  trEinst.fehlerSek = Math.max(0, Math.round((trSettings.fehlerMin ?? 1) * 60));
  trEinst.faktor = trSettings.faktor || 1;
}

/** Handy (schmal + Touch): ohne Tasten, Hinweise wie „(Leertaste)“ sind dort überflüssig */
export const istHandy = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 700px) and (pointer: coarse)').matches;

export async function loadTrSettings() {
  const s = await get<typeof trSettings>('trainer-settings');
  if (s) Object.assign(trSettings, s);
  // Leon 19.12.: auf dem Handy ohne Bewertung 1–4 als Standard (gilt nur, solange nichts gespeichert ist)
  else if (istHandy) trSettings.rating = false;
  uebertragen();
}

export function saveTrSettings() {
  uebertragen();
  set('trainer-settings', $state.snapshot(trSettings));
}
