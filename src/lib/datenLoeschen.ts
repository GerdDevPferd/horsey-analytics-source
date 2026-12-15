// Alle eigenen Daten im Browser löschen (Leon 15.12.): Datenbanken aller Profile, Einstellungen, Dateien im
// Browser-Speicher (OPFS) und heruntergeladene Modelle. Die App selbst (Offline-Kopie) bleibt, damit sie gleich
// wieder startet. Dateien in einem gewählten Ordner auf dem Rechner rührt das nicht an – die gehören dir.
// Gelöscht wird beim nächsten Start, bevor irgendetwas die Datenbank öffnet oder Einstellungen schreibt.
const MARKE = 'alles-loeschen';

/** merken und neu laden; das eigentliche Löschen macht loeschenBeimStart() */
export function allesLoeschen() {
  try {
    localStorage.clear();
    localStorage.setItem(MARKE, '1');
  } catch { /* egal */ }
  location.hash = '';
  location.reload();
}

/** Wird als allererstes Modul geladen: steht die Marke, sofort die Einstellungen leeren, damit die App wie beim
 *  ersten Start beginnt (Willkommen); die Datenbanken löscht loeschenBeimStart() vor dem ersten Öffnen. */
const angefordert = (() => {
  try {
    if (localStorage.getItem(MARKE) !== '1') return false;
    localStorage.clear();
    sessionStorage.clear();
    return true;
  } catch {
    return false;
  }
})();

export async function loeschenBeimStart(): Promise<void> {
  if (!angefordert) return;
  const namen = new Set<string>(['horsey-analytics']);
  try {
    const liste = await (indexedDB as IDBFactory & { databases?: () => Promise<{ name?: string }[]> }).databases?.();
    for (const d of liste ?? []) if (d.name) namen.add(d.name);
  } catch { /* ältere Browser kennen databases() nicht: dann nur die Standard-Datenbank */ }
  await Promise.all(
    [...namen].map(
      (n) =>
        new Promise<void>((ok) => {
          const r = indexedDB.deleteDatabase(n);
          r.onsuccess = r.onerror = () => ok();
          r.onblocked = () => setTimeout(ok, 1500);
        }),
    ),
  );
  try {
    const wurzel = await navigator.storage?.getDirectory?.();
    if (wurzel) for await (const name of (wurzel as unknown as { keys(): AsyncIterable<string> }).keys()) await wurzel.removeEntry(name, { recursive: true });
  } catch { /* kein OPFS */ }
  try {
    if ('caches' in globalThis) for (const k of await caches.keys()) if (!k.startsWith('workbox-precache')) await caches.delete(k);
  } catch { /* egal */ }
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch { /* egal */ }
}
