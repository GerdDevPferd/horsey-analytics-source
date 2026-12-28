// Partien der Datenbank hinzufügen, ändern, löschen und zurückholen (Leon 28.12.). Alles geht in den Bestand der
// Auswertung (IDB „games“) und gilt sofort für alle Reiter.
import * as A from './analysis';
import { aendern, get, set } from './db';
import { eroeffnungenErgaenzen } from './eroeffnungsTabelle';
import { checkGame, type Color, type GameEntry, type GamesData } from './games';
import { ensureLoaded, kontoNamen, run } from './gamesRun.svelte';
import * as P from './partieAufnahme';
import { aufnehmen, entfernen } from './partieGeloescht';

/** im Speicher und in der Ablage; f läuft zweimal, einmal je Bestand */
async function festhalten(f: (d: GamesData) => void) {
  const d = await ensureLoaded();
  f(d);
  run.version++;
  await aendern<GamesData>('games', (alt) => {
    const x = alt ?? { partien: {}, letzte_partie_ms: 0, letzte_cc_ms: 0 };
    f(x);
    return x;
  });
}

const NAMEN = 'eigene-namen';
/** Schlüssel der Namen, unter denen du spielst: Konten und was du beim Hinzufügen gewählt hast */
export async function meineNamen(): Promise<{ keys: Set<string>; name: string }> {
  const k = await kontoNamen();
  const eigen = (await get<string[]>(NAMEN)) ?? [];
  return { keys: new Set([...eigen, ...k.lichess, ...k.chesscom].map(P.namensKey).filter(Boolean)), name: eigen[0] ?? '' };
}
export async function namenMerken(namen: string[]) {
  const alt = (await get<string[]>(NAMEN)) ?? [];
  const neu = [...namen, ...alt].filter((n, i, l) => P.namensKey(n) && l.findIndex((x) => P.namensKey(x) === P.namensKey(n)) === i);
  if (neu.length !== alt.length || neu[0] !== alt[0]) await set(NAMEN, neu.slice(0, 10));
}

export interface Aufnahme {
  neu: GameEntry[];
  /** schon in der Datenbank */
  doppelt: number;
  /** keine Züge oder nicht aus der Grundstellung */
  ungueltig: number;
}
export async function hinzufuegen(l: { tab: A.Tab; farbe: Color }[]): Promise<Aufnahme> {
  const d = await ensureLoaded();
  const jetzt = Date.now();
  const da = new Set(Object.keys(d.partien));
  const neu: GameEntry[] = [];
  const mitText: A.Saved[] = [];
  let doppelt = 0;
  let ungueltig = 0;
  for (const { tab, farbe } of l) {
    const g = P.partieAus(tab, farbe, jetzt);
    if (!g) ungueltig++;
    else if (da.has(g.id)) doppelt++;
    else {
      da.add(g.id);
      neu.push(g);
      if (!tab.id && P.hatAnmerkungen(tab.knoten) && !tab.eingabe)
        mitText.push({ id: crypto.randomUUID().replace(/-/g, '').slice(0, 10), name: tab.name || A.metaName(tab.meta), knoten: tab.knoten as A.Knoten[], akt: 0, dreh: farbe === 'black', zeit: jetzt / 1000, meta: { ...tab.meta, farbe }, partie: g.id });
    }
  }
  if (!neu.length) return { neu, doppelt, ungueltig };
  await eroeffnungenErgaenzen(neu);
  for (const g of neu) if (run.index) g.check = checkGame(g, run.index);
  await festhalten((x) => aufnehmen(x, neu, jetzt));
  if (mitText.length) {
    const alle = [...(await A.loadSaved()), ...mitText];
    for (const a of mitText) await A.anPgnSchreiben(a, alle);
    await A.storeSaved(alle);
  }
  return { neu, doppelt, ungueltig };
}
/** Partiedaten einer selbst hinzugefügten Partie ändern; die Züge bleiben */
export async function datenAendern(id: string, meta: A.Meta) {
  const jetzt = Date.now();
  await festhalten((d) => {
    const g = d.partien[id];
    if (g?.plattform === 'eigen') d.partien[id] = { ...g, ...P.felderAus(meta, meta.farbe ?? g.farbe), geaendert: jetzt };
  });
}
export const loeschen = (ids: string[]) => {
  const jetzt = Date.now();
  return festhalten((d) => entfernen(d, ids, jetzt));
};
export const zurueckholen = (l: GameEntry[]) => {
  const jetzt = Date.now();
  return festhalten((d) => aufnehmen(d, l, jetzt));
};

/** PGN lesen, ohne die App anzuhalten: in Stücken von 40 Partien */
export async function pgnLesen(text: string, stand: (n: number) => void): Promise<A.Tab[]> {
  const teile = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n(?=\[Event )/);
  const out: A.Tab[] = [];
  for (let i = 0; i < teile.length; i += 40) {
    out.push(...A.pgnZuTabs(teile.slice(i, i + 40).join('\n'), 1000));
    stand(out.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}
