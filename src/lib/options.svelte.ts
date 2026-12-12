// Optionen wie im alten Programm (EINSTELLUNGEN in der .pyw). Gespeichert als ein Objekt in IndexedDB („optionen“).
// Werte, die es schon vorher als eigene Schlüssel gab (Lichess-Name, Wochenbeginn …), bleiben dort.
import { get, set } from './db';
import type { GameEntry } from './games';
import { tempoVon } from './lc';

export interface Optionen {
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
  /** Akzentfarbe (Idee aus En Croissant): Knöpfe, Auswahl, Links */
  akzent: string;
  /** Zugtöne: Satz (aus, sfx, nes, piano, futuristic) und Lautstärke 0–100 */
  ton_satz: string;
  /** Bewertungsbalken neben dem Brett (Analyse, Editor, Stellungen) */
  bewertungsbalken: boolean;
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
  threads: 0,
  rb_bewertung_modus: 'zeit',
  rb_bewertung_zeit: 1.5,
  rb_bewertung_tiefe: 22,
  ed_pfeile: 3,
  sf_linien: 3,
  ed_pfeile_cp: 50,
  lc_analyse_zeit: 1,
  lc_tempo: 'bullet,blitz,rapid,classical,correspondence',
  lc_nur_gewertet: false,
  lc_lokale_analyse: true,
  rb_tempo: 'blitz,rapid,classical',
  brett: 'braun',
  brett_hinweise: true,
  akzent: 'blau',
  ton_satz: 'sfx',
  bewertungsbalken: true,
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
  ladeFiguren(opt.figuren);
  setzeAkzent(opt.akzent);
}

/** Akzentfarben: [hell, dunkel]; Blau = bisherige Farben. Töne aus der Open-Color-Palette (MIT), wie Mantine/En Croissant. */
export const AKZENTE: [string, string, string][] = [
  ['blau', '#3b6ea5', '#7aa7d6'],
  ['indigo', '#4263eb', '#91a7ff'],
  ['violett', '#7048e8', '#b197fc'],
  ['traube', '#ae3ec9', '#e599f7'],
  ['pink', '#d6336c', '#faa2c1'],
  ['rot', '#e03131', '#ffa8a8'],
  ['orange', '#e8590c', '#ffc078'],
  ['gelb', '#e67700', '#ffe066'],
  ['gruen', '#2f9e44', '#8ce99a'],
  ['tuerkis', '#099268', '#63e6be'],
  ['cyan', '#0c8599', '#66d9e8'],
  ['grau', '#495057', '#ced4da'],
];

/** Akzentfarbe als CSS-Variablen am <html> setzen (Blau = Standardwerte aus app.css). */
export function setzeAkzent(name: string) {
  const st = document.documentElement.style;
  const a = AKZENTE.find(([k]) => k === name);
  if (!a || name === 'blau') {
    for (const v of ['--akzent-hell', '--akzent-dunkel', '--akzent-soft-hell', '--akzent-soft-dunkel', '--akzent-text-dunkel']) st.removeProperty(v);
    return;
  }
  st.setProperty('--akzent-hell', a[1]);
  st.setProperty('--akzent-dunkel', a[2]);
  st.setProperty('--akzent-soft-hell', `color-mix(in srgb, ${a[1]} 16%, #fff)`);
  st.setProperty('--akzent-text-dunkel', '#141414');
  st.setProperty('--akzent-soft-dunkel', `color-mix(in srgb, ${a[2]} 24%, #202020)`);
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

/** Figurensätze in der Reihenfolge des alten Programms */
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
];

/** Stimmt das Tempo der Partie mit der Liste „Zeitformate“ überein? (leer = alle) */
export function tempoErlaubt(g: GameEntry, liste: string): boolean {
  const l = liste.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  return !l.length || l.includes(tempoVon(g).toLowerCase());
}

/** Zeitlimit/Tiefe für Live-Analyse und gespeicherte Bewertungen */
export const sfGrenze = () =>
  opt.rb_bewertung_modus === 'tiefe' ? { depth: Math.max(1, opt.rb_bewertung_tiefe) } : { ms: Math.max(100, opt.rb_bewertung_zeit * 1000) };
