// Repertoire-Ordner auf deinem Rechner (File System Access API, Edge/Chrome).
// Die Freigabe wird in der Browser-Datenbank gemerkt; nach einem Neustart fragt der Browser
// einmal per Klick nach, ob der Zugriff weiter gelten soll.
import { aktivesProfil, STANDARD_ID } from './profile';
import { get, set, del } from './db';
import { weitergeben } from './weitergeben';
import { dateiSchreiben } from './dateiSchreiben';
import { fehlerText } from './netz';

type Perm = 'granted' | 'denied' | 'prompt';
interface PermHandle {
  queryPermission(o: { mode: 'readwrite' }): Promise<Perm>;
  requestPermission(o: { mode: 'readwrite' }): Promise<Perm>;
}
declare global {
  interface Window {
    showDirectoryPicker?: (o?: { id?: string; mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }
}

export interface RepFile {
  /** Pfad relativ zum Repertoire-Ordner, z. B. "Weiß/Sizilianisch.pgn" */
  path: string;
  name: string;
  handle: FileSystemFileHandle;
  dirHandle: FileSystemDirectoryHandle;
}

const PICKER = typeof window !== 'undefined' && 'showDirectoryPicker' in window;
// Firefox/Safari: kein Ordnerzugriff → Repertoires im privaten Dateispeicher des Browsers (OPFS)
const OPFS = typeof navigator !== 'undefined' && !!navigator.storage?.getDirectory;

export const folder = $state({
  /** Repertoires nutzbar (eigener Ordner oder Browser-Speicher) */
  supported: PICKER || OPFS,
  /** echter Ordner auf dem Rechner wählbar (Edge/Chrome) */
  picker: PICKER,
  /** Repertoires liegen im Browser-Speicher (Firefox) */
  intern: false,
  name: '',
  status: 'none' as 'none' | 'needs-permission' | 'ready',
  files: [] as RepFile[],
  /** erster Blick nach dem Start ist fertig; vorher heißt „none“ noch nichts */
  gelesen: false,
  /** Namen der Dateien, die sich zuletzt nicht lesen ließen (repertoires.ts); ihre Stellungen fehlen überall */
  unlesbar: [] as string[],
});

/** zählt jede Änderung an Repertoire-Dateien (Schreiben, neu einlesen) – Reiter im Speicher laden danach neu */
export const dateiStand = $state({ n: 0 });

let dir: FileSystemDirectoryHandle | null = null;
/** Kennzeichen des Ordners für den Abgleich: ein anderer Ordner heißt nicht, dass der Inhalt des alten gelöscht wurde */
export const aktuellerOrdner = (): FileSystemDirectoryHandle | string | null => (folder.intern ? 'intern:' + (dir?.name ?? '') : dir);
/** Es gibt einen eigenen Ordner, aber die App kommt (noch) nicht heran, etwa vor der Freigabe nach einem Neustart. Dann
 *  darf nichts so aussehen, als wären die Repertoires gelöscht, und nichts in den Browser-Speicher ausweichen. */
export const ordnerGesperrt = () => !folder.intern && !!dir && folder.status !== 'ready';
const BACKUP_DIR = 'Web-Backups';

export async function initFolder() {
  try {
    await ordnerOeffnen();
  } finally {
    folder.gelesen = true;
  }
}
async function ordnerOeffnen() {
  if (!PICKER) {
    if (OPFS && (await get<boolean | string>('repertoire-intern'))) await internAn();
    return;
  }
  dir = (await get<FileSystemDirectoryHandle>('repertoire-dir')) ?? null;
  // auch in Edge/Chrome kann man ohne Ordner im Browser-Speicher arbeiten (Einstieg ohne Ordner)
  if (!dir) {
    if (OPFS && (await get<boolean | string>('repertoire-intern'))) await internAn();
    return;
  }
  folder.name = dir.name;
  const h = dir as unknown as Partial<PermHandle>;
  const p = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'granted';
  if (p === 'granted') await scan();
  else folder.status = 'needs-permission';
}

let speicherTest: Promise<boolean> | null = null;
/** Lässt der Browser Dateien speichern? Firefox und Safari sperren das im privaten Fenster (Leon 22.12.). */
export const speicherGeht = () => (speicherTest ??= OPFS ? navigator.storage.getDirectory().then(() => true, () => false) : Promise.resolve(false));

/** Browser-Speicher als Repertoire-Ordner einschalten (Ordner „Repertoires“ im OPFS) */
async function internAn(scannen = true) {
  const root = await navigator.storage.getDirectory();
  // je Profil ein eigener Ordner im Browser-Speicher; true = alter Stand (Standardprofil)
  const alt = await get<boolean | string>('repertoire-intern');
  const pid = aktivesProfil().id;
  const name = typeof alt === 'string' ? alt : alt === true ? 'Repertoires' : speicherName(pid);
  dir = await root.getDirectoryHandle(name, { create: true });
  await set('repertoire-intern', name);
  folder.intern = true;
  folder.name = 'Browser';
  if (scannen) await scan();
}

/** Ohne Ordner anfangen (Leon 13.12., „Einstieg in 30 Sekunden“): Repertoires im Browser-Speicher */
export async function browserSpeicher() {
  if (!OPFS) return false;
  await internAn(true);
  return true;
}

/** Repertoires aus dem Browser-Speicher in einen echten Ordner verschieben (Ordnerzugriff erst beim Speichern) */
export async function inOrdnerVerschieben(): Promise<number> {
  if (!PICKER || !folder.intern || !window.showDirectoryPicker) return 0;
  const dateien = await alleDateien();
  const ziel = await window.showDirectoryPicker({ id: 'repertoires', mode: 'readwrite' });
  let n = 0;
  for (const f of dateien) {
    const teile = f.pfad.split('/');
    const name = teile.pop()!;
    let d = ziel;
    for (const t of teile) d = await d.getDirectoryHandle(t, { create: true });
    // vorhandene Dateien im Ordner nicht überschreiben
    let vorhanden = true;
    try {
      await d.getFileHandle(name);
    } catch {
      vorhanden = false;
    }
    if (vorhanden) continue;
    await dateiSchreiben(await d.getFileHandle(name, { create: true }), f.daten);
    n++;
  }
  dir = ziel;
  await set('repertoire-dir', ziel);
  await set('sync-ordner', ziel); // dieselben Dateien an neuem Ort: der Abgleich vergleicht weiter wie bisher
  await del('repertoire-intern');
  folder.intern = false;
  folder.name = ziel.name;
  await scan();
  return n;
}

/** Firefox: PGN-Dateien (auch ein ganzer Ordner) in den Browser-Speicher kopieren; gleiche Namen werden ersetzt */
export async function importieren(dateien: File[]): Promise<number> {
  if (!folder.intern) await internAn(false);
  if (!dir) return 0;
  let n = 0;
  for (const f of dateien) {
    const rel = (f.webkitRelativePath || f.name).split('/');
    if (f.webkitRelativePath) rel.shift(); // gewählter Ordner selbst
    const name = rel.pop()!;
    if (!/\.(pgn|info)$/i.test(name) || rel.includes(BACKUP_DIR)) continue;
    let d = dir;
    for (const teil of rel) d = await d.getDirectoryHandle(teil, { create: true });
    const h = await d.getFileHandle(name, { create: true });
    await dateiSchreiben(h, await f.arrayBuffer());
    if (/\.pgn$/i.test(name)) n++;
  }
  await scan();
  return n;
}

/** Alle Dateien des Repertoire-Ordners (ohne Web-Backups) mit Pfad */
export async function alleDateien(von = dir, nur?: RegExp): Promise<{ pfad: string; daten: Uint8Array; zeit: number }[]> {
  const out: { pfad: string; daten: Uint8Array; zeit: number }[] = [];
  if (!von) return out;
  async function walk(d: FileSystemDirectoryHandle, prefix: string) {
    for await (const [n, h] of d as unknown as AsyncIterable<[string, FileSystemHandle]>) {
      if (h.kind === 'directory') {
        if (n !== BACKUP_DIR) await walk(h as FileSystemDirectoryHandle, `${prefix}${n}/`);
      } else if (!nur || nur.test(n)) {
        const { wert, file: f } = await frischLesen(h as FileSystemFileHandle, (x) => x.arrayBuffer());
        out.push({ pfad: prefix + n, daten: new Uint8Array(wert), zeit: f.lastModified });
      }
    }
  }
  await walk(von, '');
  return out;
}

const REP_DATEI = /\.(pgn|info)$/i;
const speicherName = (profil: string) => (profil === STANDARD_ID ? 'Repertoires' : 'Repertoires ' + profil);
/** Repertoires eines Profils für die Komplett-Sicherung; null = sein Ordner ist gerade nicht erreichbar */
export async function profilDateien(kv: Map<string, unknown>, profil: string): Promise<{ pfad: string; text: string }[] | null> {
  const eigener = PICKER ? (kv.get('repertoire-dir') as FileSystemDirectoryHandle | undefined) : undefined;
  const intern = kv.get('repertoire-intern');
  if (!eigener && !intern) return [];
  try {
    if (eigener && !(await erlaubt(eigener, false))) return null;
    const d = eigener ?? (await (await navigator.storage.getDirectory()).getDirectoryHandle(typeof intern === 'string' ? intern : 'Repertoires'));
    const dec = new TextDecoder();
    return (await alleDateien(d, REP_DATEI)).map((f) => ({ pfad: f.pfad, text: dec.decode(f.daten) }));
  } catch (e) {
    if (!eigener && (e as Error)?.name === 'NotFoundError') return []; // Browser-Speicher nie benutzt
    return null;
  }
}
/** Pfad aus einer fremden Datei: nur Dateien, die in einen Repertoire-Ordner gehören */
export const pfadErlaubt = (p: unknown): p is string => typeof p === 'string' && REP_DATEI.test(p) && p.split('/').every((x) => x.trim() && x !== '.' && x !== '..' && !x.includes('\\'));

/** Repertoires in den Browser-Speicher eines Profils zurückspielen; gibt den Namen des Ordners zurück */
export async function profilDateienSchreiben(profil: string, dateien: { pfad: string; text: string }[], ordner?: string): Promise<string> {
  const name = ordner && /^Repertoires( [\w-]+)?$/.test(ordner) ? ordner : speicherName(profil);
  await schreibeIn(await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true }), dateien);
  return name;
}
async function schreibeIn(ziel: FileSystemDirectoryHandle, dateien: { pfad: string; text: string }[]) {
  for (const f of dateien) {
    const teile = f.pfad.split('/');
    const name = teile.pop()!;
    let d = ziel;
    for (const t of teile) d = await d.getDirectoryHandle(t, { create: true });
    await dateiSchreiben(await d.getFileHandle(name, { create: true }), f.text);
  }
}

