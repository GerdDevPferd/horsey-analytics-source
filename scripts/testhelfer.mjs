// Gemeinsames für Rauchtest und Ablauftest: Seite mit Test-Repertoire, ohne Zugriff auf fremde Dienste.
export const LADEN = async ({ pgn, kv, dateien = {} }) => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Repertoires', { create: true });
  for (const [name, text] of Object.entries({ 'Weiß.pgn': pgn, ...dateien })) {
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }
  await new Promise((ok, nein) => {
    const r = indexedDB.open('horsey-analytics');
    r.onerror = nein;
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', 'readwrite');
      for (const [k, v] of Object.entries({ 'repertoire-intern': 'Repertoires', ...kv })) tx.objectStore('kv').put(v, k);
      tx.oncomplete = () => (r.result.close(), ok());
      tx.onerror = nein;
    };
  });
};
