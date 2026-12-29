// Abgleich PC ↔ Handy (Leon 15.12., Etappe 1 „Handy-Paket“): Lernstände und Repertoires als eine Datei,
// die das andere Gerät ZUSAMMENFÜHRT statt zu ersetzen. Etappe 2 (Google Drive) nutzt dieselben Regeln.
//
// Regeln:
// - Trainer-Karten: je Stellung gewinnt die zuletzt geübte; Tageszähler und Verlauf je Tag das Maximum.
// - Endspiel-Lektionen: je Übung der neuere Stand. Taktik/Endspiele aus Partien, Partien, Analysen: Vereinigung.
// - Repertoire-Dateien: Drei-Wege-Vergleich mit dem Stand des letzten Abgleichs (Prüfsumme je Datei).
//   Nur auf einem Gerät geändert → diese Fassung; auf beiden → das Paket gewinnt, die eigene Fassung landet in den Sicherungen.
//   Gelöschte Dateien werden nicht übertragen.
// - Geräte-Einstellungen (Ordner, Brettgröße, Tasten, Design, Lichess-Anmeldung) und Zwischenspeicher nie;
//   übrige Einträge nur, wenn sie hier fehlen oder (mit Zeitstempel) neuer sind.
import { staendeZusammen, type Ladestand } from './ladestand';
import { entries, get, set, del, profilWert } from './db';
import { geraetName } from './weitergeben';
export { geraetName, weitergeben } from './weitergeben';
import { folder, alleDateien, dateiAbgleichen, andereFassungSichern, repertoireLoeschen } from './files.svelte';
import { ersetzer, wiederbeleber, speicherbar, packen, lesen } from './komplettSicherung';
import type { TrainerData, CardState } from './trainer';
import { logZusammen, type Log } from './plan.svelte';
import { t, type Key } from './i18n.svelte';
import type { Grab as PartieGrab } from './games';
import { geloeschtZusammen } from './partieGeloescht';
import { zusammen as vorbZusammen } from './vorbereitung';
import { labelsZusammen, type LabelDaten } from './labels.svelte';

const FORMAT = 'horsey-analytics-paket';
const BASIS = 'sync-basis'; // { [pfad]: prüfsumme beim letzten Abgleich }
// Leon 20.12.: gelöschte Repertoires kamen über Drive immer wieder zurück. Darum merkt sich jedes Gerät, welche
// abgeglichenen Dateien hier verschwunden sind (Grabsteine), und gibt die Liste im Paket weiter.
const GRAB = 'sync-geloescht'; // { [pfad]: { h: prüfsumme beim Löschen, z: zeit } }
type Grab = Record<string, { h: string; z: number }>;

const NIE = new Set([
  'lichess-token', 'repertoire-dir', 'repertoire-intern', 'haupt-ordner', 'sich-ordner', 'brett-px', 'tasten', 'theme', 'lang',
  'optionen', 'notation-en', 'state', 'editor-goto', 'editor-place', 'an-tabs', 'es-spiel', 'fazit-nachgeholt', 'fazit-nachgeholt2', BASIS, 'sync-zuletzt',
  // unterbrochener Lauf und Ergebnis des Generators: kämen sonst nach dem Löschen über Drive zurück
  'generator-lauf', 'generator-erg',
]);
const NIE_PREFIX = ['edb', 'buch', 'bl-', 'ex|', 'ce|', 'fq|', 'wiki|', 'wiki-de|', 'zurückgesetzt|', 'sync-'];
const mitnehmen = (k: string, v: unknown) => !NIE.has(k) && !NIE_PREFIX.some((p) => k.startsWith(p)) && speicherbar(v);

export interface Paket {
  format: typeof FORMAT;
  version: 1;
  zeit: number;
  geraet: string;
  /** eindeutig je Paket; das Gerät merkt sich das zuletzt hochgeladene (Drive) */
  id?: string;
  db: [string, unknown][];
  dateien: { pfad: string; text: string; hash: string }[];
  geloescht?: { pfad: string; hash: string }[];
}

