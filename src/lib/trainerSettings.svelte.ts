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

export async function loadTrSettings() {
  const s = await get<typeof trSettings>('trainer-settings');
  if (s) Object.assign(trSettings, s);
}

export function saveTrSettings() {
  set('trainer-settings', $state.snapshot(trSettings));
}
