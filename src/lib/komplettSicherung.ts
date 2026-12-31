// Einstellungen › Komplett-Sicherung: alle Daten der App (Browser-Datenbank + localStorage) als eine Datei
// sichern und daraus wiederherstellen – z. B. beim Wechsel zwischen Edge und Firefox.
// Alle Profile samt Repertoires (seit 31.12.; vorher nur das offene, Repertoires nur aus dem Browser-Speicher).
// Nicht enthalten: PDFs der Bücher (zu groß), Lichess-Anmeldung (Sicherheit), Ordner-Freigaben (lassen sich nicht speichern)
// und auf Wunsch die Zwischenspeicher (Datenbank-Antworten, Wikibooks), die sich neu laden lassen.
import { entries, ersetzen, istCache, profilDb, profilWert, GLOBAL, ORDNER_KEYS } from './db';
import { aktivesProfil, profile as alleProfile, STANDARD_ID, type Profil } from './profile';
import { brauchbar } from './zusammen';
import { ersetzer, wiederbeleber } from './komplettFormat';
export { ersetzer, wiederbeleber };
import { weitergeben } from './weitergeben';
import { folder, pfadErlaubt, profilDateien, profilDateienSchreiben, zipHerunterladen } from './files.svelte';

const FORMAT = 'horsey-analytics-sicherung';
const EIGENES = 'sync-paket'; // siehe abgleich.ts; nach dem Einspielen vergessen, damit der Stand aus Drive wieder gelesen wird
/** gehört zum Gerät: Anmeldung und Stand des Abgleichs (sync-…) */
const nie = (k: string) => k === 'lichess-token' || k.startsWith('sync-');
const LS_DRIVE = 'drive-profile'; // driveProfile.ts
const BEISPIEL_ID = 'beispiel'; // beispiel.ts
/** Anmeldung bei Google (drive.svelte.ts): Zugangsdaten gehören in keine Datei, die man weitergibt */
const NIE_LS = ['drive-token', 'drive-refresh'];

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

/** Die Sicherung als Datei: alle Profile mit ihren Repertoires. ohne = Profile, deren Ordner gerade nicht erreichbar ist */
export async function bauen(mitCache: boolean): Promise<{ datei: File; eintraege: number; ohne: string[] }> {
  const auswahl = (l: [string, unknown][]) => l.filter(([k, v]) => !nie(k) && !ORDNER_KEYS.includes(k) && (mitCache || !istCache(k)) && speicherbar(v));
  const profile: ProfilSicherung[] = [];
  const ohne: string[] = [];
  let global: [string, unknown][] = [];
  for (const p of alleProfile()) {
    if (p.id === BEISPIEL_ID) continue;
    const alles = await entries(p.id);
    const kv = new Map(alles);
    const dateien = await profilDateien(kv, p.id);
    if (!dateien) ohne.push(p.id);
    const eigene = auswahl(alles);
    global = eigene.filter(([k]) => GLOBAL.has(k)); // bei jedem Profil dieselben
    const intern = kv.get('repertoire-intern');
    profile.push({ ...p, db: eigene.filter(([k]) => !GLOBAL.has(k)), dateien: dateien ?? [], ...(typeof intern === 'string' ? { ordner: intern } : {}) });
  }
  const ls: [string, string][] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (NIE_LS.includes(k)) continue;
    ls.push([k, localStorage.getItem(k) ?? '']);
  }
  const offen = aktivesProfil().id;
  const aktiv = offen === BEISPIEL_ID ? (localStorage.getItem('beispiel-vorher') ?? STANDARD_ID) : offen;
  const text = JSON.stringify({ format: FORMAT, version: 2, zeit: Date.now(), aktiv, global, ls, profile }, ersetzer);
  const blob = await packen(text);
  const d = new Date();
  const z = (n: number) => String(n).padStart(2, '0');
  const name = `Horsey Analytics Sicherung ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}.json.gz`;
  const eintraege = global.length + ls.length + profile.reduce((n, p) => n + p.db.length + p.dateien.length, 0);
  return { datei: new File([blob], name, { type: 'application/gzip' }), eintraege, ohne };
}

export function alsGesichertMerken() {
  try {
    localStorage.setItem(KS_ZULETZT, String(Date.now()));
  } catch { /* egal */ }
}

