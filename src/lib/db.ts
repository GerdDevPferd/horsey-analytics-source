// Kleiner Schlüssel-Wert-Speicher in der Browser-Datenbank (IndexedDB).
// Spätere Etappen legen hier weitere Tabellen an (Lernstände, Partien, Bewertungen).
import { openDB, type IDBPDatabase } from 'idb';

const DB_NAME = 'horsey-analytics';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB(DB_NAME, DB_VERSION, {
    upgrade(d) {
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
    },
  });
  return dbPromise;
}

export async function get<T>(key: string): Promise<T | undefined> {
  return (await db()).get('kv', key) as Promise<T | undefined>;
}

export async function set<T>(key: string, value: T): Promise<void> {
  await (await db()).put('kv', value, key);
}

export async function del(key: string): Promise<void> {
  await (await db()).delete('kv', key);
}

export interface StorageInfo {
  persisted: boolean;
  usage: number;
  quota: number;
}

/** Bittet den Browser, die Daten nicht von selbst zu löschen. */
export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export async function storageInfo(): Promise<StorageInfo> {
  const persisted = (await navigator.storage?.persisted?.()) ?? false;
  const est = (await navigator.storage?.estimate?.()) ?? {};
  return { persisted, usage: est.usage ?? 0, quota: est.quota ?? 0 };
}

/** Alle Schlüssel (Protokoll › Daten & Listen) */
export async function keys(): Promise<string[]> {
  return (await (await db()).getAllKeys('kv')).map(String);
}

/** Alle Einträge (für die Komplett-Sicherung) */
export async function entries(): Promise<[string, unknown][]> {
  const d = await db();
  const tx = d.transaction('kv');
  const out: [string, unknown][] = [];
  let c = await tx.store.openCursor();
  while (c) {
    out.push([String(c.key), c.value]);
    c = await c.continue();
  }
  return out;
}
