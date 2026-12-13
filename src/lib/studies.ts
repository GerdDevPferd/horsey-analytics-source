// Export › Lichess-Studie (wie studie_exportieren im alten Programm): je Repertoire-Datei eine Studie oder alle
// Repertoires als Kapitel einer Studie; neu anlegen (privat) oder eine vorhandene aktualisieren.
import { parsePgn, makePgn } from 'chessops/pgn';
import { get, set } from './db';
import { api } from './lichess.svelte';
import { readFile } from './files.svelte';
import type { LoadedRep } from './repertoires';
import { i18n } from './i18n.svelte';

/** Meldungen in der Sprache der Oberfläche */
const L = (de: string, en: string) => (i18n.lang === 'en' ? en : de);

export const STUDIE_ALLE = '__alle__';
export const TOKEN_HINWEIS = 'study:read, study:write';

export interface StudienEintrag {
  id: string;
  name: string;
  stand: string;
}
export const loadStudien = async () => (await get<Record<string, StudienEintrag>>('lichess-studies')) ?? {};
const saveStudien = (d: Record<string, StudienEintrag>) => set('lichess-studies', d);

export class StudienFehler extends Error {}

/** studien_id: ID aus Link oder ID */
export function studienId(text: string): string {
  const m = /(?:study\/)?([A-Za-z0-9]{8})(?:[/?#]|$)/.exec((text || '').trim());
  return m ? m[1] : '';
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function lichessApi(methode: string, pfad: string, daten?: Record<string, string>, log?: (t: string) => void): Promise<string> {
  for (let versuch = 0; versuch < 4; versuch++) {
    const r = await api(pfad, {
      method: methode,
      body: daten ? new URLSearchParams(daten) : undefined,
    });
    const text = await r.text();
    if (r.ok) return text;
    if (r.status === 429 && versuch < 3) {
      log?.('  Lichess bremst – warte eine Minute …');
      await pause(61000);
      continue;
    }
    if (r.status === 401 || r.status === 403)
      throw new StudienFehler(L(`Lichess lehnt den Zugriff ab. Die Anmeldung braucht die Berechtigungen „Studien lesen“ und „Studien erstellen, ändern, löschen“ (${TOKEN_HINWEIS}) – bitte in den Optionen bei Lichess ab- und wieder anmelden.`, `Lichess refuses access. The sign-in needs the permissions “Read studies” and “Create, update, delete studies” (${TOKEN_HINWEIS}). Please sign out of Lichess in the settings and sign in again.`));
    throw new StudienFehler(L(`Lichess antwortet ${r.status}: ${text.slice(0, 300)}`, `Lichess answers ${r.status}: ${text.slice(0, 300)}`));
  }
  throw new StudienFehler(L('Lichess bremst zu stark – bitte später noch einmal.', 'Lichess is rate-limiting. Please try again later.'));
}

/** repertoire_kapitel: [(name, pgn)] mit eindeutigen Namen, nur Kapitel mit Zügen */
export function repertoireKapitel(text: string): [string, string][] {
  const kapitel: [string, string][] = [];
  const namen = new Map<string, number>();
  for (const g of parsePgn(text)) {
    if (!g.moves.children.length) continue;
    let name = (g.headers.get('Event') ?? '').trim();
    if (!name || name === '?') name = `Kapitel ${kapitel.length + 1}`;
    name = name.slice(0, 90);
    const n = namen.get(name);
    if (n) {
      namen.set(name, n + 1);
      name = `${name} (${n + 1})`;
    } else namen.set(name, 1);
    kapitel.push([name, makePgn(g)]);
  }
  return kapitel;
}

/** studie_kapitel_holen: {name: kapitel_id} */
async function kapitelHolen(sid: string, log?: (t: string) => void): Promise<Record<string, string>> {
  const text = await lichessApi('GET', `/api/study/${sid}.pgn?clocks=false&comments=false&variations=false`, undefined, log);
  const erg: Record<string, string> = {};
  for (const block of text.split(/\n\s*\n(?=\[)/)) {
    const name = /\[ChapterName "(.*)"\]/.exec(block);
    const url = /\[ChapterURL "[^"]*\/([A-Za-z0-9]{8})"\]/.exec(block);
    if (name && url) erg[name[1].replace(/\\"/g, '"')] = url[1];
  }
  return erg;
}

async function kapitelImportieren(sid: string, name: string, pgn: string, farbe: string, log?: (t: string) => void): Promise<string> {
  const text = await lichessApi('POST', `/api/study/${sid}/import-pgn`, { pgn, name, orientation: farbe }, log);
  try {
    const k = JSON.parse(text).chapters ?? [];
    return k.length ? k[0].id : '';
  } catch {
    return '';
  }
}

const stand = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** studie_exportieren: pfad = Pfad der Datei oder STUDIE_ALLE. Gibt die Studien-ID zurück. */
export async function exportieren(reps: LoadedRep[], pfad: string, neu: boolean, studie: string, log: (t: string) => void): Promise<string> {
  let name: string;
  let kapitel: [string, string, string][] = [];
  if (pfad === STUDIE_ALLE) {
    name = 'Repertoire';
    const namen = new Set<string>();
    const sortiert = [...reps].sort((a, b) => Number(a.color !== 'white') - Number(b.color !== 'white') || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    for (const r of sortiert) {
      const kap = repertoireKapitel((await readFile(r.file)).text);
      for (const [kname, pgn] of kap) {
        let kn = (kap.length === 1 ? r.name : `${r.name}: ${kname}`).slice(0, 95);
        while (namen.has(kn)) kn += "'";
        namen.add(kn);
        kapitel.push([kn, pgn, r.color]);
      }
    }
  } else {
    const r = reps.find((x) => x.file.path === pfad);
    if (!r) throw new StudienFehler(L('Repertoire-Datei nicht gefunden.', 'Repertoire file not found.'));
    name = r.name;
    kapitel = repertoireKapitel((await readFile(r.file)).text).map(([k, pg]) => [k, pg, r.color]);
  }
  if (!kapitel.length) throw new StudienFehler(L(`${name}: keine Kapitel mit Zügen gefunden.`, `${name}: no chapters with moves found.`));
  if (kapitel.length > 64) {
    log(L(`  Achtung: ${kapitel.length} Kapitel – eine Lichess-Studie fasst höchstens 64. Die ersten 64 werden übertragen.`, `  Note: ${kapitel.length} chapters, but a Lichess study holds at most 64. The first 64 are transferred.`));
    kapitel = kapitel.slice(0, 64);
  }
  const alle = await loadStudien();
  const eintrag = alle[pfad];
  let sid: string;
  let neuN = 0;
  let aktN = 0;
  let uebrig: string[] = [];
  if (neu) {
    log(L(`Lege Lichess-Studie „${name}“ an (${kapitel.length} Kapitel) …`, `Creating Lichess study “${name}” (${kapitel.length} chapters) …`));
    const text = await lichessApi(
      'POST',
      '/api/study',
      { name: name.length >= 2 ? name.slice(0, 100) : `Repertoire ${name}`, visibility: 'private', computer: 'everyone', explorer: 'everyone', cloneable: 'owner', shareable: 'owner', chat: 'nobody', sticky: 'false' },
      log,
    );
    sid = JSON.parse(text).id;
    const leer = await kapitelHolen(sid, log); // das leere Startkapitel, das Lichess anlegt
    const ids: Record<string, string> = {};
    for (let i = 0; i < kapitel.length; i++) {
      const [kname, pgn, farbe] = kapitel[i];
      log(`  ${i + 1}/${kapitel.length}: ${kname}`);
      ids[kname] = await kapitelImportieren(sid, kname, pgn, farbe, log);
      await pause(1000);
    }
    for (const [kname, kid] of Object.entries(leer)) if (!(kname in ids)) await lichessApi('DELETE', `/api/study/${sid}/${kid}`, undefined, log);
    neuN = kapitel.length;
  } else {
    sid = studienId(studie) || eintrag?.id || '';
    if (!sid) throw new StudienFehler(L('Bitte den Link der Studie angeben, die aktualisiert werden soll.', 'Please enter the link of the study to update.'));
    log(L(`Aktualisiere Lichess-Studie ${sid} mit „${name}“ …`, `Updating Lichess study ${sid} with “${name}” …`));
    const vorhanden = await kapitelHolen(sid, log);
    for (let i = 0; i < kapitel.length; i++) {
      const [kname, pgn, farbe] = kapitel[i];
      if (kname in vorhanden) {
        log(L(`  ${i + 1}/${kapitel.length}: ${kname} – Züge ersetzt`, `  ${i + 1}/${kapitel.length}: ${kname} – moves replaced`));
        await lichessApi('POST', `/api/study/${sid}/${vorhanden[kname]}/moves`, { pgn }, log);
        aktN++;
      } else {
        log(L(`  ${i + 1}/${kapitel.length}: ${kname} – neues Kapitel`, `  ${i + 1}/${kapitel.length}: ${kname} – new chapter`));
        await kapitelImportieren(sid, kname, pgn, farbe, log);
        neuN++;
      }
      await pause(1000);
    }
    const k = new Set(kapitel.map((x) => x[0]));
    uebrig = Object.keys(vorhanden).filter((x) => !k.has(x));
  }
  alle[pfad] = { id: sid, name, stand: stand() };
  await saveStudien(alle);
  log(L(`Fertig: https://lichess.org/study/${sid} · ${aktN} Kapitel aktualisiert, ${neuN} neu.`, `Done: https://lichess.org/study/${sid} · ${aktN} chapters updated, ${neuN} new.`));
  if (uebrig.length) log(L('  Nur in der Studie (nicht gelöscht): ', '  Only in the study (not deleted): ') + uebrig.join(', '));
  return sid;
}
