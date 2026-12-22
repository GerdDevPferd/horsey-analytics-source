// Was im Einstieg schon eingetippt war, wenn die Anmeldung bei Lichess die Seite verlässt (Leon 22.12.).
// Ohne weitere Importe: modus.svelte.ts liest es, bevor andere Module etwas speichern.
export interface EinstiegRest {
  chesscom: string;
  /** aus dem Willkommen heraus: danach dort weitermachen */
  willkommen: boolean;
  hash: string;
}
const KEY = 'einstieg-rest';
/** beim Start der Seite gelesen; null = keine Rückkehr aus dem Einstieg */
export const einstiegRest: EinstiegRest | null = (() => {
  try {
    const r = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    sessionStorage.removeItem(KEY);
    return r;
  } catch {
    return null;
  }
})();
export const restMerken = (r: EinstiegRest) => sessionStorage.setItem(KEY, JSON.stringify(r));
