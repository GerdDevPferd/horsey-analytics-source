// „Mit Beispiel ausprobieren“ (Leon 22.12.): ein eigenes Profil „Beispiel“ mit kleinem Repertoire und erfundenen Partien.
// Es hat wie jedes Profil eine eigene Datenbank und einen eigenen Ordner im Browser-Speicher; die eigenen Daten bleiben
// unberührt, und beim Entfernen verschwindet alles wieder. Google-Abgleich und Partien-Laden sind darin aus.
import { profilDb } from './db';
import { aktivesProfil, dbName, profilMitId, profilAbmelden, STANDARD_ID } from './profile';
import { parseFile } from './pgntree';
import { buildCards, epd, type Card, type CardState, type TrainerData } from './trainer';
import type { GameEntry, GamesData } from './games';
import { WEISS, SCHWARZ } from './beispiel/repertoire';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';

export const BEISPIEL_ID = 'beispiel';
/** Ist gerade das Beispiel offen? Ein Profilwechsel lädt neu, deshalb reicht es einmal je Start. */
export const istBeispiel = (() => {
  try {
    return aktivesProfil().id === BEISPIEL_ID;
  } catch {
    return false;
  }
})();
const LS_VORHER = 'beispiel-vorher';
const LS_WEG = 'beispiel-weg';
const ORDNER = 'Repertoires ' + BEISPIEL_ID;
const TAG = 86_400_000;

/** Partie, um die es im Rundgang geht: 3…Sd4 kennt das Beispiel-Repertoire nicht */
export const RUNDGANG_PARTIE = 'beispiel-1';
export const RUNDGANG_ZUEGE = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'];
export const RUNDGANG_KARTE = (() => {
  const p = Chess.default();
  for (const z of RUNDGANG_ZUEGE) p.play(parseSan(p, z)!);
  return 'white|' + epd(p);
})();

export function beispielDateien(en: boolean): { name: string; color: 'white' | 'black'; text: string }[] {
  const sprache = (s: string) => s.replace(/\{([^{}|]*)\|([^{}|]*)\}/g, (_, d: string, e: string) => (en ? e : d));
  return [
    { name: en ? 'Sample White' : 'Beispiel Weiß', color: 'white', text: sprache(WEISS) },
    { name: en ? 'Sample Black' : 'Beispiel Schwarz', color: 'black', text: sprache(SCHWARZ) },
  ];
}

export interface RohPartie {
  f: string;
  t: number;
  e: string;
  m: string;
  v: number[];
  o: string;
}
/** Erfundene Restzeiten für Auswertung › Zeit: Der Beispielspieler denkt nach der Eröffnung etwas länger als sein Gegner */
export function beispielUhr(halbzuege: number, weiss: boolean, basis: number, plus: number, i: number): number[] {
  const rest = [basis, basis];
  return Array.from({ length: halbzuege }, (_, ply) => {
    const zug = ply >> 1;
    const ich = (ply % 2 === 0) === weiss;
    const lang = zug > 9 && (zug * 7 + i * 5) % 13 === 0 ? (ich ? 5 : 3) : 1;
    const anteil = (zug < 8 ? 0.012 : ich ? 0.042 : 0.034) * lang * (0.7 + ((ply * 3 + i) % 7) / 10);
    const s = ply % 2;
    // je knapper die Zeit, desto schneller die Züge
    rest[s] = Math.max(1, Math.round(rest[s] - Math.min(basis * anteil, rest[s] * 0.35) + plus));
    return rest[s];
  });
}
export function beispielPartien(roh: RohPartie[], jetzt: number, en: boolean): GamesData {
  const partien: Record<string, GameEntry> = {};
  roh.forEach((r, i) => {
    const id = `beispiel-${i + 1}`;
    const rapid = i % 3 === 1;
    const n = r.m.split(' ').length;
    partien[id] = {
      id,
      link: '',
      zeit_ms: Math.round(jetzt - r.t * TAG),
      farbe: r.f === 'w' ? 'white' : 'black',
      gegner: `${en ? 'Sample player' : 'Beispielgegner'} ${i + 1}`,
      gegnerElo: 1500 + ((i * 37) % 160) - 80,
      eigeneElo: 1540 - Math.round(r.t / 2) + ((i * 13) % 20),
      ergebnis: r.e,
      tempo: rapid ? 'Rapid' : 'Blitz',
      rated: true,
      plattform: 'lichess',
      moves: r.m,
      opening: r.o,
      opTab: true,
      evals: r.v,
      mittel: 20,
      tc: rapid ? '600+5' : '300+3',
      dauer: Math.round(n * (rapid ? 9 : 5)),
      uhr: beispielUhr(n, r.f === 'w', rapid ? 600 : 300, rapid ? 5 : 3, i),
      neu: i < 2,
    };
  });
  return { partien, letzte_partie_ms: jetzt, letzte_cc_ms: 0, zuletzt_geladen: jetzt, lauf: { zeit: jetzt, neu: 2 } };
}