export interface Bericht {
  karten: number; // übernommene/aktualisierte Trainer-Karten
  eintraege: number; // übrige übernommene Einträge
  partien: number; // neue oder ergänzte Partien (als ein Eintrag gezählt)
  schluessel: string[]; // welche Einträge das waren (für berichtText)
  dateienNeu: number;
  dateienAktualisiert: number;
  dateienGeloescht: number;
  konflikte: string[];
}

export const berichtLeer = (): Bericht => ({ karten: 0, eintraege: 0, partien: 0, schluessel: [], dateienNeu: 0, dateienAktualisiert: 0, dateienGeloescht: 0, konflikte: [] });

const LISTEN: Record<string, Key> = {
  tactics: 'ab.taktik', endgames: 'ab.endspiele', vorteil: 'ab.vorteil', 'es-schule': 'ab.lektionen', 'es-blitz': 'ab.lektionen', analyses: 'ab.analysen', trainingsplan: 'ab.plan', 'plan-log': 'ab.plan',
  'stellungs-labels': 'ab.labels', critical: 'ab.stellungen', traps: 'ab.stellungen', weak: 'ab.stellungen', positions: 'ab.stellungen', rare: 'ab.stellungen',
  fazits: 'ab.fazits', prognose: 'ab.prognose', opponents: 'ab.gegner',
};
/** Was vom anderen Gerät kam, in Worten (Leon 22.12.: „Welche Daten übernimmt der PC vom Smartphone?“) */
export function berichtText(b: Bericht): string {
  const teile: string[] = [];
  const zahl = (n: number, eins: Key, viele: Key) => n && teile.push(t(n === 1 ? eins : viele, { n }));
  zahl(b.partien, 'ab.partie', 'ab.partien');
  zahl(b.karten, 'ab.karte', 'ab.karten');
  const reps = b.dateienNeu + b.dateienAktualisiert + b.konflikte.length;
  zahl(reps, 'ab.rep', 'ab.reps');
  zahl(b.dateienGeloescht, 'ab.repWeg', 'ab.repsWeg');
  const rest = b.schluessel.filter((k) => k !== 'games');
  for (const k of new Set(rest.map((x) => LISTEN[x] ?? 'ab.einst'))) teile.push(t(k));
  return teile.join(', ');
}

