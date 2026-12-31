// Eine Datei schreiben, in jedem Browser. Safari kann das erst ab Fassung 26 mit createWritable; davor geht es nur im
// Browser-Speicher und nur in einem Worker (createSyncAccessHandle). Ohne diesen Weg ließe sich dort kein Repertoire anlegen.
import { t } from './i18n.svelte';

let worker: Worker | null = null;
let naechste = 1;
const offen = new Map<number, { ok: () => void; nein: (e: Error) => void }>();

function starte(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./dateiSchreiben.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<{ id: number; name?: string; fehler?: string }>) => {
    const o = offen.get(e.data.id);
    offen.delete(e.data.id);
    if (e.data.fehler === undefined) return o?.ok();
    console.warn('Datei schreiben:', e.data.name, e.data.fehler);
    o?.nein(new Error(e.data.name === 'QuotaExceededError' ? t('ds.voll') : e.data.name === 'alt' ? t('ds.alt') : e.data.fehler));
  };
  w.onerror = () => {
    w.terminate();
    worker = null;
    for (const o of offen.values()) o.nein(new Error(t('ds.alt')));
    offen.clear();
  };
  return (worker = w);
}

export async function dateiSchreiben(h: FileSystemFileHandle, inhalt: string | Blob | ArrayBuffer | Uint8Array): Promise<void> {
  if (typeof h.createWritable === 'function') {
    const w = await h.createWritable();
    await w.write(inhalt as FileSystemWriteChunkType);
    await w.close();
    return;
  }
  // Griffe lassen sich dort nicht verschicken, der Pfad im Browser-Speicher schon
  const pfad = await navigator.storage.getDirectory().then((d) => d.resolve(h));
  if (!pfad) throw new Error(t('ds.alt'));
  const daten = new Uint8Array(await new Blob([inhalt as BlobPart]).arrayBuffer());
  await new Promise<void>((ok, nein) => {
    const id = naechste++;
    const w = starte();
    offen.set(id, { ok, nein });
    w.postMessage({ id, pfad, daten }, [daten.buffer]);
  });
}
