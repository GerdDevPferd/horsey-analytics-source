// Gemeinsames Speichern von Review, „Partie durcharbeiten“ und Trainer.
import { untrack } from 'svelte';
import { ensureLoaded, run } from './gamesRun.svelte';
import * as G from './games';
import { werteDerPartie } from './durcharbeiten';
import type { Knoten } from './analysis';
import type { ReviewDaten } from './review';

const lernstand = $state({ n: 0 });
/** Karten oder Übungen wurden außerhalb des Trainers beantwortet */
export const lernstandGeaendert = () => void lernstand.n++;
/** Trainer-Reiter bleiben im Speicher und schrieben sonst ihren alten Stand über den neuen: hier neu laden.
 *  Muss beim Anlegen der Komponente aufgerufen werden. */
export function beiLernstandWechsel(laden: () => unknown) {
  let vorher = untrack(() => lernstand.n);
  $effect(() => {
    if (lernstand.n === vorher) return;
    vorher = lernstand.n;
    untrack(laden);
  });
}

/** Bewertungen der Review an die eigene Partie schreiben. Partien ohne Lichess-Analyse (Chess.com) haben sonst nur
 *  einzelne Messpunkte und liefern keine Übungen. Hat Lichess analysiert, bleibt das unverändert. */
export async function bewertungenSichern(id: string | undefined, N: (Knoten | null)[], r: ReviewDaten) {
  if (!id) return;
  const d = await ensureLoaded().catch(() => null);
  const g = d?.partien[id];
  if (!g || g.evals?.length) return;
  const w = werteDerPartie(g, N, r);
  if (!Object.keys(w).length) return;
  g.evals_lokal = { ...g.evals_lokal, ...w };
  run.version++;
  await G.saveGames(d!);
}