async function pruefsumme(text: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.replace(/^﻿/, '').replace(/\r\n/g, '\n')));
  return [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function lokaleDateien(): Promise<Map<string, { text: string; hash: string }>> {
  const out = new Map<string, { text: string; hash: string }>();
  if (folder.status !== 'ready') return out;
  const dec = new TextDecoder();
  for (const f of await alleDateien()) {
    if (!/\.(pgn|info)$/i.test(f.pfad)) continue;
    const text = dec.decode(f.daten);
    out.set(f.pfad, { text, hash: await pruefsumme(text) });
  }
  return out;
}

/** Abgeglichene Dateien, die hier inzwischen fehlen, als gelöscht vormerken (nur wenn der Ordner erreichbar ist). */
function grabsteineSetzen(basis: Record<string, string>, grab: Grab, lokal: Map<string, unknown>) {
  if (folder.status !== 'ready') return;
  for (const pfad of Object.keys(basis))
    if (!lokal.has(pfad)) {
      grab[pfad] = { h: basis[pfad], z: Date.now() };
      delete basis[pfad];
    }
  for (const pfad of Object.keys(grab)) if (lokal.has(pfad)) delete grab[pfad]; // wieder angelegt
}

/** Dieses Profil gleicht ab jetzt mit einem anderen Stand ab: gemeinsamer Stand und Löschliste des bisherigen gelten nicht mehr */
export async function abgleichVergessen(): Promise<void> {
  await del(BASIS);
  await del(GRAB);
}
/** Hat dieses Profil schon einmal abgeglichen? */
export const warAbgeglichen = async (profil: string) => !!Object.keys((await profilWert<object>(profil, BASIS)) ?? {}).length;

export async function paketBauen(): Promise<Paket> {
  const db: [string, unknown][] = [];
  for (const [k, v] of await entries()) if (mitnehmen(k, v)) db.push([k, v]);
  const lokal = await lokaleDateien();
  const dateien = [...lokal].map(([pfad, x]) => ({ pfad, ...x }));
  // was das andere Gerät gleich bekommt, ist der neue gemeinsame Stand
  const basis = ((await get<Record<string, string>>(BASIS)) ?? {}) as Record<string, string>;
  const grab = ((await get<Grab>(GRAB)) ?? {}) as Grab;
  grabsteineSetzen(basis, grab, lokal);
  for (const d of dateien) basis[d.pfad] = d.hash;
  await set(BASIS, basis);
  await set(GRAB, grab);
  const geloescht = Object.entries(grab).map(([pfad, g]) => ({ pfad, hash: g.h }));
  return { format: FORMAT, version: 1, id: crypto.randomUUID(), zeit: Date.now(), geraet: geraetName(), db, dateien, geloescht };
}

// Leon 22.12.: „New data from your other device“ kam, obwohl nur der PC lief: Er las sein eigenes Paket zurück und hielt
// inzwischen Gelöschtes für Neues. Die Kennung liegt in der Datenbank des Profils, geht also mit den Daten verloren;
// danach wird das Paket wieder gelesen.
const EIGENES = 'sync-paket';
const eigene = async () => [(await get<string | string[]>(EIGENES)) ?? []].flat();
export const istEigenesPaket = async (p: Paket) => !!p.id && (await eigene()).includes(p.id);
/** Vor dem Hochladen aufrufen: Schließt sich die App währenddessen, läse sie ihr Paket sonst als fremdes zurück (Leon 25.12.).
 *  Mehrere Kennungen, weil nach einem gescheiterten Hochladen noch das vorige Paket in Drive liegt. */
export const eigenesPaketMerken = async (p: Paket) => p.id && set(EIGENES, [p.id, ...(await eigene())].slice(0, 5));

/** Nur Zeiten und Häkchen des Trainingsplans: übernimmt die App im Betrieb, ohne Meldung und Neuladen (Leon 25.12.) */
export const nurPlan = (b: Bericht) =>
  !(b.karten + b.dateienNeu + b.dateienAktualisiert + b.dateienGeloescht + b.konflikte.length) && b.schluessel.every((k) => k === 'plan-log' || k === 'trainingsplan');

export async function paketAlsDatei(p: Paket): Promise<File> {
  const blob = await packen(JSON.stringify(p, ersetzer));
  const d = new Date(p.zeit);
  const z = (n: number) => String(n).padStart(2, '0');
  const name = `Horsey Analytics ${p.geraet} ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}.json.gz`;
  return new File([blob], name, { type: 'application/gzip' });
}

export async function paketLesen(f: File): Promise<Paket> {
  const o = JSON.parse(await lesen(f), wiederbeleber);
  if (o?.format !== FORMAT || !Array.isArray(o.db) || !Array.isArray(o.dateien)) throw new Error('format');
  return o as Paket;
}

// ---------- Zusammenführen ----------

export function trainerZusammen(d: TrainerData, x: TrainerData): number {
  let n = 0;
  d.karten ??= {};
  // Lernstand zurückgesetzt (Optionen › Trainer): ältere Eröffnungs-Karten gelten nicht mehr – auf keiner Seite
  const reset = Math.max(+(d.zurueckgesetzt as number) || 0, +(x.zurueckgesetzt as number) || 0);
  if (reset) {
    d.zurueckgesetzt = reset;
    for (const [k, c] of Object.entries(d.karten)) {
      if (!k.startsWith('taktik|') && (c.zuletzt ?? 0) < reset) {
        delete d.karten[k];
        n++;
      }
    }
  }
  for (const [k, c] of Object.entries(x.karten ?? {})) {
    if (reset && !k.startsWith('taktik|') && (c.zuletzt ?? 0) < reset) continue;
    const m = d.karten[k];
    if (!m || (c.zuletzt ?? 0) > (m.zuletzt ?? 0)) {
      d.karten[k] = c as CardState;
      n++;
    }
  }
  if (x.tag && d.tag?.datum === x.tag.datum) {
    for (const f of ['neu', 'richtig', 'falsch'] as const) d.tag[f] = Math.max(d.tag[f] ?? 0, x.tag[f] ?? 0);
  } else if (x.tag && (!d.tag || x.tag.datum > d.tag.datum)) d.tag = x.tag;
  for (const feld of ['verlauf', 'stand_tage'] as const) {
    const src = x[feld];
    if (!src) continue;
    const dst = (d[feld] ??= {});
    for (const [tag, werte] of Object.entries(src)) {
      const ziel = (dst[tag] ??= {});
      for (const [k, v] of Object.entries(werte)) ziel[k] = Math.max(ziel[k] ?? 0, v);
    }
  }
  if (x.verlauf_seit && (!d.verlauf_seit || x.verlauf_seit < d.verlauf_seit)) d.verlauf_seit = x.verlauf_seit;
  const sr = x.partien_sr as Record<string, number> | undefined;
  if (sr) {
    const ziel = (d.partien_sr ??= {}) as Record<string, number>;
    for (const [k, v] of Object.entries(sr)) ziel[k] = Math.max(ziel[k] ?? 0, v);
  }
  for (const [k, v] of Object.entries(x)) if (!(k in d)) d[k] = v;
  return n;
}

type Obj = Record<string, unknown>;
const istObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Map) && !(v instanceof Set);
const zeitVon = (v: unknown) => (istObj(v) ? +(v.zeit as number) || +(v.zuletzt as number) || 0 : 0);

