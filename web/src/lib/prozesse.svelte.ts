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

export const prozesse = $state({ liste: [] as Prozess[] });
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
