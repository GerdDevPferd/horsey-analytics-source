// Laufende Prozesse (wie log_bereich im alten Programm): kleine schwebende Anzeige unten rechts,
// solange etwas läuft oder bei Fehlern; jeder Schritt steht außerdem im Protokoll.
import { log } from './log.svelte';
import { t } from './i18n.svelte';

export interface Prozess {
  id: number;
  name: string;
  status: string;
  zeilen: string[];
  laeuft: boolean;
  fehler: string;
  start: number;
  ende: number;
  abbrechen?: () => void;
}

export interface Wartend {
  id: number;
  name: string;
  seit: number;
  abbrechen: () => void;
}
export const prozesse = $state({ liste: [] as Prozess[], wartend: [] as Wartend[] });
let naechste = 1;
const LOG_ABSTAND = 15000; // Zwischenstände höchstens alle 15 s ins Protokoll

const dauer = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

export interface Griff {
  /** aktueller Stand (überschreibt den vorigen; ins Protokoll höchstens alle 15 s) */
  status(text: string): void;
  /** bleibende Zeile (steht immer im Protokoll) */
  zeile(text: string): void;
  fertig(text?: string): void;
  fehler(e: unknown): void;
}

export function starte(name: string, abbrechen?: () => void): Griff {
  const id = naechste++;
  prozesse.liste = [...prozesse.liste.filter((p) => p.laeuft || Date.now() - p.ende < 60000), { id, name, status: '', zeilen: [], laeuft: true, fehler: '', start: Date.now(), ende: 0, abbrechen }];
  log(`▶ ${name}`);
  let geloggt = 0;
  let letzter = '';
  const p = () => prozesse.liste.find((x) => x.id === id);
  const zeile = (text: string) => {
    const x = p();
    if (x) x.zeilen = [...x.zeilen.slice(-200), text];
  };
  return {
    status(text) {
      const x = p();
      if (!x || !x.laeuft || text === x.status) return;
      x.status = text;
      letzter = text;
      if (Date.now() - geloggt > LOG_ABSTAND) {
        geloggt = Date.now();
        log(`  ${name}: ${text}`);
        zeile(text);
      }
    },
    zeile(text) {
      log(`  ${name}: ${text}`);
      zeile(text);
    },
    fertig(text) {
      const x = p();
      if (!x || !x.laeuft) return;
      const t = text || letzter;
      x.laeuft = false;
      x.ende = Date.now();
      x.abbrechen = undefined;
      if (t) {
        x.status = t;
        zeile(t);
      }
      log(`✓ ${name}${t ? ': ' + t : ''} (${dauer(x.ende - x.start)})`);
    },
    fehler(e) {
      const x = p();
      if (!x || !x.laeuft) return;
      const t = String((e as Error)?.message ?? e);
      x.laeuft = false;
      x.ende = Date.now();
      x.fehler = t;
      x.abbrechen = undefined;
      zeile('Fehler: ' + t);
      log(`✗ ${name}: Fehler: ${t}`);
    },
  };
}

/** Prozess für eine async-Funktion: Start, Ende und Fehler automatisch. */
export async function mitProzess<T>(name: string, f: (g: Griff) => Promise<T>, abbrechen?: () => void): Promise<T> {
  const g = starte(name, abbrechen);
  try {
    const r = await f(g);
    g.fertig();
    return r;
  } catch (e) {
    if ((e as Error)?.name === 'AbortError' || (e as Error)?.constructor?.name === 'Aborted') g.fertig(t('pr.abgebrochen'));
    else g.fehler(e);
    throw e;
  }
}

// ------------------------------------------------------------------ Warteschlange (Leon 20.12.)
// Längere Läufe (Partien-Check, Bewerten, Taktik, Kritische, Prognose, Zahlen holen, Generator …) laufen nacheinander:
// Ein neuer Lauf bricht den laufenden nicht ab, sondern reiht sich ein. Wartende stehen im Prozess-Fenster und lassen
// sich dort abbrechen. Ein eingereihter Lauf darf keinen anderen eingereihten Lauf aufrufen und auf ihn warten.
let kette: Promise<unknown> = Promise.resolve();
let belegt = 0;

/** f erst ausführen, wenn alle vorher eingereihten Läufe fertig sind. Abgebrochen, solange es wartet: undefined. */
export function einreihen<T>(name: string, f: () => Promise<T>): Promise<T | undefined> {
  const id = naechste++;
  let abgebrochen = false;
  if (belegt > 0)
    prozesse.wartend = [
      ...prozesse.wartend,
      {
        id,
        name,
        seit: Date.now(),
        abbrechen: () => {
          abgebrochen = true;
          prozesse.wartend = prozesse.wartend.filter((w) => w.id !== id);
          log(`✗ ${name}: ${t('pr.abgebrochen')}`);
        },
      },
    ];
  belegt++;
  const p = kette.then(async () => {
    prozesse.wartend = prozesse.wartend.filter((w) => w.id !== id);
    if (abgebrochen) return undefined;
    return await f();
  });
  const frei = p.then(
    () => void belegt--,
    () => void belegt--,
  );
  kette = frei;
  return p;
}

/** Wie einreihen, aber für Funktionen mit Argumenten (die exportierten Läufe in batch.svelte.ts). */
export function gereiht<A extends unknown[], R>(name: () => string, f: (...a: A) => Promise<R>): (...a: A) => Promise<R | undefined> {
  return (...a: A) => einreihen(name(), () => f(...a));
}