/** Vereinigung je Schlüssel; bei beiden vorhanden gewinnt der neuere (zeit/zuletzt), sonst der eigene */
function mapZusammen(a: Obj | undefined, b: Obj | undefined, zeit: (v: unknown) => number = zeitVon): [Obj, number] {
  const out: Obj = { ...(a ?? {}) };
  let n = 0;
  for (const [k, v] of Object.entries(b ?? {})) {
    if (!(k in out) || zeit(v) > zeit(out[k])) {
      if (JSON.stringify(out[k], ersetzer) !== JSON.stringify(v, ersetzer)) n++;
      out[k] = v;
    }
  }
  return [out, n];
}

/**
 * Partien: dieselbe Partie haben oft beide Geräte (jedes lädt sie selbst von Lichess). Dann zählt nicht „wer neuer ist“,
 * sondern was schon berechnet ist: fehlende Lichess-Bewertungen, Mittelspiel-Grenze und eigene Stockfish-Werte werden
 * ergänzt (Leon 19.12.: das Handy rechnete nach dem Abgleich alles nach, was der PC schon bewertet hatte).
 */
function partienZusammen(a: Obj | undefined, b: Obj | undefined): [Obj, number, number] {
  const out: Obj = { ...(a ?? {}) };
  let n = 0;
  let nurBew = 0;
  for (const [id, v] of Object.entries(b ?? {})) {
    const hier = out[id] as Obj | undefined;
    if (!hier) {
      out[id] = v;
      n++;
      continue;
    }
    const fremd = v as Obj;
    const neu: Obj = { ...hier };
    let anders = false;
    // selbst hinzugefügte Partie: Die zuletzt geänderten Partiedaten gelten
    if ((+(fremd.geaendert as number) || 0) > (+(hier.geaendert as number) || 0)) {
      for (const f of ['meta', 'geaendert', 'farbe', 'zeit_ms', 'gegner', 'gegnerElo', 'eigeneElo', 'ergebnis', 'tempo', 'tc']) neu[f] = fremd[f];
      anders = true;
    }
    let bew = false;
    for (const f of ['evals', 'mittel', 'tc', 'dauer', 'uhr', 'aufZeit', 'opening']) {
      if (neu[f] == null && fremd[f] != null) {
        neu[f] = fremd[f];
        anders = true;
      }
    }
    const fl = fremd.evals_lokal as Record<string, number> | undefined;
    if (fl && Object.keys(fl).length) {
      const hl = { ...((neu.evals_lokal as Record<string, number>) ?? {}) };
      for (const [ply, cp] of Object.entries(fl)) {
        if (!(ply in hl)) {
          hl[ply] = cp;
          bew = true;
        }
      }
      neu.evals_lokal = hl;
    }
    if (anders || bew) out[id] = neu;
    if (anders) n++;
    else if (bew) nurBew++;
  }
  return [out, n, nurBew];
}

/** einen Eintrag zusammenführen; gibt den neuen Wert und die Zahl der Änderungen zurück (0 = nichts zu tun). Dritter Wert:
 *  Partien, zu denen nur eigene Stockfish-Werte kamen. Die rechnet das andere Gerät laufend nach, das ist keine Meldung wert. */
