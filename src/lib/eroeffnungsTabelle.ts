// Eröffnungsnamen für Partien ohne Lichess-Namen (Chess.com, ältere Partien) wie eroeffnungs_tabelle /
// eroeffnung_bestimmen im alten Programm: aus der freien Lichess-Liste (github.com/lichess-org/chess-openings, CC0)
// über die Stellung – also auch bei Zugumstellungen; der Name der tiefsten bekannten Stellung der ersten 40 Halbzüge.
import { holen } from './netz';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { get, set } from './db';
import { epd } from './trainer';
import type { GameEntry } from './games';

let tabelle: Record<string, string> | null = null;

/** {epd: Name}; einmal geladen und gespeichert (kürzester Name je Stellung, wie Lichess). */
export async function eroeffnungsTabelle(): Promise<Record<string, string>> {
  if (tabelle) return tabelle;
  // Einstieg und Partien-Check fragen gleichzeitig: einmal laden genügt
  return (tabelleLaden ??= tabelleHolen().finally(() => (tabelleLaden = null)));
}
let tabelleLaden: Promise<Record<string, string>> | null = null;
async function tabelleHolen(): Promise<Record<string, string>> {
  const gespeichert = await get<Record<string, string>>('opening-epd');
  if (gespeichert && Object.keys(gespeichert).length) return (tabelle = gespeichert);
  const tab: Record<string, string> = {};
  console.info('Lade die Liste der Eröffnungsnamen von Lichess (einmalig) …');
  for (const b of 'abcde') {
    const r = await holen(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${b}.tsv`, {}, 'GitHub');
    if (!r.ok) throw new Error(`Eröffnungsnamen: HTTP ${r.status}`);
    for (const zeile of (await r.text()).split('\n').slice(1)) {
      const teile = zeile.split('\t');
      if (teile.length < 3) continue;
      const pos = Chess.default();
      let ok = true;
      for (const san of teile[2].replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean)) {
        const m = parseSan(pos, san);
        if (!m) {
          ok = false;
          break;
        }
        pos.play(m);
      }
      if (!ok) continue;
      const k = epd(pos);
      const name = teile[1].trim();
      if (tab[k] === undefined || name.length < tab[k].length) tab[k] = name;
    }
  }
  await set('opening-epd', tab);
  return (tabelle = tab);
}

/** Name aus der tiefsten bekannten Stellung der ersten 40 Halbzüge, sonst undefined. */
export function eroeffnungBestimmen(moves: string, tab: Record<string, string>): string | undefined {
  const pos = Chess.default();
  let name: string | undefined;
  const sans = moves.split(' ').filter(Boolean).slice(0, 40);
  for (const san of sans) {
    const m = parseSan(pos, san);
    if (!m) break;
    pos.play(m);
    name = tab[epd(pos)] ?? name;
  }
  return name;
}

/** Partien ohne Lichess-Namen (Chess.com) bekommen einmal einen Namen aus der Tabelle. Liefert die Zahl. */
export async function eroeffnungenErgaenzen(partien: GameEntry[]): Promise<number> {
  const offen = partien.filter((g) => (g.plattform === 'chesscom' || !g.opening) && !g.opTab);
  if (!offen.length) return 0;
  let tab: Record<string, string>;
  try {
    tab = await eroeffnungsTabelle();
  } catch (e) {
    console.warn(`Eröffnungsnamen nicht geladen (${(e as Error).message}) – Partien ohne Namen heißen „Übrige“.`);
    return 0;
  }
  for (const g of offen) {
    g.opening = eroeffnungBestimmen(g.moves, tab);
    g.opTab = true;
  }
  console.info(`Eröffnungsnamen für ${offen.length} Partien ohne Lichess-Namen bestimmt.`);
  return offen.length;
}

let ecoTab: Record<string, string> | null = null;
/** {epd: „ECO|Name“} aus derselben Lichess-Liste (Analyse: ECO und Eröffnung automatisch, Leon 15.12.) */
export async function ecoTabelle(): Promise<Record<string, string>> {
  if (ecoTab) return ecoTab;
  // gleichzeitige Anfragen teilen sich das Laden; nach einem Fehler (offline) erst nach einer Minute wieder
  ecoLaden ??= ecoTabelleLaden().catch((e) => {
    setTimeout(() => (ecoLaden = null), 60000);
    throw e;
  });
  return ecoLaden;
}
let ecoLaden: Promise<Record<string, string>> | null = null;
async function ecoTabelleLaden(): Promise<Record<string, string>> {
  const gespeichert = await get<Record<string, string>>('opening-eco');
  if (gespeichert && Object.keys(gespeichert).length) return (ecoTab = gespeichert);
  const tab: Record<string, string> = {};
  for (const b of 'abcde') {
    const r = await holen(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${b}.tsv`, {}, 'GitHub');
    if (!r.ok) throw new Error(`Eröffnungsnamen: HTTP ${r.status}`);
    for (const zeile of (await r.text()).split('\n').slice(1)) {
      const teile = zeile.split('\t');
      if (teile.length < 3) continue;
      const pos = Chess.default();
      let ok = true;
      for (const san of teile[2].replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean)) {
        const m = parseSan(pos, san);
        if (!m) {
          ok = false;
          break;
        }
        pos.play(m);
      }
      if (!ok) continue;
      const k = epd(pos);
      const name = teile[1].trim();
      const alt = tab[k];
      if (alt === undefined || name.length < alt.length - alt.indexOf('|') - 1) tab[k] = teile[0].trim() + '|' + name;
    }
  }
  await set('opening-eco', tab);
  return (ecoTab = tab);
}

/** ECO und Name der tiefsten bekannten Stellung einer Zugfolge (Stellungen nach jedem Halbzug als EPD) */
export async function ecoVon(epds: string[]): Promise<{ eco: string; name: string } | null> {
  try {
    const tab = await ecoTabelle();
    let treffer: string | undefined;
    for (const e of epds.slice(0, 40)) treffer = tab[e] ?? treffer;
    if (!treffer) return null;
    const [eco, name] = treffer.split('|');
    return { eco, name };
  } catch {
    return null;
  }
}
