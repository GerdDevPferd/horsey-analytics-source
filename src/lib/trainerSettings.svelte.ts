import { get, set } from './db';

export const trSettings = $state({
  newPerDay: 20,
  rating: true, // Bewertung 1–4
  oneClick: false,
  commentMode: 'nachher' as 'nachher' | 'vorher' | 'falsch',
  files: [] as string[], // leer = alle
  fromGames: true, // Partien zählen als Wiederholung
  ohneSelten: false, // Ohne seltene Stellungen (tr_ohne_selten)
  nurHaupt: false, // Nur Hauptzüge (★, erster eigener Zug) gelten als richtig (Leon 16.12.)
});

/** Handy (schmal + Touch): ohne Tasten, Hinweise wie „(Leertaste)“ sind dort überflüssig */
export const istHandy = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 700px) and (pointer: coarse)').matches;

export async function loadTrSettings() {
  const s = await get<typeof trSettings>('trainer-settings');
  if (s) Object.assign(trSettings, s);
  // Leon 19.12.: auf dem Handy ohne Bewertung 1–4 als Standard (gilt nur, solange nichts gespeichert ist)
  else if (istHandy) trSettings.rating = false;
}

export function saveTrSettings() {
  set('trainer-settings', $state.snapshot(trSettings));
}