export function eintragZusammen(k: string, lokal: unknown, fremd: unknown): [unknown, number, number?] {
  if (lokal === undefined) return [fremd, 1];
  if ((k === 'es-schule' || k === 'es-blitz') && istObj(lokal) && istObj(fremd)) return mapZusammen(lokal, fremd);
  if ((k === 'tactics' || k === 'endgames' || k === 'vorteil') && istObj(lokal) && istObj(fremd)) {
    const out: Obj = { ...lokal };
    let n = 0;
    for (const f of ['partien', 'aufgaben', 'geloescht', 'papierkorb']) {
      if (!(f in fremd)) continue;
      if (Array.isArray(lokal[f]) || Array.isArray(fremd[f])) {
        const alt = new Set((lokal[f] as string[]) ?? []);
        const neu = [...alt, ...((fremd[f] as string[]) ?? []).filter((x) => !alt.has(x))];
        n += neu.length - alt.size;
        out[f] = neu;
      } else {
        // „zeit“ ist hier das Datum der Partie, also auf beiden Geräten gleich: es zählt, wo zuletzt geübt wurde
        const [m, d] = mapZusammen(lokal[f] as Obj, fremd[f] as Obj, k === 'tactics' ? zeitVon : (v) => (istObj(v) ? +(v.zuletzt as number) || 0 : 0));
        out[f] = m;
        n += d;
      }
    }
    if (zeitVon(fremd) > zeitVon(lokal)) out.zeit = fremd.zeit;
    return [out, n];
  }
  if (k === 'fazits' && istObj(lokal) && istObj(fremd)) {
    const [saetze, n] = mapZusammen(lokal.saetze as Obj, fremd.saetze as Obj);
    const [labels, m] = mapZusammen(lokal.labels as Obj, fremd.labels as Obj);
    return [{ saetze, labels }, n + m];
  }
  if (k === 'games' && istObj(lokal) && istObj(fremd)) {
    const [partien, n, nurBew] = partienZusammen(lokal.partien as Obj, fremd.partien as Obj);
    const out: Obj = { ...fremd, ...lokal, partien };
    for (const f of ['letzte_partie_ms', 'letzte_cc_ms', 'zuletzt_geladen']) out[f] = Math.max(+(lokal[f] as number) || 0, +(fremd[f] as number) || 0);
    if (lokal.staende || fremd.staende) out.staende = staendeZusammen(lokal.staende as Record<string, Ladestand>, fremd.staende as Record<string, Ladestand>);
    const g = geloeschtZusammen(partien, lokal.geloescht as Record<string, PartieGrab>, fremd.geloescht as Record<string, PartieGrab>);
    if (Object.keys(g.geloescht).length) out.geloescht = g.geloescht;
    // Was hier schon gelöscht war, kam gerade nur aus dem Paket und zählt nicht als neu
    const nurDrueben = Object.keys(g.geloescht).filter((id) => g.geloescht[id].weg && !(lokal.partien as Obj)?.[id] && (fremd.partien as Obj)?.[id]).length;
    return [out, n + g.weg - 2 * nurDrueben, nurBew + (g.anders ? 1 : 0)];
  }
  if (k === 'stellungs-labels' && istObj(lokal) && istObj(fremd)) return labelsZusammen(lokal as unknown as LabelDaten, fremd as unknown as LabelDaten);
  // Spieler und Vorbereitungen: am PC vorbereiten, am Handy üben (Leon 29.12.)
  if (k === 'opponents' && istObj(lokal) && istObj(fremd)) return mapZusammen(lokal, fremd);
  if (k === 'vorbereitung' && istObj(lokal) && istObj(fremd)) return vorbZusammen(lokal as never, fremd as never);
  if (k === 'plan-log' && istObj(lokal) && istObj(fremd)) return logZusammen(lokal as Log, fremd as Log);
  if (k === 'analyses' && Array.isArray(lokal) && Array.isArray(fremd)) {
    const m = new Map((lokal as { id: string; zeit?: number }[]).map((x) => [x.id, x]));
    let n = 0;
    for (const x of fremd as { id: string; zeit?: number }[]) {
      const y = m.get(x.id);
      if (!y || (x.zeit ?? 0) > (y.zeit ?? 0)) {
        m.set(x.id, x);
        n++;
      }
    }
    return [[...m.values()], n];
  }
  // alles andere (berechnete Listen, Einstellungen): nur ersetzen, wenn das fremde nachweislich neuer ist
  if (zeitVon(fremd) > zeitVon(lokal)) return [fremd, 1];
  return [lokal, 0];
}

