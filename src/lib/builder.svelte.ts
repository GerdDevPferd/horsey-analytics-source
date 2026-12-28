// Einstellungen des Repertoire-Builders (Repertoire › Stellungen › Neue/Seltene), wie im alten Programm getrennt vom
// Rest: welche Repertoire-Dateien je Farbe zählen (Repertoire-Dateien ▾, Farbe mit ⇄ korrigierbar, weitere PGN-Dateien
// außerhalb des Ordners) und welche Datenbank-Partien die Vorausschau nimmt (Statistik-Grundlage ▾).
import { i18n } from './i18n.svelte';
import { get, set } from './db';
import { readFile, type RepFile } from './files.svelte';
import { loadAll, type LoadedRep } from './repertoires';
import { parseFile } from './pgntree';
import type { Color } from './games';
import type { Filter } from './explorer.svelte';

export const TEMPI = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'] as const;
export const ELOS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500] as const;

export interface RbFilter extends Filter {
  db: 'lichess' | 'masters';
  von: string;
  bis: string;
}
/** Standard wie STAT_* im alten Builder, Bullet und UltraBullet aus */
export const RB_FILTER_STD: RbFilter = { db: 'lichess', speeds: ['blitz', 'rapid', 'classical', 'correspondence'], ratings: [...ELOS], von: '', bis: '' };

interface RbEinst {
  filter: RbFilter;
  /** gewählte Dateien je Farbe (Pfade im Repertoire-Ordner); null = alle dieser Farbe */
  dateien: Record<Color, string[] | null>;
  /** Farbe von Hand korrigiert (⇄) */
  farbe: Record<string, Color>;
}
export const rbEinst = $state<RbEinst>({ filter: { ...RB_FILTER_STD }, dateien: { white: null, black: null }, farbe: {} });
/** weitere PGN-Dateien außerhalb des Repertoire-Ordners (Dateigriffe, im Browser gespeichert) */
/** gemerkter Zugriff auf die Datei oder, wo der Browser das nicht kann, eine Kopie */
type ExtraDatei = FileSystemFileHandle | File;
export const rbExtra = $state<{ white: ExtraDatei[]; black: ExtraDatei[] }>({ white: [], black: [] });

let geladen = false;
export async function loadBuilder() {
  if (geladen) return;
  geladen = true;
  const e = await get<RbEinst>('rb-einst');
  if (e) Object.assign(rbEinst, { ...e, filter: { ...RB_FILTER_STD, ...e.filter } });
  const x = await get<{ white: ExtraDatei[]; black: ExtraDatei[] }>('rb-extra');
  if (x) Object.assign(rbExtra, x);
}
export const saveBuilder = () => set('rb-einst', $state.snapshot(rbEinst));
const saveExtra = () => set('rb-extra', { white: [...rbExtra.white], black: [...rbExtra.black] });

export function filterText(f: RbFilter, en = false): string {
  const NAMEN: Record<string, [string, string]> = {
    ultraBullet: ['UltraBullet', 'UltraBullet'], bullet: ['Bullet', 'Bullet'], blitz: ['Blitz', 'Blitz'],
    rapid: ['Schnellschach', 'Rapid'], classical: ['Klassisch', 'Classical'], correspondence: ['Fernschach', 'Correspondence'],
  };
  let s = f.db === 'masters' ? (en ? 'Masters games' : 'Meisterpartien') : `Lichess, ${f.speeds.map((x) => NAMEN[x]?.[en ? 1 : 0] ?? x).join(', ')}; Elo ${f.ratings.join(', ')}`;
  if (f.von || f.bis) s += `; ${f.von || (en ? 'start' : 'Anfang')} ${en ? 'to' : 'bis'} ${f.bis || (en ? 'today' : 'heute')}`;
  return s;
}

/** Farbe einer Datei für den Builder (⇄ geht vor) */
export const rbFarbe = (r: LoadedRep): Color => rbEinst.farbe[r.file.path] ?? r.color;

