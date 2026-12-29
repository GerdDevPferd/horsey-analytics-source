import { AUFTRAEGE } from './buchRechnen';

self.onmessage = (e: MessageEvent<{ id: number; art: keyof typeof AUFTRAEGE; wert: never }>) => {
  const { id, art, wert } = e.data;
  try {
    self.postMessage({ id, ergebnis: AUFTRAEGE[art](wert) });
  } catch (x) {
    self.postMessage({ id, fehler: String((x as Error)?.message ?? x) });
  }
};
