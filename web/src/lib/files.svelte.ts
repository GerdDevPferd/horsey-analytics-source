// Repertoire-Ordner auf deinem Rechner (File System Access API, Edge/Chrome).
// Die Freigabe wird in der Browser-Datenbank gemerkt; nach einem Neustart fragt der Browser
// einmal per Klick nach, ob der Zugriff weiter gelten soll.
import { get, set, del } from './db';

type Perm = 'granted' | 'denied' | 'prompt';
interface PermHandle {
  queryPermission(o: { mode: 'readwrite' }): Promise<Perm>;
  requestPermission(o: { mode: 'readwrite' }): Promise<Perm>;
}
declare global {
  interface Window {
    showDirectoryPicker?: (o?: { id?: string; mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }
}

export interface RepFile {
  /** Pfad relativ zum Repertoire-Ordner, z. B. "Weiß/Sizilianisch.pgn" */
  path: string;
  name: string;
  handle: FileSystemFileHandle;
  dirHandle: FileSystemDirectoryHandle;
}

export const folder = $state({
  supported: typeof window !== 'undefined' && 'showDirectoryPicker' in window,
  name: '',
  status: 'none' as 'none' | 'needs-permission' | 'ready',
  files: [] as RepFile[],
});

let dir: FileSystemDirectoryHandle | null = null;
const BACKUP_DIR = 'Web-Backups';

export async function initFolder() {
  if (!folder.supported) return;
  dir = (await get<FileSystemDirectoryHandle>('repertoire-dir')) ?? null;
  if (!dir) return;
  folder.name = dir.name;
  const h = dir as unknown as Partial<PermHandle>;
  const p = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'granted';
  if (p === 'granted') await scan();
  else folder.status = 'needs-permission';
}

export async function chooseFolder() {
  if (!window.showDirectoryPicker) return;
  dir = await window.showDirectoryPicker({ id: 'repertoires', mode: 'readwrite' });
  await set('repertoire-dir', dir);
  folder.name = dir.name;
  await scan();
}

export async function regrant() {
  if (!dir) return;
  const p = await (dir as unknown as PermHandle).requestPermission({ mode: 'readwrite' });
  if (p === 'granted') await scan();
}

export async function forgetFolder() {
  await del('repertoire-dir');
  dir = null;
  folder.name = '';
  folder.status = 'none';
  folder.files = [];
}

/** Wie im alten Programm: jede .pgn (auch in Unterordnern) außer Builder-Dateien,
 *  „(without rare)“-Kopien und Dateien, deren .info sie nicht als Repertoire führt. */
export async function scan() {
  if (!dir) return;
  const out: RepFile[] = [];
  async function walk(d: FileSystemDirectoryHandle, prefix: string) {
    const entries: [string, FileSystemHandle][] = [];
    for await (const e of (d as unknown as AsyncIterable<[string, FileSystemHandle]>)) entries.push(e);
    const names = new Set(entries.map(([n]) => n));
    for (const [n, h] of entries) {
      if (h.kind === 'directory') {
        if (n !== BACKUP_DIR) await walk(h as FileSystemDirectoryHandle, `${prefix}${n}/`);
        continue;
      }
      if (!n.toLowerCase().endsWith('.pgn')) continue;
      const stem = n.slice(0, -4);
      if (stem.startsWith('Repertoire-Builder ') || stem.endsWith(' (without rare)') || stem.endsWith(' (ohne seltene)')) continue;
      if (names.has(`${stem}.info`)) {
        try {
          const info = JSON.parse(await (await d.getFileHandle(`${stem}.info`)).getFile().then((f) => f.text()));
          if ((info.type ?? 'repertoire') !== 'repertoire') continue;
        } catch {
          /* kaputte .info: Datei zählt */
        }
      }
      out.push({ path: prefix + n, name: stem, handle: h as FileSystemFileHandle, dirHandle: d });
    }
  }
  await walk(dir, '');
  out.sort((a, b) => a.path.localeCompare(b.path, 'de'));
  folder.files = out;
  folder.status = 'ready';
}

export interface Loaded {
  text: string;
  lastModified: number;
}

export async function readFile(f: RepFile): Promise<Loaded> {
  const file = await f.handle.getFile();
  let text = await file.text();
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return { text, lastModified: file.lastModified };
}

const backedUp = new Set<string>();

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

export class ChangedOutside extends Error {}

/**
 * Schreibt eine Repertoire-Datei. Vorher einmal je Sitzung eine Sicherung nach
 * „Web-Backups/<Name>/<Name> Datum.pgn.bak“ (die Endung .bak sieht das alte Programm nicht als Repertoire).
 * Wurde die Datei inzwischen von außen geändert (z. B. im alten Programm), wird nichts geschrieben.
 */
export async function writeFile(f: RepFile, text: string, expectedModified: number): Promise<number> {
  const current = await f.handle.getFile();
  if (current.lastModified !== expectedModified) throw new ChangedOutside(f.path);
  if (dir && !backedUp.has(f.path)) {
    const root = await dir.getDirectoryHandle(BACKUP_DIR, { create: true });
    const sub = await root.getDirectoryHandle(f.name, { create: true });
    const bak = await sub.getFileHandle(`${f.name} ${stamp()}.pgn.bak`, { create: true });
    const w = await bak.createWritable();
    await w.write(await current.arrayBuffer());
    await w.close();
    backedUp.add(f.path);
  }
  const w = await f.handle.createWritable();
  await w.write(text);
  await w.close();
  return (await f.handle.getFile()).lastModified;
}

/** Zeitpunkt der neuesten Sicherung im Unterordner „Web-Backups“ (0 = keine) – für die Startseite. */
export async function newestBackup(): Promise<number> {
  if (!dir || folder.status !== 'ready') return 0;
  let neu = 0;
  try {
    const root = await dir.getDirectoryHandle(BACKUP_DIR);
    const walk = async (d: FileSystemDirectoryHandle) => {
      for await (const [, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
        if (h.kind === 'directory') await walk(h as FileSystemDirectoryHandle);
        else neu = Math.max(neu, (await (h as FileSystemFileHandle).getFile()).lastModified);
      }
    };
    await walk(root);
  } catch {
    /* noch keine Sicherung */
  }
  return neu;
}
