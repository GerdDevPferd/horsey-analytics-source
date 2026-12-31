// Teure Züge aus dem eben angelegten Start-Repertoire nehmen (Leon 30.12.), mit Rückweg.
import { folder, readFile, scan, writeFile } from './files.svelte';
import { loadAll } from './repertoires';
import { recheck, run } from './gamesRun.svelte';
import { stellungenAmZug, zuegeErsetzen, type Ersatz } from './repAendern';
import type { Stelle } from './erstesErgebnis';
import type { EinstiegErgebnis } from './einstieg';
import { buildIndex, type RepIndex } from './games';
import { epd } from './stellung';
import * as TR from './trainer';

const reps = async (erg: EinstiegErgebnis) => (await loadAll()).filter((r) => erg.angelegt.includes(r.file.path));

/** steht dieser Zug im Start-Repertoire? */
export async function imStartRep(erg: EinstiegErgebnis): Promise<(s: Pick<Stelle, 'farbe' | 'pos' | 'uci'>) => boolean> {
  const idx: RepIndex = buildIndex(await reps(erg));
  return (s) => !!idx[s.farbe].get(epd(s.pos))?.has(s.uci);
}

export interface Aenderung {
  ersetzt: Ersatz[];
  /** Stellungen je Farbe danach */
  zahl: { white?: number; black?: number };
  zurueck: () => Promise<boolean>;
}

/**
 * Wer den alten Zug in Partien gespielt hat, „kannte“ die Stellung schon. Mit dem neuen Zug ist sie gleich fällig.
 * Nicht löschen: Beim Speichern werden Stände zusammengeführt, eine gelöschte Karte käme zurück; so gewinnt die neuere.
 */
async function kartenFaellig(ersatz: Ersatz[], alt: Map<string, TR.CardState>) {
  const d = await TR.loadData();
  const jetzt = Date.now() / 1000;
  for (const e of ersatz) {
    const k = `${e.farbe}|${epd(e.pos)}`;
    if (!TR.ausPartie(d.karten[k])) continue; // im Trainer Geübtes bleibt
    alt.set(k, d.karten[k]);
    d.karten[k] = { intervall: 0, ease: 2.5, richtig: 0, falsch: 0, faellig: jetzt, zuletzt: jetzt };
  }
  if (alt.size) await TR.saveData(d);
}
/** Rückgängig: der Stand aus den Partien gilt wieder, außer für inzwischen Geübtes */
async function kartenZurueck(alt: Map<string, TR.CardState>) {
  if (!alt.size) return;
  const d = await TR.loadData();
  for (const [k, x] of alt) if (!d.karten[k]?.richtig && !d.karten[k]?.falsch) d.karten[k] = { ...x, zuletzt: Date.now() / 1000 };
  alt.clear();
  await TR.saveData(d);
}

const alsErsatz = (s: Stelle): Ersatz[] => (s.besser[0] ? [{ farbe: s.farbe, pos: s.pos, alt: s.uci, neu: s.besser[0].uci }] : []);

/** so viele eigene Stellungen fallen weg, wenn dieser Zug ersetzt wird */
export async function haengtDaran(erg: EinstiegErgebnis, s: Stelle): Promise<number> {
  for (const r of await reps(erg)) {
    if (r.color !== s.farbe) continue;
    const { text } = await readFile(r.file);
    return stellungenAmZug(text, r.color) - stellungenAmZug(zuegeErsetzen(text, alsErsatz(s)).text, r.color);
  }
  return 0;
}

export async function startRepBessern(erg: EinstiegErgebnis, stellen: Stelle[]): Promise<Aenderung | null> {
  const ersatz = stellen.flatMap(alsErsatz);
  if (!ersatz.length) return null;
  const vorher: { pfad: string; alt: string; neu: string }[] = [];
  const aus: Aenderung = { ersetzt: [], zahl: {}, zurueck: async () => false };
  for (const r of await reps(erg)) {
    const { text, lastModified } = await readFile(r.file);
    const x = zuegeErsetzen(text, ersatz.filter((e) => e.farbe === r.color));
    if (!x.ersetzt.length) continue;
    await writeFile(r.file, x.text, lastModified);
    vorher.push({ pfad: r.file.path, alt: text, neu: x.text });
    aus.ersetzt.push(...x.ersetzt);
    aus.zahl[r.color] = stellungenAmZug(x.text, r.color);
  }
  if (!vorher.length) return null;
  await scan();
  const karten = new Map<string, TR.CardState>();
  const fertig = nachziehen(() => kartenFaellig(aus.ersetzt, karten));
  aus.zurueck = async () => {
    let alle = true;
    for (const v of vorher) {
      const f = folder.files.find((x) => x.path === v.pfad);
      const jetzt = f && (await readFile(f));
      // inzwischen bearbeitet: nichts überschreiben
      if (!f || jetzt!.text !== v.neu) alle = false;
      else await writeFile(f, v.alt, jetzt!.lastModified);
    }
    await scan();
    if (alle) void fertig.then(() => nachziehen(() => kartenZurueck(karten)));
    return alle;
  };
  return aus;
}

/** erst wenn der Partien-Check durch ist, sonst rechnet er mit dem alten Stand weiter */
async function nachziehen(karten: () => Promise<void>) {
  while (run.busy) await new Promise((r) => setTimeout(r, 500));
  await karten().catch((e) => console.warn('Start-Repertoire:', e)); // die Datenbank meldet den Fehler selbst
  run.checkedFor = null;
  await recheck();
}
