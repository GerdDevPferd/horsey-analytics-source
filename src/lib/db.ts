// Kleiner Schlüssel-Wert-Speicher in der Browser-Datenbank (IndexedDB).
// Spätere Etappen legen hier weitere Tabellen an (Lernstände, Partien, Bewertungen).
import { openDB, type IDBPDatabase } from 'idb';
import { aktivesProfil, dbName, STANDARD_ID } from './profile';

const DB_VERSION = 1;

/** Gelten für alle Profile und liegen immer in der Datenbank des Standardprofils (Leon 13.12.: Design, Sprache, Tasten) */
export const GLOBAL = new Set(['theme', 'lang', 'tasten', 'notation-en', 'optionen', 'brett-px']);

const offen = new Map<string, Promise<IDBPDatabase>>();
/** Datenbank eines Profils (ohne Angabe: das aktive) */
export function profilDb(id = aktivesProfil().id): Promise<IDBPDatabase> {
  const name = dbName(id);
  let p = offen.get(name);
  if (!p) {
    p = openDB(name, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      },
      terminated: () => void offen.delete(name),
    });
    offen.set(name, p);
  }
  return p;
}
const db = (key?: string) => profilDb(key !== undefined && GLOBAL.has(key) ? STANDARD_ID : undefined);
/** iOS trennt die Datenbank mitunter, während die App im Hintergrund ist: dann einmal neu verbinden */
async function verbunden<T>(key: string, f: (d: IDBPDatabase) => Promise<T>): Promise<T> {
  try {
    return await f(await db(key));
  } catch (e) {
    if (!['InvalidStateError', 'UnknownError'].includes((e as Error)?.name)) throw e;
    offen.clear();
    return f(await db(key));
  }
}
const mitGlobal = () => aktivesProfil().id !== STANDARD_ID;

/** Zwischenspeicher, die sich jederzeit neu laden lassen */
export const istCache = (k: string) => ['ex|', 'ce|', 'fq|', 'wiki|'].some((p) => k.startsWith(p));

export interface DbFehler {
  art: 'lesen' | 'schreiben';
  /** Speicher voll */
  voll: boolean;
  text: string;
}
let melder: (f: DbFehler | null) => void = () => {};
let gemeldet = false;
/** Wer Lese- und Schreibfehler anzeigt (speicher.svelte.ts). null = Speichern klappt wieder; ein Lesefehler bleibt stehen. */
export const beiDbFehler = (f: typeof melder) => void (melder = f);
/** Fehler gehen weiter an den Aufrufer, werden aber immer auch gezeigt: Früher schien dann „nichts zu passieren“ (Fund 11) */
async function gemeldetTun<T>(key: string, art: DbFehler['art'], f: () => Promise<T>): Promise<T> {
  try {
    const x = await f();
    if (gemeldet && art === 'schreiben' && !istCache(key)) {
      gemeldet = false;
      melder(null);
    }
    return x;
  } catch (e) {
    // ein voller Zwischenspeicher allein kostet keine Daten
    if (!istCache(key)) {
      gemeldet = art === 'schreiben';
      console.warn(`Speicher (${art}, ${key}):`, e);
      melder({ art, voll: (e as Error)?.name === 'QuotaExceededError', text: String(e) });
    }
    throw e;
  }
}

export async function get<T>(key: string): Promise<T | undefined> {
  return gemeldetTun(key, 'lesen', () => verbunden(key, (d) => d.get('kv', key) as Promise<T | undefined>));
}

export async function set<T>(key: string, value: T): Promise<void> {
  await gemeldetTun(key, 'schreiben', () => verbunden(key, (d) => d.put('kv', value, key)));
}

type KvTx = { done: Promise<void>; abort(): void };
/** wirft f, bleibt alles, wie es war */
async function inEinemZug(tx: KvTx, f: () => Promise<unknown>) {
  try {
    await f();
  } catch (e) {
    tx.done.catch(() => {}); // der Grund steht in e
    try {
      tx.abort();
    } catch { /* schon abgebrochen */ }
    throw e;
  }
  await tx.done;
}

