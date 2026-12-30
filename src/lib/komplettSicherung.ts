// Einstellungen › Komplett-Sicherung: alle Daten der App (Browser-Datenbank + localStorage) als eine Datei
// sichern und daraus wiederherstellen – z. B. beim Wechsel zwischen Edge und Firefox.
// Nicht enthalten: Lichess-Anmeldung (Sicherheit), Ordner-Freigaben (lassen sich nicht speichern)
// und auf Wunsch die Zwischenspeicher (Datenbank-Antworten, Wikibooks), die sich neu laden lassen.
import { entries, get, set, del, keys } from './db';
import { weitergeben } from './weitergeben';
import { folder, alleDateien, dateienSchreiben, zipHerunterladen } from './files.svelte';

const FORMAT = 'horsey-analytics-sicherung';
// sync-geraet: Eine Sicherung auf einem zweiten Gerät eingelesen, wären sonst beide für den Abgleich dasselbe
const NIE = new Set(['lichess-token', 'sync-geraet']);
/** Anmeldung bei Google (drive.svelte.ts): Zugangsdaten gehören in keine Datei, die man weitergibt */
const NIE_LS = ['drive-token', 'drive-refresh'];
const istCache = (k: string) => k.startsWith('ex|') || k.startsWith('ce|') || k.startsWith('fq|') || k.startsWith('wiki|');

// JSON kann keine Map/Set/Date – als markierte Objekte ablegen
export function ersetzer(_k: string, v: unknown): unknown {
  if (v instanceof Map) return { __t: 'Map', v: [...v] };
  if (v instanceof Set) return { __t: 'Set', v: [...v] };
  if (v instanceof Date) return { __t: 'Date', v: v.toISOString() };
  return v;
}
export function wiederbeleber(_k: string, v: unknown): unknown {
  if (v && typeof v === 'object' && '__t' in (v as object)) {
    const o = v as { __t: string; v: unknown };
    if (o.__t === 'Map') return new Map(o.v as [unknown, unknown][]);
    if (o.__t === 'Set') return new Set(o.v as unknown[]);
    if (o.__t === 'Date') return new Date(o.v as string);
  }
  return v;
}
/** Werte, die sich nicht als Datei speichern lassen (Ordner-Griffe, Dateien …) */
export function speicherbar(v: unknown, tiefe = 0): boolean {
  if (v === null || typeof v !== 'object') return typeof v !== 'function';
  if (typeof FileSystemHandle !== 'undefined' && v instanceof FileSystemHandle) return false;
  if (v instanceof Blob) return false;
  if (tiefe > 3) return true;
  if (v instanceof Map) return [...v.values()].every((x) => speicherbar(x, tiefe + 1));
  if (Array.isArray(v)) return v.slice(0, 50).every((x) => speicherbar(x, tiefe + 1));
  return Object.values(v as object).every((x) => speicherbar(x, tiefe + 1));
}

// ---- Erinnerung (Leon 13.12.): Daten liegen nur im Browser – regelmäßig an die Komplett-Sicherung erinnern
const KS_ZULETZT = 'ks-zuletzt';
const KS_SPAETER = 'ks-spaeter';
const KS_ERSTER = 'ks-erster-start';
const TAG = 86400000;
/** alle 7 Tage erinnern; neue Nutzer erst ab dem 3. Tag, „Später“ schiebt 3 Tage */
export const ERINNERN_TAGE = 7;

const zahl = (k: string) => +(localStorage.getItem(k) ?? 0) || 0;
export const zuletztGesichert = (): number => zahl(KS_ZULETZT);

export function erinnerungFaellig(jetzt = Date.now()): boolean {
  try {
    if (!zahl(KS_ERSTER)) localStorage.setItem(KS_ERSTER, String(jetzt));
    if (jetzt - zahl(KS_ERSTER) < 2 * TAG) return false;
    if (jetzt < zahl(KS_SPAETER)) return false;
    return jetzt - zuletztGesichert() > ERINNERN_TAGE * TAG;
  } catch {
    return false;
  }
}
export function spaeter(tage = 3) {
  try {
    localStorage.setItem(KS_SPAETER, String(Date.now() + tage * TAG));
  } catch { /* egal */ }
}

export interface Ergebnis {
  eintraege: number;
  bytes: number;
}