/** Dateien des Repertoire-Ordners mit Builder-Farbe */
export async function ordnerDateien(): Promise<{ rep: LoadedRep; farbe: Color }[]> {
  return (await loadAll()).map((rep) => ({ rep, farbe: rbFarbe(rep) }));
}

async function extraReps(): Promise<LoadedRep[]> {
  const out: LoadedRep[] = [];
  for (const farbe of ['white', 'black'] as Color[]) {
    for (const h of rbExtra[farbe]) {
      try {
        const kopie = h instanceof File;
        const perm = kopie ? 'granted' : await (h as unknown as { queryPermission(o: object): Promise<string> }).queryPermission({ mode: 'read' });
        if (perm !== 'granted') continue;
        const f: RepFile = { path: '⟨' + h.name + '⟩', name: h.name.replace(/\.pgn$/i, ''), handle: kopie ? ({ name: h.name, getFile: async () => h } as unknown as FileSystemFileHandle) : h, dirHandle: null as unknown as FileSystemDirectoryHandle };
        const games = parseFile((await readFile(f)).text);
        out.push({ file: f, name: f.name, color: farbe, games });
      } catch {
        /* nicht lesbar */
      }
    }
  }
  return out;
}

/** Die Repertoires, mit denen der Builder rechnet (Auswahl je Farbe, Farbe mit ⇄, weitere Dateien) */
export async function builderReps(): Promise<LoadedRep[]> {
  await loadBuilder();
  const out: LoadedRep[] = [];
  for (const { rep, farbe } of await ordnerDateien()) {
    const wahl = rbEinst.dateien[farbe];
    if (wahl && !wahl.includes(rep.file.path)) continue;
    out.push(farbe === rep.color ? rep : { ...rep, color: farbe });
  }
  return [...out, ...(await extraReps())];
}

const dateiWaehlen = () =>
  new Promise<File | null>((ok) => {
    const e = document.createElement('input');
    e.type = 'file';
    e.accept = '.pgn';
    e.onchange = () => ok(e.files?.[0] ?? null);
    e.oncancel = () => ok(null);
    e.click();
  });

/** Weitere PGN-Datei wählen (Durchsuchen …) */
export async function extraHinzufuegen(farbe: Color): Promise<string | null> {
  const w = window as unknown as { showOpenFilePicker?: (o: object) => Promise<FileSystemFileHandle[]> };
  if (!w.showOpenFilePicker) {
    // Safari und Firefox geben keinen dauerhaften Zugriff: Die Datei wird übernommen, wie sie jetzt ist
    const f = await dateiWaehlen();
    if (!f) return null;
    const i = rbExtra[farbe].findIndex((x) => x.name === f.name);
    if (i < 0) rbExtra[farbe].push(f);
    else rbExtra[farbe][i] = f;
    await saveExtra();
    return null;
  }
  try {
    const [h] = await w.showOpenFilePicker({ types: [{ description: 'PGN', accept: { 'application/x-chess-pgn': ['.pgn'] } }] });
    if (!rbExtra[farbe].some((x) => x.name === h.name)) rbExtra[farbe].push(h);
    await saveExtra();
    return null;
  } catch {
    return null; // abgebrochen
  }
}
export async function extraEntfernen(farbe: Color, i: number) {
  rbExtra[farbe].splice(i, 1);
  await saveExtra();
}
/** wie Z.import_info: welche Dateien je Farbe eingelesen sind und wie viele Stellungen mit deinem Zug */
export function importInfo(farbe: Color, reps: LoadedRep[], eigene: number, en = false): string {
  const l = reps.filter((r) => r.color === farbe);
  if (!l.length) return en ? 'no file – repertoire starts from scratch' : 'keine Datei – Repertoire beginnt bei null';
  return `${l.map((r) => r.name).join('; ')} – ${en ? 'together' : 'zusammen'} ${eigene} ${en ? 'positions with your move' : 'Stellungen mit deinem Zug'}`;
}
