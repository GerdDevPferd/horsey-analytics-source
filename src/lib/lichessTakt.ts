// Takt für die Lichess-Datenbank (Leon 22.12.: „Wieso kommt so oft ‚Lichess bremst‘?“).
// Bis dahin gab es nur einen Mindestabstand von 150 ms; im Protokoll kam die Bremse (429) jedes Mal nach rund
// 38 Abfragen, egal wie schnell sie kamen, und danach stand alles eine Minute. Lichess nennt keine Zahl. Darum zählt die
// App selbst mit: höchstens `grenze` Abfragen in 60 s. Kommt trotzdem eine Bremse, sinkt die Grenze; läuft es lange
// ohne Bremse am Anschlag, steigt sie langsam wieder. Der Stand liegt in localStorage (mehrere Fenster, Neustart).
export interface Takt {
  grenze: number;
  /** Zeitpunkte der letzten Abfragen (ms) */
  zeiten: number[];
  /** bis dahin pausieren alle (nach einer Bremse) */
  pauseBis: number;
  /** letzte Änderung der Grenze */
  geaendert: number;
}
export const FENSTER = 60_000;
export const PAUSE = 60_000;
export const GRENZE_STD = 34;
const GRENZE_MIN = 12;
const GRENZE_MAX = 60;
/** so viele Abfragen je Minute bleiben für das Brett frei, während im Hintergrund etwas läuft */
export const RESERVE = 4;
const ABSTAND = 150;
/** ohne Bremse am Anschlag: nach dieser Zeit eine Abfrage mehr je Minute */
const RUHE = 10 * 60_000;

export const taktNeu = (): Takt => ({ grenze: GRENZE_STD, zeiten: [], pauseBis: 0, geaendert: 0 });

/** Wartezeit bis zur nächsten Abfrage; vorrang = jemand schaut gerade auf das Brett */
export function warten(t: Takt, jetzt: number, vorrang: boolean): number {
  const frisch = t.zeiten.filter((z) => z > jetzt - FENSTER && z <= jetzt);
  const max = Math.max(1, t.grenze - (vorrang ? 0 : RESERVE));
  const voll = frisch.length >= max ? frisch[frisch.length - max] + FENSTER - jetzt : 0;
  const abstand = frisch.length ? frisch[frisch.length - 1] + ABSTAND - jetzt : 0;
  return Math.max(0, voll, abstand, t.pauseBis - jetzt);
}

export function gefragt(t: Takt, jetzt: number): Takt {
  const zeiten = [...t.zeiten.filter((z) => z > jetzt - FENSTER && z <= jetzt), jetzt];
  const hoch = zeiten.length >= t.grenze - RESERVE && t.grenze < GRENZE_MAX && jetzt - t.geaendert > RUHE;
  // der erste volle Lauf startet nur die Uhr
  return { ...t, zeiten, grenze: hoch && t.geaendert ? t.grenze + 1 : t.grenze, geaendert: hoch ? jetzt : t.geaendert };
}

export function gebremst(t: Takt, jetzt: number): Takt {
  const n = t.zeiten.filter((z) => z > jetzt - FENSTER).length;
  // erst nach einer Stunde Ruhe wieder höher tasten
  return { grenze: Math.max(GRENZE_MIN, Math.min(t.grenze - 1, Math.floor(n * 0.9))), zeiten: t.zeiten, pauseBis: jetzt + PAUSE, geaendert: jetzt + 60 * 60_000 };
}

// Lichess bittet darum, immer nur eine Abfrage zur Zeit zu stellen. Datenbank und fertige Bewertungen (cloud.ts) laufen
// darum nacheinander, auch wenn jede ihren eigenen Takt hat.
let schloss: Promise<unknown> = Promise.resolve();
export function einzeln<T>(f: () => Promise<T>): Promise<T> {
  const p = schloss.then(f);
  schloss = p.catch(() => {});
  return p;
}