/** Die Sicherung als Datei */
export async function bauen(mitCache: boolean): Promise<{ datei: File; eintraege: number }> {
  const db: [string, unknown][] = [];
  for (const [k, v] of await entries()) {
    if (NIE.has(k) || (!mitCache && istCache(k)) || !speicherbar(v)) continue;
    db.push([k, v]);
  }
  const ls: [string, string][] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (NIE_LS.includes(k)) continue;
    ls.push([k, localStorage.getItem(k) ?? '']);
  }
  // Firefox: Repertoires liegen im Browser-Speicher → mitsichern
  const dec = new TextDecoder();
  const dateien = folder.intern ? (await alleDateien()).map((f) => ({ pfad: f.pfad, text: dec.decode(f.daten) })) : [];
  const text = JSON.stringify({ format: FORMAT, version: 1, zeit: Date.now(), db, ls, dateien }, ersetzer);
  const blob = await packen(text);
  const d = new Date();
  const z = (n: number) => String(n).padStart(2, '0');
  const name = `Horsey Analytics Sicherung ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}.json.gz`;
  return { datei: new File([blob], name, { type: 'application/gzip' }), eintraege: db.length + ls.length + dateien.length };
}

export function alsGesichertMerken() {
  try {
    localStorage.setItem(KS_ZULETZT, String(Date.now()));
  } catch { /* egal */ }
}

export async function sichern(mitCache: boolean): Promise<(Ergebnis & { geteilt: boolean }) | null> {
  const { datei, eintraege } = await bauen(mitCache);
  // im Teilen-Menü abgebrochen: nicht als gesichert zählen
  const art = await weitergeben(datei);
  if (art === 'abgebrochen') return null;
  alsGesichertMerken();
  return { eintraege, bytes: datei.size, geteilt: art === 'geteilt' };
}

export async function packen(text: string): Promise<Blob> {
  if (typeof CompressionStream === 'undefined') return new Blob([text], { type: 'application/json' });
  const s = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(s).blob();
}
export async function lesen(f: File): Promise<string> {
  const kopf = new Uint8Array(await f.slice(0, 2).arrayBuffer());
  if (kopf[0] === 0x1f && kopf[1] === 0x8b) return new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return f.text();
}

/** Prüft die Datei und gibt zurück, was drin ist (vor der Rückfrage) */
export interface Sicherung {
  zeit: number;
  db: [string, unknown][];
  ls: [string, string][];
  dateien: { pfad: string; text: string }[];
}
export async function pruefen(f: File): Promise<Sicherung> {
  const o = JSON.parse(await lesen(f), wiederbeleber);
  if (o?.format !== FORMAT || !Array.isArray(o.db)) throw new Error('format');
  return { zeit: o.zeit, db: o.db, ls: o.ls ?? [], dateien: o.dateien ?? [] };
}

/** Ersetzt alle Daten durch die Sicherung; Lichess-Anmeldung und Ordner-Freigaben bleiben */
export async function wiederherstellen(s: Sicherung): Promise<void> {
  const behalten = new Map<string, unknown>();
  const ohneCache = !s.db.some(([k]) => istCache(k)); // Sicherung ohne Zwischenspeicher: vorhandenen behalten
  for (const k of await keys()) {
    const v = await get(k);
    if (NIE.has(k) || (ohneCache && istCache(k)) || !speicherbar(v)) behalten.set(k, v);
  }
  for (const k of await keys()) if (!behalten.has(k)) await del(k);
  for (const [k, v] of s.db) if (!behalten.has(k)) await set(k, v);
  const angemeldet = NIE_LS.map((k) => [k, localStorage.getItem(k)] as const);
  localStorage.clear();
  for (const [k, v] of s.ls) if (!NIE_LS.includes(k)) localStorage.setItem(k, v);
  for (const [k, v] of angemeldet) if (v) localStorage.setItem(k, v);
  // Repertoire-Dateien aus einer Firefox-Sicherung: im Browser-Speicher ablegen, in Edge/Chrome als ZIP anbieten
  if (s.dateien.length) {
    if (!folder.picker) await dateienSchreiben(s.dateien);
    else {
      const enc = new TextEncoder();
      await zipHerunterladen(s.dateien.map((f) => ({ pfad: f.pfad, daten: enc.encode(f.text) })));
    }
  }
}