/** Dateien in den Browser-Speicher schreiben */
export async function dateienSchreiben(dateien: { pfad: string; text: string }[], inAktuellen = false) {
  // inAktuellen: in den gerade benutzten Ordner schreiben (Einstieg), sonst in den Browser-Speicher
  if (!folder.intern && !(inAktuellen && dir && folder.status === 'ready')) await internAn(false);
  if (!dir) return;
  await schreibeIn(dir, dateien);
  await scan();
}

/** Alle Repertoire-Dateien als ZIP herunterladen */
export async function zipHerunterladen(dateien?: { pfad: string; daten: Uint8Array; zeit?: number }[]) {
  const { zip } = await import('./zip');
  const blob = zip(dateien ?? (await alleDateien()));
  await weitergeben(new File([blob], 'Repertoires.zip', { type: 'application/zip' }));
}

export async function chooseFolder() {
  if (!PICKER) {
    if (OPFS) await internAn();
    return;
  }
  if (!window.showDirectoryPicker) return;
  dir = await window.showDirectoryPicker({ id: 'repertoires', mode: 'readwrite' });
  await set('repertoire-dir', dir);
  folder.name = dir.name;
  await scan();
}

export async function regrant() {
  if (!dir) return;
  const p = await (dir as unknown as PermHandle).requestPermission({ mode: 'readwrite' });
  if (p === 'granted') await scan();
}