/** Lernstand, als hätte man zwei Wochen geübt: gut die Hälfte gelernt, einiges davon heute fällig */
export function beispielLernstand(karten: Map<string, Card>, jetzt: number): TrainerData {
  const s = jetzt / 1000;
  const tagName = (vor: number) => {
    const d = new Date(jetzt - vor * TAG);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const d: TrainerData = { karten: {}, tag: { datum: tagName(0), neu: 0, richtig: 0, falsch: 0 }, verlauf: {}, stand_tage: {}, verlauf_seit: tagName(14) };
  const liste = [...karten.values()].sort((a, b) => a.ordnung - b.ordnung);
  liste.forEach((c, i) => {
    if (i % 5 === 4 || i > liste.length * 0.75) return; // noch neu
    const intervall = [3, 7, 14, 24, 30][i % 5];
    const faellig = i % 7 === 0 ? s - 3600 * (1 + (i % 5)) : s + 86400 * (1 + (i % intervall));
    const k: CardState = { intervall, ease: 2.5, richtig: 2 + (i % 4), falsch: i % 6 === 0 ? 1 : 0, faellig, zuletzt: faellig - intervall * 86400 };
    d.karten[c.key] = k;
  });
  const n = Object.keys(d.karten).length;
  for (let v = 14; v >= 1; v--) {
    if (v % 5 === 3) continue; // auch mal ein Tag Pause
    const geuebt = 9 + ((v * 7) % 11);
    d.verlauf![tagName(v)] = { rep: geuebt, rep_f: 1 + (v % 3) };
    d.stand_tage![tagName(v)] = { e: Math.round(n * (1 - v / 20)), es: Math.round((n * (15 - v)) / 40), t: 0, ts: 0 };
  }
  return d;
}

/** Beispiel anlegen (oder das vorhandene öffnen) und dorthin wechseln; die App lädt danach neu */
export async function beispielStarten(en: boolean, seite = '#start'): Promise<void> {
  const vorher = aktivesProfil().id;
  if (vorher === BEISPIEL_ID) return;
  const roh = (await import('./beispiel/partien.json')).default as RohPartie[];
  const jetzt = Date.now();
  const dateien = beispielDateien(en);
  // ein Rest von früher wird überschrieben, damit das Beispiel immer gleich anfängt
  const wurzel = await navigator.storage.getDirectory();
  await wurzel.removeEntry(ORDNER, { recursive: true }).catch(() => {});
  const dir = await wurzel.getDirectoryHandle(ORDNER, { create: true });
  for (const f of dateien) {
    const w = await (await dir.getFileHandle(f.name + '.pgn', { create: true })).createWritable();
    await w.write(f.text);
    await w.close();
  }
  const db = await profilDb(BEISPIEL_ID);
  await db.clear('kv');
  const karten = buildCards(dateien.map((f) => ({ name: f.name, color: f.color, games: parseFile(f.text) })));
  await db.put('kv', ORDNER, 'repertoire-intern');
  await db.put('kv', beispielPartien(roh, jetzt, en), 'games');
  await db.put('kv', beispielLernstand(karten, jetzt), 'trainer');
  localStorage.setItem(LS_VORHER, vorher);
  localStorage.removeItem(LS_WEG);
  profilMitId(BEISPIEL_ID, en ? 'Sample' : 'Beispiel');
  location.hash = seite;
  location.reload();
}

/** Beispiel schließen und entfernen; gelöscht wird beim nächsten Start, wenn die Datenbank nicht mehr offen ist */
export function beispielEntfernen() {
  localStorage.setItem(LS_WEG, '1');
  localStorage.removeItem('rundgang');
  profilAbmelden(BEISPIEL_ID, localStorage.getItem(LS_VORHER) ?? STANDARD_ID);
  localStorage.removeItem(LS_VORHER);
  location.hash = '#start';
  location.reload();
}
/** beim Start: ein entferntes Beispiel wirklich löschen */
export async function beispielAufraeumen() {
  if (localStorage.getItem(LS_WEG) !== '1' || istBeispiel) return;
  await new Promise<void>((ok) => {
    const r = indexedDB.deleteDatabase(dbName(BEISPIEL_ID));
    r.onsuccess = r.onerror = r.onblocked = () => ok();
  });
  try {
    await (await navigator.storage.getDirectory()).removeEntry(ORDNER, { recursive: true });
  } catch { /* gab es nicht */ }
  // je Datei gemerkte Stellungen des Editors
  for (const k of Object.keys(localStorage)) if (/^ed-pos:(Beispiel|Sample) /.test(k)) localStorage.removeItem(k);
  localStorage.removeItem(LS_WEG);
}
