// Optionen wie im alten Programm (EINSTELLUNGEN in der .pyw). Gespeichert als ein Objekt in IndexedDB („optionen“).
// Werte, die es schon vorher als eigene Schlüssel gab (Lichess-Name, Wochenbeginn …), bleiben dort.
import { get, set } from './db';
import { merkeDesign } from './theme.svelte';
import type { GameEntry } from './games';
import { tempoVon } from './lc';
import type { StartWahl } from './startseite';

export interface Optionen extends StartWahl {
  /** Startseite (Leon 29.12.): eine Hauptsache mit Zeilen zum Aufklappen oder die Spalten von früher */
  start_ansicht: 'zeilen' | 'spalten';
  /** eigene Farbe je Bereich (Trainer, Repertoire, Auswertung, Analyse); aus = Farbe des Farbschemas */
  bereichsfarben: boolean;
  /** Startseite: Zahl der letzten Partien (Spalten: lib/startseite.ts) */
  start_partien: number;
  /** Stockfish: CPU-Kerne (0 = automatisch) */
  threads: number;
  /** Stockfish: begrenzen nach (gespeicherte Bewertungen unter Repertoire und Live-Analyse außer Analysebrett) */
  rb_bewertung_modus: 'zeit' | 'tiefe';
  rb_bewertung_zeit: number;
  rb_bewertung_tiefe: number;
  /** Editor: Stockfish-Pfeile (Anzahl) */
  ed_pfeile: number;
  /** Stockfish: Zahl der Zugvorschläge (MultiPV, 1–5), im Stockfish-Kasten wählbar */
  sf_linien: number;
  /** Stockfish: Gewinnwahrscheinlichkeit (Erwartung in %) neben der Bewertung zeigen */
  sf_wdl: boolean;
  /** Stockfish: zuerst fertige Bewertungen von Lichess nehmen (lib/cloud.ts) */
  sf_cloud: boolean;
  /** Datenbank-Tabelle: Fehlerquote je Zug (lib/fehlerquote.ts), im Filter der Tabelle wählbar */
  ex_fehler: boolean;
  /** Repertoire: Pfeile bis Verlust (cp) – intern */
  ed_pfeile_cp: number;
  /** Partien-Check: Sekunden pro Stellung */
  lc_analyse_zeit: number;
  lc_tempo: string;
  lc_nur_gewertet: boolean;
  lc_lokale_analyse: boolean;
  /** Repertoire-Builder: eigene Partien – Zeitformate */
  rb_tempo: string;
  brett: 'braun' | 'blau' | 'gruen' | 'grau' | 'lila';
  brett_hinweise: boolean;
  /** Leon 19.12.: wie man zieht – ziehen, anklicken oder beides */
  brett_ziehen: 'beides' | 'ziehen' | 'klicken';
  /** Akzentfarbe (Idee aus En Croissant): Knöpfe, Auswahl, Links */
  /** Farbschema für das ganze Layout (Leon 13.12., ersetzt die Akzentfarbe) */
  schema: string;
  /** Zugtöne: Satz (aus, sfx, nes, piano, futuristic) und Lautstärke 0–100 */
  ton_satz: string;
  /** Bewertungsbalken neben dem Brett (Analyse, Editor, Stellungen) */
  bewertungsbalken: boolean;
  /** Leon 25.12.: das Logo-Pferd tritt auf (Tagesziel, alles gelernt, Berechnung, leere Ansicht, Fehler) */
  pferd: boolean;
  ton_lautstaerke: number;
  figuren: string;
  unsicher: 'grau' | 'aus';
  sich_aktiv: boolean;
  sich_jahre: number;
  sich_monate: number;
  sich_wochen: number;
  sich_tage: number;
}

export const OPT_STANDARD: Optionen = {
  start_ansicht: 'zeilen',
  bereichsfarben: true,
  start_folge: [],
  start_aus: [],
  start_partien: 8,
  threads: 0,
  rb_bewertung_modus: 'zeit',
  rb_bewertung_zeit: 1.5,
  rb_bewertung_tiefe: 22,
  ed_pfeile: 3,
  sf_linien: 3,
  sf_wdl: false,
  sf_cloud: true,
  ex_fehler: true,
  ed_pfeile_cp: 50,
  lc_analyse_zeit: 1,
  lc_tempo: 'bullet,blitz,rapid,classical,correspondence',
  lc_nur_gewertet: false,
  lc_lokale_analyse: true,
  rb_tempo: 'blitz,rapid,classical',
  brett: 'braun',
  brett_hinweise: true,
  brett_ziehen: 'beides',
  schema: 'standard',
  ton_satz: 'sfx',
  bewertungsbalken: true,
  pferd: true,
  ton_lautstaerke: 50,
  figuren: 'standard',
  unsicher: 'grau',
  sich_aktiv: true,
  sich_jahre: 0,
  sich_monate: 12,
  sich_wochen: 4,
  sich_tage: 7,
};

export const opt = $state<Optionen>({ ...OPT_STANDARD });