export async function paketAnwenden(p: Paket): Promise<Bericht> {
  const bericht: Bericht = berichtLeer();
  for (const [k, fremd] of p.db) {
    if (!mitnehmen(k, fremd)) continue;
    const lokal = await get<unknown>(k);
    if (k === 'trainer') {
      const d = (lokal ?? { karten: {} }) as TrainerData;
      const n = trainerZusammen(d, fremd as TrainerData);
      if (n || !lokal) await set(k, d);
      bericht.karten += n;
      continue;
    }
    const [neu, n, nurBew] = eintragZusammen(k, lokal, fremd);
    if (n || nurBew) await set(k, neu);
    if (n) {
      bericht.eintraege++;
      bericht.schluessel.push(k);
      if (k === 'games') bericht.partien = lokal === undefined ? Object.keys((fremd as { partien?: object })?.partien ?? {}).length : n;
    }
  }
  // Dateien: Drei-Wege-Vergleich mit dem Stand des letzten Abgleichs
  const basis = ((await get<Record<string, string>>(BASIS)) ?? {}) as Record<string, string>;
  const grab = ((await get<Grab>(GRAB)) ?? {}) as Grab;
  const lokal = await lokaleDateien();
  grabsteineSetzen(basis, grab, lokal);
  // drüben gelöscht: hier auch löschen (in „Deleted repertoires“), wenn die Datei hier seitdem nicht geändert wurde
  if (folder.status === 'ready')
    for (const g of p.geloescht ?? []) {
      const hier = lokal.get(g.pfad);
      if (!hier) {
        delete basis[g.pfad];
        continue;
      }
      if (hier.hash !== g.hash && hier.hash !== basis[g.pfad]) continue; // hier geändert: eigene Fassung bleibt
      if (/\.pgn$/i.test(g.pfad)) {
        const rf = folder.files.find((x) => x.path === g.pfad);
        if (!rf || (await repertoireLoeschen(rf))) continue;
        bericht.dateienGeloescht++;
        lokal.delete(g.pfad);
        lokal.delete(g.pfad.replace(/\.pgn$/i, '.info'));
      }
      delete basis[g.pfad];
      grab[g.pfad] = { h: g.hash, z: Date.now() };
    }
  for (const f of p.dateien) {
    const hier = lokal.get(f.pfad);
    // hier gelöscht und drüben unverändert: nicht wiederherstellen
    if (!hier && grab[f.pfad] && grab[f.pfad].h === f.hash) continue;
    if (!hier && grab[f.pfad]) delete grab[f.pfad]; // drüben nach dem Löschen geändert: kommt zurück
    if (hier && hier.hash === f.hash) {
      basis[f.pfad] = f.hash;
      continue;
    }
    if (!hier) {
      await dateiAbgleichen(f.pfad, f.text);
      bericht.dateienNeu++;
    } else if (basis[f.pfad] && hier.hash === basis[f.pfad]) {
      await dateiAbgleichen(f.pfad, f.text); // nur drüben geändert
      bericht.dateienAktualisiert++;
    } else if (basis[f.pfad] && f.hash === basis[f.pfad]) {
      continue; // nur hier geändert: eigene Fassung bleibt, Basis auch
    } else {
      // auf beiden Geräten geändert (oder noch nie abgeglichen): das Paket gewinnt, die eigene Fassung kommt in die Sicherungen
      if (/\.pgn$/i.test(f.pfad)) await andereFassungSichern(f.pfad, hier.text, geraetName());
      await dateiAbgleichen(f.pfad, f.text);
      bericht.konflikte.push(f.pfad);
    }
    basis[f.pfad] = f.hash;
  }
  await set(BASIS, basis);
  await set(GRAB, grab);
  await set('sync-zuletzt', Date.now());
  return bericht;
}