export async function forgetFolder() {
  await del('repertoire-dir');
  await del('repertoire-intern'); // Dateien im Browser-Speicher bleiben, nur die Nutzung endet
  folder.intern = false;
  dir = null;
  folder.name = '';
  folder.status = 'none';
  folder.files = [];
}

/** Wie im alten Programm: jede .pgn (auch in Unterordnern) außer Builder-Dateien,
 *  „(without rare)“-Kopien und Dateien, deren .info sie nicht als Repertoire führt. */
export async function scan() {
  if (!dir) return;
  const out: RepFile[] = [];
  async function walk(d: FileSystemDirectoryHandle, prefix: string) {
    const entries: [string, FileSystemHandle][] = [];
    for await (const e of (d as unknown as AsyncIterable<[string, FileSystemHandle]>)) entries.push(e);
    const names = new Set(entries.map(([n]) => n));
    for (const [n, h] of entries) {
      if (h.kind === 'directory') {
        if (n !== BACKUP_DIR) await walk(h as FileSystemDirectoryHandle, `${prefix}${n}/`);
        continue;
      }
      if (!n.toLowerCase().endsWith('.pgn')) continue;
      const stem = n.slice(0, -4);
      if (stem.startsWith('Repertoire-Builder ') || stem.endsWith(' (without rare)') || stem.endsWith(' (ohne seltene)')) continue;
      if (names.has(`${stem}.info`)) {
        try {
          const info = JSON.parse(await (await d.getFileHandle(`${stem}.info`)).getFile().then((f) => f.text()));
          if ((info.type ?? 'repertoire') !== 'repertoire') continue;
        } catch {
          /* kaputte .info: Datei zählt */
        }
      }
      out.push({ path: prefix + n, name: stem, handle: h as FileSystemFileHandle, dirHandle: d });
    }
  }
  await walk(dir, '');
  out.sort((a, b) => a.path.localeCompare(b.path, 'de'));
  folder.files = out;
  dateiStand.n++;
  folder.status = 'ready';
}

