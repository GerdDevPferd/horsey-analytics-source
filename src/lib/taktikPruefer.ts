// Beim Lösen von Taktiken: Stockfish prüft Züge, die nicht in der Lösung stehen. Startet erst, wenn es etwas
// zu prüfen gibt.
import { Engine } from './engine';
import { andererZug, endeErgaenzen, endeOffen, ersetzen, type Aufgabe, type Urteil } from './tactics';

const WARTEN_MS = 12000;

export function taktikPruefer() {
  let engine: Engine | null = null;
  const mitFrist = <T>(arbeit: (e: Engine) => Promise<T>, sonst: T): Promise<T> => {
    const e = (engine ??= new Engine());
    let uhr: ReturnType<typeof setTimeout> | undefined;
    const zuSpaet = new Promise<T>((ok) => (uhr = setTimeout(() => ok(sonst), WARTEN_MS)));
    return Promise.race([e.whenReady().then(() => arbeit(e)), zuSpaet])
      .catch(() => sonst)
      .finally(() => clearTimeout(uhr));
  };
  return {
    /** Antwortet Stockfish nicht, gilt wie früher nur der Zug der Lösung */
    pruefen: (a: Aufgabe, fen: string, loesungszug: string, zug: string): Promise<Urteil> =>
      mitFrist((e) => andererZug((...x) => e.evalOnce(...x), a, fen, loesungszug, zug), 'falsch'),
    /** ältere Aufgabe, deren Lösung mitten im Abtausch endet: um den Schlusszug verlängert, sonst unverändert */
    ergaenzen: (a: Aufgabe): Promise<Aufgabe> => (endeOffen(a) ? mitFrist((e) => endeErgaenzen((...x) => e.evalOnce(...x), a).then((neu) => ersetzen(a, neu)), a) : Promise.resolve(a)),
    ende: () => engine?.destroy(),
  };
}
