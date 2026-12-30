// Alle Repertoire-Dateien einlesen (mit Zwischenspeicher je Datei, solange sie sich nicht ändert).
import { folder, readFile, type RepFile } from './files.svelte';
import { colorOf, parseFile, type PgnGame } from './pgntree';

export interface LoadedRep {
  file: RepFile;
  name: string;
  color: 'white' | 'black';
  games: PgnGame[];
}

const cache = new Map<string, { lastModified: number; rep: LoadedRep }>();

export async function loadAll(): Promise<LoadedRep[]> {
  const out: LoadedRep[] = [];
  const unlesbar: string[] = [];
  for (const f of folder.files) {
    try {
      const file = await f.handle.getFile();
      const hit = cache.get(f.path);
      if (hit && hit.lastModified === file.lastModified) {
        out.push(hit.rep);
        continue;
      }
      const { text, lastModified } = await readFile(f);
      const games = parseFile(text);
      const rep = { file: f, name: f.name, color: colorOf(games, f.name), games };
      cache.set(f.path, { lastModified, rep });
      out.push(rep);
    } catch (e) {
      console.warn(`Repertoire ${f.path} nicht lesbar:`, e);
      unlesbar.push(f.name);
    }
  }
  if (unlesbar.join() !== folder.unlesbar.join()) folder.unlesbar = unlesbar;
  return out;
}
