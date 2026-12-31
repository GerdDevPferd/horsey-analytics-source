// Alle Repertoire-Dateien einlesen (mit Zwischenspeicher je Datei, solange sie sich nicht ändert).
import { folder, readFile, type RepFile } from './files.svelte';
import { colorOf, parseFile, type PgnGame } from './pgntree';

export interface LoadedRep {
  file: RepFile;
  name: string;
  color: 'white' | 'black';
  games: PgnGame[];
}

/** gelesen: wann. Safari stempelt Dateien nur auf ganze Sekunden: Lag das Lesen zu nah an der letzten Änderung, kann danach
 *  noch eine mit demselben Stempel gekommen sein, dann entscheidet der Inhalt. */
const cache = new Map<string, { geaendert: number; gelesen: number; stand: number; rep: LoadedRep }>();
const SICHER_MS = 2000;

export async function loadAll(): Promise<LoadedRep[]> {
  const out: LoadedRep[] = [];
  const unlesbar: string[] = [];
  for (const f of folder.files) {
    try {
      const file = await f.handle.getFile();
      const hit = cache.get(f.path);
      if (hit && hit.geaendert === file.lastModified && hit.gelesen - hit.geaendert > SICHER_MS) {
        out.push(hit.rep);
        continue;
      }
      const gelesen = Date.now();
      const { text, stand, geaendert } = await readFile(f);
      if (hit && hit.stand === stand) {
        cache.set(f.path, { ...hit, geaendert, gelesen });
        out.push(hit.rep);
        continue;
      }
      const games = parseFile(text);
      const rep = { file: f, name: f.name, color: colorOf(games, f.name), games };
      cache.set(f.path, { geaendert, gelesen, stand, rep });
      out.push(rep);
    } catch (e) {
      console.warn(`Repertoire ${f.path} nicht lesbar:`, e);
      unlesbar.push(f.name);
    }
  }
  if (unlesbar.join() !== folder.unlesbar.join()) folder.unlesbar = unlesbar;
  return out;
}
