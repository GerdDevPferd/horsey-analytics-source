// Gegenstück zu dateiSchreiben.ts: schreibt eine Datei im Browser-Speicher, eine nach der anderen.
interface Griff {
  write(d: Uint8Array, o: { at: number }): number | Promise<number>;
  truncate(n: number): void | Promise<void>;
  flush(): void | Promise<void>;
  close(): void | Promise<void>;
}
type Datei = FileSystemFileHandle & { createSyncAccessHandle?: () => Promise<Griff> };

async function griff(h: Datei): Promise<Griff> {
  if (!h.createSyncAccessHandle) throw Object.assign(new Error('createSyncAccessHandle'), { name: 'alt' });
  // in einem anderen Tab gerade offen: kurz warten
  for (let i = 0; ; i++) {
    try {
      return await h.createSyncAccessHandle();
    } catch (e) {
      if (i >= 5) throw e;
      await new Promise((r) => setTimeout(r, 60 * (i + 1)));
    }
  }
}
async function schreiben(pfad: string[], daten: Uint8Array) {
  let d = await navigator.storage.getDirectory();
  for (const x of pfad.slice(0, -1)) d = await d.getDirectoryHandle(x);
  const g = await griff((await d.getFileHandle(pfad[pfad.length - 1], { create: true })) as Datei);
  try {
    // erst schreiben, dann kürzen: reicht der Platz nicht, ist der alte Inhalt nicht schon weg
    let n = 0;
    while (n < daten.length) {
      const k = await g.write(daten.subarray(n), { at: n });
      if (!k) throw Object.assign(new Error('write'), { name: 'QuotaExceededError' });
      n += k;
    }
    await g.truncate(daten.length); // vor Safari 16.4 liefern diese Aufrufe Promises
    await g.flush();
  } finally {
    await g.close();
  }
}
let reihe: Promise<void> = Promise.resolve();
self.onmessage = (e: MessageEvent<{ id: number; pfad: string[]; daten: Uint8Array }>) => {
  const { id, pfad, daten } = e.data;
  reihe = reihe.then(() => schreiben(pfad, daten)).then(
    () => self.postMessage({ id }),
    (x) => self.postMessage({ id, name: (x as Error)?.name, fehler: String((x as Error)?.message ?? x) }),
  );
};