export async function loadOptionen() {
  Object.assign(opt, OPT_STANDARD, (await get<Partial<Optionen>>('optionen')) ?? {});
  anwenden();
}

export async function saveOptionen(neu: Optionen) {
  Object.assign(opt, neu);
  await set('optionen', $state.snapshot(opt));
  anwenden();
}

/** Darstellung sofort anwenden: Brett-Farben, Figuren, unsichere Werte (Klassen am <html>). */
function anwenden() {
  const c = document.documentElement.classList;
  for (const k of [...c]) if (k.startsWith('brett-') || k.startsWith('fig-')) c.remove(k);
  c.add('brett-' + opt.brett, 'fig-' + opt.figuren);
  c.toggle('unsicher-aus', opt.unsicher === 'aus');
  c.toggle('eine-farbe', !opt.bereichsfarben);
  ladeFiguren(opt.figuren);
  setzeSchema(opt.schema);
}

/** Farbschemata (je hell und dunkel, Werte in app.css unter [data-schema]): Name, Vorschau hell [Grund, Akzent], dunkel [Grund, Akzent]. */
export const SCHEMATA: [string, [string, string], [string, string]][] = [
  ['standard', ['#f7f7f5', '#3b6ea5'], ['#161616', '#7aa7d6']],
  // Leon 24.12.: eigene Farben passend zu Pferd und Brett – Rotbraun und Dunkelgrün
  ['fuchs', ['#f8f4ef', '#9c3f27'], ['#1a1412', '#e08a6c']],
  ['koppel', ['#f6f4ec', '#1f5a41'], ['#121815', '#7dbd98']],
  ['nord', ['#eceff4', '#5e81ac'], ['#2e3440', '#88c0d0']],
  ['papier', ['#f4efe6', '#8a5a2b'], ['#1f1a15', '#d4a373']],
  ['wald', ['#f1f4f0', '#2f7d4f'], ['#141a16', '#6fcf97']],
  ['violett', ['#f6f5fa', '#6d4fc2'], ['#17151f', '#b39dfa']],
  ['kontrast', ['#ffffff', '#0047ab'], ['#000000', '#ffd400']],
  ['croissant', ['#f8f9fa', '#228be6'], ['#1a1b1e', '#1971c2']],
  ['lichess', ['#edebe9', '#1b78d0'], ['#161512', '#3692e7']],
];

/** Farbschema am <html> setzen (CSS in app.css). */
export function setzeSchema(name: string) {
  const h = document.documentElement;
  if (!name || name === 'standard' || !SCHEMATA.some(([k]) => k === name)) delete h.dataset.schema;
  else h.dataset.schema = name;
  // Fensterleiste der installierten App an den Hintergrund anpassen
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', getComputedStyle(h).getPropertyValue('--bg').trim() || '#f7f7f5');
  merkeDesign();
}

/** Figurensatz als eigene CSS-Datei (public/pieces/<satz>.css) nachladen; „standard“ = cburnett aus chessground. */
export function ladeFiguren(satz: string, id = 'fig-css') {
  let l = document.getElementById(id) as HTMLLinkElement | null;
  if (satz === 'standard' || !FIGUREN.some(([k]) => k === satz)) {
    l?.remove();
    return;
  }
  if (!l) {
    l = document.createElement('link');
    l.id = id;
    l.rel = 'stylesheet';
    document.head.appendChild(l);
  }
  l.href = `${import.meta.env.BASE_URL}pieces/${satz}.css`;
}

/** Figurensätze in der Reihenfolge des alten Programms, neue am Ende */
export const FIGUREN: [string, string][] = [
  ['standard', 'Standard (cburnett)'],
  ['merida', 'Merida'],
  ['maestro', 'Maestro'],
  ['tatiana', 'Tatiana'],
  ['staunty', 'Staunty'],
  ['fresca', 'Fresca'],
  ['california', 'California'],
  ['cardinal', 'Cardinal'],
  ['chessnut', 'Chessnut'],
  ['celtic', 'Celtic'],
  ['fantasy', 'Fantasy'],
  ['spatial', 'Spatial'],
  ['mpchess', 'MPChess'],
  ['papercut', 'Papercut'],
  ['totoy', 'Totoy'],
  ['rhosgfx', 'RhosGFX'],
  ['kiwen-suwi', 'kiwen-suwi'],
];

/** Stimmt das Tempo der Partie mit der Liste „Zeitformate“ überein? (leer = alle) */
export function tempoErlaubt(g: GameEntry, liste: string): boolean {
  const l = liste.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  return !l.length || l.includes(tempoVon(g).toLowerCase());
}

/** Zeitlimit/Tiefe für Live-Analyse und gespeicherte Bewertungen */
export const sfGrenze = () =>
  opt.rb_bewertung_modus === 'tiefe' ? { depth: Math.max(1, opt.rb_bewertung_tiefe) } : { ms: Math.max(100, opt.rb_bewertung_zeit * 1000) };