/** lesen, ändern und schreiben in einem Zug: Was ein anderes Fenster inzwischen gespeichert hat, geht nicht verloren */
export async function aendern<T>(key: string, f: (alt: T | undefined) => T | undefined): Promise<void> {
  await gemeldetTun(key, 'schreiben', () =>
    verbunden(key, async (d) => {
      const tx = d.transaction('kv', 'readwrite');
      await inEinemZug(tx, async () => {
        const neu = f((await tx.store.get(key)) as T | undefined);
        if (neu !== undefined) await tx.store.put(neu, key);
      });
    }),
  );
}

/** Alle Einträge ersetzen (Komplett-Sicherung), außer denen, die behalten werden. Je Datenbank ganz oder gar nicht. */
export async function ersetzen(behalten: (k: string, v: unknown) => boolean, neu: [string, unknown][]): Promise<void> {
  const teil = async (d: IDBPDatabase, gehoert: (k: string) => boolean) => {
    const tx = d.transaction('kv', 'readwrite');
    await inEinemZug(tx, async () => {
      const bleibt = new Set<string>();
      for (let c = await tx.store.openCursor(); c; c = await c.continue()) {
        const k = String(c.key);
        if (!gehoert(k)) continue;
        if (behalten(k, c.value)) bleibt.add(k);
        else await c.delete();
      }
      for (const [k, v] of neu) if (gehoert(k) && !bleibt.has(k)) await tx.store.put(v, k);
    });
  };
  if (mitGlobal()) {
    await teil(await profilDb(), (k) => !GLOBAL.has(k));
    await teil(await profilDb(STANDARD_ID), (k) => GLOBAL.has(k));
  } else await teil(await profilDb(), () => true);
}

/** Platz schaffen: Zwischenspeicher löschen; gibt die Zahl der Einträge zurück */
export async function cachesLeeren(): Promise<number> {
  const d = await db();
  const weg = (await d.getAllKeys('kv')).filter((k) => istCache(String(k)));
  const tx = d.transaction('kv', 'readwrite');
  await inEinemZug(tx, async () => {
    for (const k of weg) await tx.store.delete(k);
  });
  return weg.length;
}

export async function del(key: string): Promise<void> {
  await (await db(key)).delete('kv', key);
}

export interface StorageInfo {
  persisted: boolean;
  usage: number;
  quota: number;
}

/** Ein Eintrag aus einem anderen Profil; die Datenbank wird gleich wieder geschlossen, damit das Profil löschbar bleibt */
export async function profilWert<T>(id: string, key: string): Promise<T | undefined> {
  if (id === aktivesProfil().id) return (await profilDb(id)).get('kv', key) as Promise<T | undefined>;
  const d = await openDB(dbName(id), DB_VERSION, { upgrade: (x) => void x.createObjectStore('kv') });
  try {
    return (await d.get('kv', key)) as T | undefined;
  } finally {
    d.close();
  }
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
  const k = (await (await db()).getAllKeys('kv')).map(String);
  if (mitGlobal()) for (const g of (await (await profilDb(STANDARD_ID)).getAllKeys('kv')).map(String)) if (GLOBAL.has(g)) k.push(g);
  return k;
}

/** Alle Einträge (für die Komplett-Sicherung) */
export async function entries(id?: string): Promise<[string, unknown][]> {
  const lesen = async (d: IDBPDatabase, nur?: Set<string>) => {
    const tx = d.transaction('kv');
    const out: [string, unknown][] = [];
    let c = await tx.store.openCursor();
    while (c) {
      if (!nur || nur.has(String(c.key))) out.push([String(c.key), c.value]);
      c = await c.continue();
    }
    return out;
  };
  const out = await lesen(await profilDb(id));
  if ((id ?? aktivesProfil().id) !== STANDARD_ID) out.push(...(await lesen(await profilDb(STANDARD_ID), GLOBAL)));
  return out;
}

/** Ordner-Zugriffe (Repertoire-, Haupt- und Sicherungsordner) eines anderen Profils übernehmen */
export const ORDNER_KEYS = ['repertoire-dir', 'repertoire-intern', 'haupt-ordner', 'sich-ordner'];
export async function ordnerUebernehmen(von: string, nach: string) {
  const a = await profilDb(von);
  const b = await profilDb(nach);
  for (const k of ORDNER_KEYS) {
    const v = await a.get('kv', k);
    if (v === undefined) await b.delete('kv', k);
    else await b.put('kv', v, k);
  }
}

