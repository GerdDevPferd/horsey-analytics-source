// Rundgang zum Mitmachen (Leon 22.12.): vier Stationen auf den Beispieldaten. Jede Station gilt als geschafft, wenn man
// es wirklich getan hat (Partie geöffnet, Zug eingetragen, Stellung geübt, Analyse geöffnet). Anzeige: Rundgang.svelte.
import { adresse } from './adressen';
import { istBeispiel, beispielStarten, RUNDGANG_KARTE, RUNDGANG_ZUEGE } from './beispiel';
import { loadData, saveData, buildCards } from './trainer';
import { loadAll } from './repertoires';
import { loadGames } from './games';
import { openInEditor } from './nav';

const LS = 'rundgang';
export const STATIONEN = ['finden', 'antworten', 'trainieren', 'analysieren', 'fertig'] as const;
export type Station = (typeof STATIONEN)[number];

export const rundgang = $state({ nr: -1 });
export const station = (): Station | null => STATIONEN[rundgang.nr] ?? null;

if (istBeispiel) {
  try {
    const v = localStorage.getItem(LS);
    if (v !== null && +v >= 0 && +v < STATIONEN.length) rundgang.nr = +v;
  } catch { /* egal */ }
}

function setzen(nr: number) {
  rundgang.nr = nr;
  try {
    if (nr < 0) localStorage.removeItem(LS);
    else localStorage.setItem(LS, String(nr));
  } catch { /* egal */ }
}
/** Rundgang von vorn; legt dafür das Beispiel an, falls es nicht offen ist */
export async function rundgangStarten(en: boolean) {
  if (!istBeispiel) {
    localStorage.setItem(LS, '0');
    try {
      return await beispielStarten(en, '#games/tab-list');
    } catch (e) {
      localStorage.removeItem(LS);
      throw e;
    }
  }
  setzen(0);
  // Nochmal von vorn: die Antwort vom letzten Mal steht schon im Repertoire, die Stationen lassen sich trotzdem gehen
  location.hash = '#games/tab-list';
}
export const rundgangEnde = () => setzen(-1);

export function hinbringen() {
  const s = station();
  if (s === 'antworten') return openInEditor('white', RUNDGANG_ZUEGE);
  location.hash = s === 'trainieren' ? '#trainer/openings' : '#games/tab-list';
}
/** Ist die Seite offen, auf der die Station spielt? */
export function amOrt(ort: string): boolean {
  const hash = adresse(ort);
  const s = station();
  if (s === 'antworten') return hash.startsWith('#editor');
  if (s === 'trainieren') return hash === '#trainer' || hash.startsWith('#trainer/wiederholen');
  if (s === 'finden' || s === 'analysieren') return hash === '#games' || /^#games\/(tab-partien|partie-)/.test(hash);
  return true;
}

let laeuft = false;
export async function weiter() {
  if (laeuft || rundgang.nr < 0) return;
  laeuft = true;
  try {
    if (station() === 'antworten') await kartenVorbereiten();
    setzen(Math.min(rundgang.nr + 1, STATIONEN.length - 1));
  } finally {
    laeuft = false;
  }
}

/** Die eben eingetragene Stellung soll im Trainer als Erste kommen: sie wird fällig, die übrigen erst später */
async function kartenVorbereiten() {
  const d = await loadData();
  const s = Date.now() / 1000;
  for (const x of Object.values(d.karten)) if ((x.faellig ?? 0) < s + 7200) x.faellig = s + 7200;
  d.karten[RUNDGANG_KARTE] = { intervall: 1, ease: 2.5, richtig: 0, falsch: 0, faellig: s - 60, zuletzt: s - 60 };
  // Partien nicht noch einmal als Übung zählen, sonst drängen sich andere Stellungen vor
  const gezaehlt = (d.partien_sr ??= {}) as Record<string, number>;
  for (const id of Object.keys((await loadGames()).partien)) gezaehlt[id] = 1;
  await saveData(d);
}
/** Station „antworten“: Steht in der Stellung jetzt ein eigener Zug im Repertoire? */
export async function antwortDa(): Promise<boolean> {
  const reps = await loadAll();
  return buildCards(reps.map((r) => ({ name: r.name, color: r.color, games: r.games }))).has(RUNDGANG_KARTE);
}
/** Station „trainieren“: beantwortet und (falls gefragt) bewertet? Erst dann liegt die nächste Fälligkeit in der Zukunft */
export async function geuebt(): Promise<boolean> {
  const d = await loadData();
  const x = d.karten[RUNDGANG_KARTE];
  return !!x && (x.richtig ?? 0) + (x.falsch ?? 0) > 0 && (x.faellig ?? 0) > Date.now() / 1000;
}
