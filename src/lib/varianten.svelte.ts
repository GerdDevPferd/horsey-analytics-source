// Seitenvarianten an/aus (Leon 19.12.): An Gabelungen mit mehreren eigenen Zügen lassen sich einzelne Züge abwählen.
// Abgewählte Züge (und alles dahinter) trainiert der Trainer nicht – statt Repertoire-Teile über Dateien zu wählen.
// Gespeichert je Stellung (EPD) und Zug (UCI), gilt also in allen Dateien.
import { get, set } from './db';
import { dateiStand } from './files.svelte';

const KEY = 'varianten-aus';
export const varianten = $state<{ aus: Set<string>; geladen: boolean }>({ aus: new Set(), geladen: false });

let laden: Promise<void> | null = null;
export function variantenLaden(): Promise<void> {
  laden ??= get<{ aus: string[] }>(KEY).then((d) => {
    varianten.aus = new Set(d?.aus ?? []);
    varianten.geladen = true;
  });
  return laden;
}

export const schluessel = (epd: string, uci: string) => `${epd}|${uci}`;
export const istAus = (epd: string, uci: string) => varianten.aus.has(schluessel(epd, uci));

export async function setzen(epd: string, uci: string, an: boolean) {
  const s = new Set(varianten.aus);
  if (an) s.delete(schluessel(epd, uci));
  else s.add(schluessel(epd, uci));
  varianten.aus = s;
  await set(KEY, { aus: [...s], zeit: Date.now() });
  dateiStand.n++; // Trainer und Zähler bauen ihre Karten neu

}

/** Für den Trainer (ohne Reaktivität): ist dieser eigene Zug abgewählt? */
export function ausSchnell(): (epd: string, uci: string) => boolean {
  const s = varianten.aus;
  return (e, u) => s.size > 0 && s.has(`${e}|${u}`);
}
