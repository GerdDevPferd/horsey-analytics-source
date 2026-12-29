// Laufende Prozesse (wie log_bereich im alten Programm): kleine schwebende Anzeige unten rechts,
// solange etwas läuft oder bei Fehlern; jeder Schritt steht außerdem im Protokoll.
import { log } from './log.svelte';
import { t } from './i18n.svelte';
import { anteilAus } from './pferd';

export interface Prozess {
  id: number;
  name: string;
  status: string;
  /** Fortschritt 0–1, sobald der Stand ihn nennt */
  anteil: number | null;
  zeilen: string[];
  laeuft: boolean;
  fehler: string;
  start: number;
  ende: number;
  abbrechen?: () => void;
  /** Abbrechen gedrückt: verschwindet, sobald der Lauf endet */
  abgebrochen?: boolean;
  /** gemerkter Lauf, zu dem der Prozess gehört (Leon 21.12.: nach „Failed to fetch“ mit einem Klick neu starten) */
  merk?: Merk;
}

export interface Wartend {
  id: number;
  name: string;
  seit: number;
  merk?: Merk;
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
  prozesse.liste = [...prozesse.liste.filter((p) => p.laeuft || Date.now() - p.ende < 60000), { id, name, status: '', anteil: null, zeilen: [], laeuft: true, fehler: '', start: Date.now(), ende: 0, abbrechen, merk: jetztMerk ?? undefined }];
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
      x.anteil = anteilAus(text) ?? x.anteil;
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

/** Abbrechen im Prozess-Fenster */
export function prozessAbbrechen(p: Prozess) {
  p.abgebrochen = true;
  p.abbrechen?.();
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
/** Merk des gerade laufenden eingereihten Laufs (die Läufe laufen nacheinander) */
let jetztMerk: Merk | null = null;

// ------------------------------------------------------------------ Merken (Leon 21.12.)
// Laufende und wartende Läufe stehen in localStorage; was beim Schließen nicht fertig war, bietet das Prozess-Fenster
// beim nächsten Start zum Wiederaufnehmen an (fortsetzen.ts kennt je Schlüssel, wie der Lauf neu startet).
export interface Merk {
  key: string;
  args?: unknown[];
  name?: string;
}
const LS_OFFEN = 'prozesse-offen';
function offenLesen(): Merk[] {
  try {
    const l = JSON.parse(localStorage.getItem(LS_OFFEN) || '[]') as Merk[];
    return Array.isArray(l) ? l.filter((m) => m && typeof m.key === 'string') : [];
  } catch {
    return [];
  }
}
const merkSig = (m: Merk) => m.key + '|' + JSON.stringify(m.args ?? []);
/** beim letzten Mal nicht fertig geworden (bis wieder aufgenommen oder verworfen) */
export const unfertig = $state({ liste: (() => {
  const s = new Set<string>();
  return offenLesen().filter((m) => !s.has(merkSig(m)) && !!s.add(merkSig(m)));
})() });
/** alles, was läuft oder wartet, kann nach dem Neuladen weitermachen */
export const fortsetzbar = () => prozesse.liste.every((p) => !p.laeuft || !!p.merk) && prozesse.wartend.every((w) => !!w.merk);
const aktiv = new Map<number, Merk>();
function offenSchreiben() {
  try {
    localStorage.setItem(LS_OFFEN, JSON.stringify([...$state.snapshot(unfertig.liste), ...aktiv.values()]));
  } catch {
    /* zu groß oder gesperrt: dann eben nicht merken */
  }
}
export function unfertigVerwerfen() {
  unfertig.liste = [];
  offenSchreiben();
}
/** einen fehlgeschlagenen Lauf neu starten */
export async function erneut(m: Merk) {
  const { fortsetzen } = await import('./fortsetzen');
  await fortsetzen(m).catch((e) => log(`✗ ${m.name ?? m.key}: ${String((e as Error)?.message ?? e)}`));
}
export async function unfertigAufnehmen() {
  const l = $state.snapshot(unfertig.liste) as Merk[];
  unfertigVerwerfen();
  const laufend = new Set([...aktiv.values()].map(merkSig));
  const { fortsetzen } = await import('./fortsetzen');
  for (const m of l) if (!laufend.has(merkSig(m))) void fortsetzen(m).catch((e) => log(`✗ ${m.name ?? m.key}: ${String((e as Error)?.message ?? e)}`));
}

/** f erst ausführen, wenn alle vorher eingereihten Läufe fertig sind. Abgebrochen, solange es wartet: undefined.
 *  Mit merk wird der Lauf gemerkt, bis er fertig ist (Wiederaufnehmen nach dem nächsten Start). */
export function einreihen<T>(name: string, f: () => Promise<T>, merk?: Merk | null): Promise<T | undefined> {
  const id = naechste++;
  let abgebrochen = false;
  if (merk) {
    aktiv.set(id, { ...merk, name });
    offenSchreiben();
  }
  const vergessen = () => {
    if (aktiv.delete(id)) offenSchreiben();
  };
  if (belegt > 0)
    prozesse.wartend = [
      ...prozesse.wartend,
      {
        id,
        name,
        seit: Date.now(),
        merk: merk ?? undefined,
        abbrechen: () => {
          abgebrochen = true;
          vergessen();
          prozesse.wartend = prozesse.wartend.filter((w) => w.id !== id);
          log(`✗ ${name}: ${t('pr.abgebrochen')}`);
        },
      },
    ];
  belegt++;
  const p = kette.then(async () => {
    prozesse.wartend = prozesse.wartend.filter((w) => w.id !== id);
    if (abgebrochen) return undefined;
    jetztMerk = merk ? { ...merk, name } : null;
    try {
      return await f();
    } finally {
      jetztMerk = null;
    }
  });
  const frei = p.then(
    () => void (belegt--, vergessen()),
    () => void (belegt--, vergessen()),
  );
  kette = frei;
  return p;
}

/** Wartende Läufe dieses Namens streichen (der Reiter ist zu oder es kommt ein neuer mit anderen Einstellungen) */
export function wartendStreichen(name: string) {
  for (const w of prozesse.wartend.filter((x) => x.name === name)) w.abbrechen();
}

/** Wie einreihen, aber für Funktionen mit Argumenten (die exportierten Läufe in batch.svelte.ts). */
export function gereiht<A extends unknown[], R>(name: () => string, f: (...a: A) => Promise<R>, merk?: (...a: NoInfer<A>) => Merk | null): (...a: A) => Promise<R | undefined> {
  return (...a: A) => einreihen(name(), () => f(...a), merk?.(...a));
}