export interface Loaded {
  text: string;
  /** Kennzahl des Inhalts für writeFile. Früher der Zeitstempel der Datei: Safari kennt davon nur ganze Sekunden, zwei
   *  Änderungen in derselben Sekunde sahen gleich aus. */
  stand: number;
  /** Zeitstempel der Datei */
  geaendert: number;
}

/** Kennzahl eines Textes (cyrb53) */
function textStand(s: string): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}
const ohneBom = (s: string) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

/**
 * Datei lesen, robust gegen gleichzeitiges Schreiben: Chrome wirft „InvalidStateError … state had changed
 * since it was read from disk“, wenn die Datei zwischen getFile() und dem Lesen geändert wurde (z. B. Editor
 * speichert, während der Abgleich oder eine Auswertung liest; Leon 19.12.). Dann frisch holen und nochmal.
 */
export async function frischLesen<T>(handle: FileSystemFileHandle, lesen: (f: File) => Promise<T>): Promise<{ wert: T; file: File }> {
  let fehler: unknown;
  for (let i = 0; i < 4; i++) {
    const file = await handle.getFile();
    try {
      return { wert: await lesen(file), file };
    } catch (e) {
      fehler = e;
      const n = (e as DOMException)?.name;
      if (n !== 'InvalidStateError' && n !== 'NotReadableError' && n !== 'NotFoundError') throw e;
      await new Promise((r) => setTimeout(r, 40 * (i + 1)));
    }
  }
  throw fehler;
}

export async function readFile(f: RepFile): Promise<Loaded> {
  const { wert, file } = await frischLesen(f.handle, (x) => x.text());
  const text = ohneBom(wert);
  return { text, stand: textStand(text), geaendert: file.lastModified };
}