export async function sichern(mitCache: boolean): Promise<(Ergebnis & { geteilt: boolean; ohne: string[] }) | null> {
  const { datei, eintraege, ohne } = await bauen(mitCache);
  // im Teilen-Menü abgebrochen: nicht als gesichert zählen
  const art = await weitergeben(datei);
  if (art === 'abgebrochen') return null;
  alsGesichertMerken();
  return { eintraege, bytes: datei.size, geteilt: art === 'geteilt', ohne };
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

interface ProfilSicherung extends Profil {
  db: [string, unknown][];
  dateien: { pfad: string; text: string }[];
  /** Name seines Ordners im Browser-Speicher (Profile können sich einen teilen) */
  ordner?: string;
}
export interface Sicherung {
  zeit: number;
  aktiv: string;
  /** Einstellungen für alle Profile */
  global: [string, unknown][];
  ls: [string, string][];
  profile: ProfilSicherung[];
}

const paare = (x: unknown): x is [string, unknown][] => Array.isArray(x) && x.every((e) => Array.isArray(e) && typeof e[0] === 'string');
/** Prüft die Datei und gibt zurück, was drin ist (vor der Rückfrage) */
export async function pruefen(f: File): Promise<Sicherung> {
  const o = JSON.parse(await lesen(f), wiederbeleber);
  if (o?.format !== FORMAT) throw new Error('format');
  let s: Sicherung = o;
  if (o.version !== 2) {
    // Bis 31.12.: nur das damals offene Profil, aber in localStorage die Liste aller Profile
    if (!paare(o.db)) throw new Error('format');
    const ls = (o.ls ?? []) as [string, string][];
    let liste: { aktiv?: string; liste?: Profil[] } = {};
    try {
      liste = JSON.parse(ls.find(([k]) => k === 'profile')?.[1] ?? '{}') ?? {};
    } catch { /* dann das Standardprofil */ }
    const p = liste.liste?.find((x) => x.id === liste.aktiv) ?? { id: STANDARD_ID, name: '' };
    const intern = o.db.find(([k]: [string]) => k === 'repertoire-intern')?.[1];
    s = {
      zeit: o.zeit, aktiv: p.id, ls,
      global: o.db.filter(([k]: [string]) => GLOBAL.has(k)),
      profile: [{ id: p.id, name: p.name, db: o.db.filter(([k]: [string]) => !GLOBAL.has(k)), dateien: o.dateien ?? [], ...(typeof intern === 'string' ? { ordner: intern } : {}) }],
    };
  }
  const gut = paare(s.global) && paare(s.ls) && s.ls.every(([, v]) => typeof v === 'string') && Array.isArray(s.profile) && s.profile.length > 0;
  if (!gut || !s.profile.every((p) => typeof p?.id === 'string' && /^[\w-]+$/.test(p.id) && typeof p.name === 'string' && paare(p.db) && Array.isArray(p.dateien) && p.dateien.every((d) => pfadErlaubt(d?.pfad) && typeof d.text === 'string')))
    throw new Error('format');
  // Zugangsdaten und Ordner gehören zum Gerät, der Stand des Abgleichs auch: Mit fremdem Stand hielte der nächste
  // Abgleich fehlende Dateien für gelöscht und löschte sie auf allen Geräten
  const eintraege = (l: [string, unknown][]) => l.filter(([k]) => !nie(k) && !ORDNER_KEYS.includes(k)).map(([k, v]): [string, unknown] => [k, brauchbar(k, v)]).filter(([, v]) => v !== undefined);
  return {
    zeit: s.zeit, aktiv: s.aktiv, ls: s.ls.filter(([k]) => !NIE_LS.includes(k)),
    global: eintraege(s.global).filter(([k]) => GLOBAL.has(k)),
    profile: s.profile.map((p) => ({ ...p, db: eintraege(p.db).filter(([k]) => !GLOBAL.has(k)) })),
  };
}

/** Das Wiederherstellen ging nicht; alle Daten sind wie vorher */
export class NichtsGeaendert extends Error {
  constructor(public grund: unknown) {
    super(String(grund));
  }
}

/** Drive-Zuordnung und Profilliste: Profile, die es nur auf diesem Gerät gibt, bleiben */
function listenZusammen(s: Sicherung): [string, string][] {
  const da = new Set(s.profile.map((p) => p.id));
  const uebrig = alleProfile().filter((p) => !da.has(p.id));
  const liste = [...s.profile.map(({ id, name }) => ({ id, name })), ...uebrig].sort((a, b) => Number(b.id === STANDARD_ID) - Number(a.id === STANDARD_ID));
  const lies = (x?: string | null): Record<string, unknown> => {
    try {
      return JSON.parse(x ?? '{}') ?? {};
    } catch {
      return {};
    }
  };
  const hier = lies(localStorage.getItem(LS_DRIVE));
  const dort = lies(s.ls.find(([k]) => k === LS_DRIVE)?.[1]);
  const drive = { ...Object.fromEntries(Object.entries(dort).filter(([id]) => da.has(id))), ...Object.fromEntries(uebrig.filter((p) => hier[p.id]).map((p) => [p.id, hier[p.id]])) };
  const aktiv = da.has(s.aktiv) ? s.aktiv : s.profile[0].id;
  return [['profile', JSON.stringify({ aktiv, liste })], ...(Object.keys(drive).length ? [[LS_DRIVE, JSON.stringify(drive)] as [string, string]] : [])];
}

/** Ersetzt die Daten aller gesicherten Profile; Lichess-Anmeldung, Ordner-Freigaben und Abgleich-Stand bleiben.
 *  Gibt an, ob Repertoires als ZIP heruntergeladen wurden, weil das Profil hier einen eigenen Ordner hat. */
export async function wiederherstellen(s: Sicherung): Promise<{ zip: boolean }> {
  const ohneCache = !s.profile.some((p) => p.db.some(([k]) => istCache(k))); // Sicherung ohne Zwischenspeicher: vorhandenen behalten
  const behalten = (k: string, v: unknown) => (nie(k) && k !== EIGENES) || ORDNER_KEYS.includes(k) || (ohneCache && istCache(k)) || !speicherbar(v);
  const teile: Parameters<typeof ersetzen>[1] = s.profile.map((p) => ({ id: p.id, db: p.id === STANDARD_ID ? [...p.db, ...s.global] : p.db }));
  if (!s.profile.some((p) => p.id === STANDARD_ID)) teile.push({ id: STANDARD_ID, nur: 'global', db: s.global });
  // Erst localStorage, dann die Datenbanken. Scheitert eines davon, gilt überall wieder der alte Stand (Fund 13)
  const lsAlt = Object.entries({ ...localStorage }) as [string, string][];
  const lsSetzen = (l: [string, string][]) => {
    localStorage.clear();
    for (const [k, v] of l) localStorage.setItem(k, v);
  };
  try {
    const listen = listenZusammen(s);
    lsSetzen([...s.ls.filter(([k]) => !['profile', LS_DRIVE, 'beispiel-vorher', 'beispiel-weg'].includes(k)), ...listen, ...lsAlt.filter(([k]) => NIE_LS.includes(k))]);
    await ersetzen(behalten, teile);
  } catch (e) {
    lsSetzen(lsAlt);
    throw new NichtsGeaendert(e);
  }
  // Repertoires: in den Browser-Speicher. Ein eigener Ordner bleibt, wie er ist; weicht er ab, gibt es sie als ZIP.
  const zip: { pfad: string; daten: Uint8Array }[] = [];
  for (const p of s.profile) {
    if (!p.dateien.length) continue;
    const kv = new Map<string, unknown>();
    for (const k of ORDNER_KEYS) kv.set(k, await profilWert(p.id, k));
    if (folder.picker && kv.get('repertoire-dir')) {
      const da = new Map((await profilDateien(kv, p.id))?.map((d) => [d.pfad, d.text]));
      const vor = s.profile.length > 1 ? `${(p.name || 'Standard').replace(/[<>:"/\\|?*]/g, '_')}/` : '';
      const anders = p.dateien.filter((d) => da.get(d.pfad) !== d.text);
      zip.push(...anders.map((d) => ({ pfad: vor + d.pfad, daten: new TextEncoder().encode(d.text) })));
    } else await (await profilDb(p.id)).put('kv', await profilDateienSchreiben(p.id, p.dateien, p.ordner), 'repertoire-intern');
  }
  if (zip.length) await zipHerunterladen(zip);
  return { zip: !!zip.length };
}
