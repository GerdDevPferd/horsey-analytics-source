/** f für jeden Eintrag, höchstens k gleichzeitig und in der Reihenfolge der Liste begonnen. Beim ersten Fehler oder bei
 *  abbruch() beginnt nichts Neues mehr; was schon läuft, wird noch abgewartet. */
export async function parallel<T>(liste: readonly T[], k: number, abbruch: () => boolean, f: (x: T, i: number) => Promise<unknown>): Promise<void> {
  let i = 0;
  let fehler: { e: unknown } | null = null;
  await Promise.all(
    Array.from({ length: Math.min(k, liste.length) }, async () => {
      while (i < liste.length && !fehler && !abbruch()) {
        const n = i++;
        try {
          await f(liste[n], n);
        } catch (e) {
          fehler ??= { e };
        }
      }
    }),
  );
  if (fehler) throw (fehler as { e: unknown }).e;
}