const backedUp = new Set<string>();

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

export class ChangedOutside extends Error {}

/**
 * Schreibt eine Repertoire-Datei. Vorher einmal je Sitzung eine Sicherung nach
 * „Web-Backups/<Name>/<Name> Datum.pgn.bak“ (die Endung .bak sieht das alte Programm nicht als Repertoire).
 * Wurde die Datei inzwischen von außen geändert (z. B. im alten Programm), wird nichts geschrieben.
 */
export async function writeFile(f: RepFile, text: string, erwartet: number, immerSichern = false): Promise<number> {
  const { wert: alt } = await frischLesen(f.handle, (x) => x.arrayBuffer());
  if (textStand(new TextDecoder().decode(alt)) !== erwartet) throw new ChangedOutside(f.path);
  const root = immerSichern || !backedUp.has(f.path) ? await backupRoot() : null;
  if (root) {
    const sub = await root.getDirectoryHandle(sicherungsName(f.path), { create: true });
    const bak = await sub.getFileHandle(`${f.name} ${stamp()}.pgn.bak`, { create: true });
    await dateiSchreiben(bak, alt);
    backedUp.add(f.path);
  }
  await dateiSchreiben(f.handle, text);
  dateiStand.n++;
  // so, wie es beim Lesen zurückkommt
  return textStand(new TextDecoder().decode(new TextEncoder().encode(text)));
}

/** Zeitpunkt der neuesten Sicherung im Unterordner „Web-Backups“ (0 = keine) – für die Startseite. */
export async function newestBackup(): Promise<number> {
  if (!dir || folder.status !== 'ready') return 0;
  let neu = 0;
  try {
    const root = await backupRoot(false);
    if (!root) return 0;
    const walk = async (d: FileSystemDirectoryHandle) => {
      for await (const [, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
        if (h.kind === 'directory') await walk(h as FileSystemDirectoryHandle);
        else neu = Math.max(neu, (await (h as FileSystemFileHandle).getFile()).lastModified);
      }
    };
    await walk(root);
  } catch {
    /* noch keine Sicherung */
  }
  return neu;
}

// ---------------------------------------------------------------- Ordner und Sicherungskopien (Optionen)
// „Ordner für deine Dateien“ (haupt-ordner) und „Ordner für Sicherungen“ (sich-ordner) wie im alten Programm.
// Sicherungen: eigener Ordner, sonst „Repertoire Backups“ im Ordner für deine Dateien, sonst „Web-Backups“ im Repertoire-Ordner.

export const extraOrdner = $state({ haupt: '', sich: '', hauptZugriff: true, sichZugriff: true });

async function erlaubt(h: FileSystemDirectoryHandle, fragen: boolean): Promise<boolean> {
  const p = h as unknown as Partial<PermHandle>;
  if (!p.queryPermission) return true;
  if ((await p.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return fragen && p.requestPermission ? (await p.requestPermission({ mode: 'readwrite' })) === 'granted' : false;
}

export async function loadExtraOrdner() {
  const h = await get<FileSystemDirectoryHandle>('haupt-ordner');
  const s = await get<FileSystemDirectoryHandle>('sich-ordner');
  extraOrdner.haupt = h?.name ?? '';
  extraOrdner.sich = s?.name ?? '';
  extraOrdner.hauptZugriff = !h || (await erlaubt(h, false));
  extraOrdner.sichZugriff = !s || (await erlaubt(s, false));
}

/** Ordner wählen (art „haupt“ oder „sich“); leer lassen = zurücksetzen */
export async function chooseExtraOrdner(art: 'haupt' | 'sich', leeren = false) {
  const key = art === 'haupt' ? 'haupt-ordner' : 'sich-ordner';
  if (leeren) await del(key);
  else {
    if (!window.showDirectoryPicker) return;
    const h = await window.showDirectoryPicker({ id: key, mode: 'readwrite' });
    await set(key, h);
  }
  await loadExtraOrdner();
}

export async function extraZugriff() {
  for (const key of ['haupt-ordner', 'sich-ordner']) {
    const h = await get<FileSystemDirectoryHandle>(key);
    if (h) await erlaubt(h, true);
  }
  await loadExtraOrdner();
}

/** Ordner für deine Dateien (null = keiner gewählt oder kein Zugriff) */
export async function hauptOrdner(fragen = false): Promise<FileSystemDirectoryHandle | null> {
  const h = await get<FileSystemDirectoryHandle>('haupt-ordner');
  return h && (await erlaubt(h, fragen)) ? h : null;
}

async function backupRoot(anlegen = true): Promise<FileSystemDirectoryHandle | null> {
  try {
    const s = await get<FileSystemDirectoryHandle>('sich-ordner');
    if (s) return (await erlaubt(s, false)) ? s : null;
    const h = await hauptOrdner();
    if (h) return await h.getDirectoryHandle('Repertoire Backups', { create: anlegen });
    return dir ? await dir.getDirectoryHandle(BACKUP_DIR, { create: anlegen }) : null;
  } catch {
    return null;
  }
}

const safeName = (n: string) => n.replace(/[<>:"/\\|?*]/g, '_').trim() || 'Repertoire';
/** Name in den Sicherungen, mit Unterordner: „Weiß/Sizilianisch.pgn“ und „Schwarz/Sizilianisch.pgn“ sind zweierlei */
export const sicherungsName = (pfad: string) => safeName(pfad.replace(/\.pgn$/i, '').replaceAll('/', ' – '));

/** Zeit aus „Name JJJJ-MM-TT HH-MM[-SS].pgn[.bak]“ */
function zeitAusName(n: string): Date | null {
  const m = /(\d{4})-(\d{2})-(\d{2}) (\d{2})-(\d{2})(?:-(\d{2}))?\.pgn(\.bak)?$/.exec(n);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) : null;
}

function isoWoche(d: Date): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const wd = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - wd);
  const j = t.getUTCFullYear();
  return `${j}-${Math.ceil(((t.getTime() - Date.UTC(j, 0, 1)) / 86400000 + 1) / 7)}`;
}

export interface Aufheben {
  sich_jahre: number;
  sich_monate: number;
  sich_wochen: number;
  sich_tage: number;
}

/** Großvater-Vater-Sohn wie _aufraeumen: je die neueste Sicherung pro Tag/Woche/Monat/Jahr in den Zeiträumen.
 *  Gelöscht werden nur Sicherungen der Web-App (.pgn.bak), nie die des alten Programms. */
async function aufraeumen(unter: FileSystemDirectoryHandle, jetzt: Date, a: Aufheben): Promise<number> {
  const sich: [Date, string][] = [];
  for await (const [n, h] of (unter as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    const t = h.kind === 'file' ? zeitAusName(n) : null;
    if (t) sich.push([t, n]);
  }
  sich.sort((x, y) => y[0].getTime() - x[0].getTime());
  if (!sich.length) return 0;
  const behalten = new Set([sich[0][1]]);
  const tag = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
  const okTag = new Set(Array.from({ length: Math.max(0, a.sich_tage) }, (_, i) => tag(new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - i))));
  const okWoche = new Set(Array.from({ length: Math.max(0, a.sich_wochen) }, (_, i) => isoWoche(new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - 7 * i))));
  const okMonat = new Set<string>();
  let j = heute.getFullYear();
  let m = heute.getMonth();
  for (let i = 0; i < a.sich_monate; i++) {
    okMonat.add(`${j}-${m}`);
    if (m > 0) m--;
    else {
      j--;
      m = 11;
    }
  }
  const okJahr = a.sich_jahre <= 0 ? null : new Set(Array.from({ length: a.sich_jahre }, (_, i) => heute.getFullYear() - i));
  const gesehen: Record<string, Set<string | number>> = { t: new Set(), w: new Set(), m: new Set(), j: new Set() };
  for (const [t, n] of sich) {
    const arten: [string, string | number, boolean][] = [
      ['t', tag(t), okTag.has(tag(t))],
      ['w', isoWoche(t), okWoche.has(isoWoche(t))],
      ['m', `${t.getFullYear()}-${t.getMonth()}`, okMonat.has(`${t.getFullYear()}-${t.getMonth()}`)],
      ['j', t.getFullYear(), okJahr === null || okJahr.has(t.getFullYear())],
    ];
    for (const [art, k, ok] of arten)
      if (ok && !gesehen[art].has(k)) {
        gesehen[art].add(k);
        behalten.add(n);
      }
  }
  let weg = 0;
  for (const [, n] of sich)
    if (!behalten.has(n) && n.endsWith('.pgn.bak')) {
      try {
        await unter.removeEntry(n);
        weg++;
      } catch {
        /* weiter */
      }
    }
  return weg;
}

/** fehler: 'zugriff' = Sicherungsordner nicht erreichbar, sonst die Namen der nicht gesicherten Repertoires */
export const sicherung = $state({ stand: '', zeit: 0, fehler: '' });

/** Fällige Sicherungen anlegen (nur geänderte Repertoires) und alte aufräumen – wie sichern() im alten Programm. */
export async function sichernAlle(a: Aufheben): Promise<{ neu: number; weg: number } | null> {
  if (folder.status !== 'ready') return null;
  if (folder.status !== 'ready') return null;
  const root = await backupRoot();
  const jetzt = new Date();
  if (!root) {
    Object.assign(sicherung, { fehler: 'zugriff', zeit: jetzt.getTime(), stand: '0|0' });
    return null;
  }
  const fehlt: string[] = [];
  let neu = 0;
  let weg = 0;
  for (const f of folder.files) {
    try {
      const name = sicherungsName(f.path);
      const unter = await root.getDirectoryHandle(name, { create: true });
      let letzte: [Date, FileSystemFileHandle] | null = null;
      for await (const [n, h] of (unter as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
        const t = h.kind === 'file' ? zeitAusName(n) : null;
        if (t && (!letzte || t > letzte[0])) letzte = [t, h as FileSystemFileHandle];
      }
      const text = (await frischLesen(f.handle, (x) => x.text())).wert;
      if (!letzte || (await (await letzte[1].getFile()).text()) !== text) {
        const p = (n: number) => String(n).padStart(2, '0');
        const kopie = await unter.getFileHandle(
          `${name} ${jetzt.getFullYear()}-${p(jetzt.getMonth() + 1)}-${p(jetzt.getDate())} ${p(jetzt.getHours())}-${p(jetzt.getMinutes())}.pgn.bak`,
          { create: true },
        );
        try {
          await dateiSchreiben(kopie, text);
        } catch (e) {
          // sonst bliebe eine leere Sicherung liegen, gälte als die neueste und verdrängte beim Aufräumen eine echte
          await unter.removeEntry(kopie.name).catch(() => {});
          throw e;
        }
        neu++;
      }
      weg += await aufraeumen(unter, jetzt, a);
    } catch (e) {
      console.warn(`Sicherungskopie ${f.path}:`, e);
      fehlt.push(f.name);
    }
  }
  sicherung.zeit = jetzt.getTime();
  sicherung.stand = `${neu}|${weg}`;
  sicherung.fehler = fehlt.join(', ');
  return { neu, weg };
}

/** Neues Repertoire (Leon, 2026-12-08): eigene PGN im Repertoire-Ordner mit einem leeren Kapitel, mit den Zügen oder mit dem Text einer ganzen Datei. Rückgabe: Pfad oder Fehlertext. */
export async function neuesRepertoire(name: string, farbe: 'white' | 'black', zuege = '*', ganzeDatei?: string): Promise<{ pfad?: string; fehler?: string }> {
  if (!dir) return { fehler: 'Kein Repertoire-Ordner.' };
  const n = name.trim().replace(/[\\/:*?"<>|]/g, '').trim().replace(/^[ .]+|[ .]+$/g, '').slice(0, 80);
  if (!n) return { fehler: 'name' };
  try {
    await dir.getFileHandle(`${n}.pgn`);
    return { fehler: 'exists:' + n };
  } catch {
    /* gibt es noch nicht – gut */
  }
  const h = await dir.getFileHandle(`${n}.pgn`, { create: true });
  const esc = n.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  try {
    await dateiSchreiben(h, ganzeDatei ?? `[Event "${esc}"]\n[Site "?"]\n[Date "????.??.??"]\n[Round "?"]\n[White "?"]\n[Black "?"]\n[Result "*"]\n[Orientation "${farbe}"]\n\n${zuege}\n`);
  } catch (e) {
    await dir.removeEntry(`${n}.pgn`).catch(() => {}); // sonst bliebe ein leeres Repertoire liegen
    return { fehler: fehlerText(e) };
  }
  await scan();
  return { pfad: `${n}.pgn` };
}

/** Repertoire „löschen“: Die Datei (und eine .info daneben) wandert in <Sicherungsordner>/Deleted repertoires – nichts geht verloren. */
export async function repertoireLoeschen(f: RepFile): Promise<string | null> {
  const root = await backupRoot();
  if (!root) return 'Kein Sicherungsordner erreichbar.';
  const ziel = await root.getDirectoryHandle('Deleted repertoires', { create: true });
  const st = stamp();
  for (const [n, h] of [[`${f.name}.pgn`, f.handle], [`${f.name}.info`, null]] as [string, FileSystemFileHandle | null][]) {
    let handle = h;
    if (!handle) {
      try {
        handle = await f.dirHandle.getFileHandle(n);
      } catch {
        continue;
      }
    }
    const ext = n.slice(n.lastIndexOf('.'));
    const kopie = await ziel.getFileHandle(`${sicherungsName(f.path)} ${st}${ext}`, { create: true });
    await dateiSchreiben(kopie, (await frischLesen(handle, (x) => x.arrayBuffer())).wert);
    await f.dirHandle.removeEntry(n);
  }
  await scan();
  return null;
}

/** export_ordner: <Ordner für deine Dateien>/Exports/<unter>/<name>. Ohne gewählten Ordner (oder ohne Zugriff) wird die
 *  Datei heruntergeladen. Rückgabe: angezeigter Pfad bzw. Dateiname. */
export async function exportSchreiben(unter: string, name: string, inhalt: string | Blob, typ = 'application/x-chess-pgn'): Promise<string> {
  const blob = typeof inhalt === 'string' ? new Blob([inhalt], { type: typ }) : inhalt;
  const h = await hauptOrdner(true).catch(() => null);
  if (h) {
    try {
      const ex = await h.getDirectoryHandle('Exports', { create: true });
      const sub = await ex.getDirectoryHandle(unter, { create: true });
      const fh = await sub.getFileHandle(name, { create: true });
      await dateiSchreiben(fh, blob);
      return `${h.name}/Exports/${unter}/${name}`;
    } catch {
      /* dann herunterladen */
    }
  }
  await weitergeben(new File([blob], name, { type: blob.type || typ }));
  return name;
}

/** Abgleich PC ↔ Handy: die andere Fassung einer auf beiden Geräten geänderten Datei als Sicherung ablegen */
export async function andereFassungSichern(pfad: string, text: string, woher: string): Promise<boolean> {
  const root = await backupRoot();
  if (!root) return false;
  const name = sicherungsName(pfad);
  const sub = await root.getDirectoryHandle(name, { create: true });
  await dateiSchreiben(await sub.getFileHandle(`${name} ${stamp()} (${safeName(woher)}).pgn.bak`, { create: true }), text);
  return true;
}

/** Abgleich PC ↔ Handy: Datei in den Repertoire-Ordner schreiben (vorhandene Repertoires mit Sicherung wie beim Speichern) */
export async function dateiAbgleichen(pfad: string, text: string, immerSichern = false): Promise<void> {
  const f = folder.files.find((x) => x.path === pfad);
  if (f) {
    await writeFile(f, text, (await readFile(f)).stand, immerSichern);
    return;
  }
  await dateienSchreiben([{ pfad, text }], true);
}
