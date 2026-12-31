// Protokoll › Daten & Listen (wie daten_listen_html/_dl_eintraege im alten Programm): was die Vorgänge gesammelt
// oder berechnet haben – nur Eigenschaften, nicht der Inhalt. Zurücksetzen löscht nichts: die Einträge der
// Browser-Datenbank kommen unter „zurückgesetzt|<Zeit> <Liste>|<Schlüssel>“ beiseite.
import { get, set, del, keys } from './db';
import { i18n } from './i18n.svelte';
import { job } from './batch.svelte';
import { run } from './gamesRun.svelte';

export interface Zeile {
  key: string;
  name: string;
  umfang: string;
  quelle: string;
  stand: string;
  groesse: string;
  schluessel: string[];
  vorhanden: boolean;
  zs: boolean;
}

type D = Record<string, unknown> | null | undefined;
const n = (d: D, k: string) => {
  const v = d?.[k];
  return Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0;
};

interface Eintrag {
  key: string;
  de: string;
  en: string;
  qDe: string;
  qEn: string;
  /** IDB-Schlüssel; mit * am Ende = Präfix */
  idb: string[];
  zs: boolean;
  laeuft?: () => boolean;
}

const EINTRAEGE: Eintrag[] = [
  { key: 'lc', de: 'Partien und Bewertungen', en: 'Games and evaluations', qDe: 'Partien-Check (Start oder Knopf „Partien prüfen“)', qEn: 'Games Check (start or button “Check games”)', idb: ['games'], zs: true, laeuft: () => run.busy || job.kind === 'rate' },
  { key: 'prognose', de: 'Prognose', en: 'Forecast', qDe: 'Auswertung › Prognose „Berechnen“', qEn: 'Insights › Forecast “Calculate”', idb: ['prognose'], zs: true, laeuft: () => job.kind === 'prog' },
  { key: 'kritisch', de: 'Kritische Stellungen', en: 'Critical positions', qDe: 'Trainer › Kritisch „Suchen“', qEn: 'Trainer › Critical “Search”', idb: ['critical'], zs: true, laeuft: () => job.kind === 'critical' },
  { key: 'taktik', de: 'Taktik', en: 'Tactics', qDe: 'Trainer › Taktik „Suchen“', qEn: 'Trainer › Tactics “Search”', idb: ['tactics'], zs: true, laeuft: () => job.kind === 'tactics' },
  { key: 'endspiele', de: 'Endspiele', en: 'Endgames', qDe: 'Trainer › Endspiele „Suchen“', qEn: 'Trainer › Endgames “Search”', idb: ['endgames'], zs: true, laeuft: () => job.kind === 'endgames' },
  { key: 'vorteil', de: 'Vorteil verwerten', en: 'Conversion', qDe: 'Trainer › Vorteil verwerten (beim Öffnen und „Partien durchsuchen“)', qEn: 'Trainer › Conversion (on opening and “Search games”)', idb: ['vorteil'], zs: true, laeuft: () => job.kind === 'vorteil' },
  { key: 'explorer', de: 'Lichess-Datenbank-Zahlen', en: 'Lichess database figures', qDe: 'Lichess-Datenbank, bei jeder Abfrage', qEn: 'Lichess database, with every query', idb: ['ex|*'], zs: true, laeuft: () => job.busy || run.busy },
  { key: 'cloud', de: 'Fertige Bewertungen und Fehlerquoten', en: 'Ready-made evaluations and error rates', qDe: 'Lichess-Datenbank, Stockfish-Kasten und Berechnungen', qEn: 'Lichess database, Stockfish panel and calculations', idb: ['ce|*', 'fq|*'], zs: true, laeuft: () => job.busy || run.busy },
  { key: 'schlecht', de: 'Schwache Stellungen', en: 'Weak positions', qDe: 'Repertoire › Werkzeuge › Stellungen › Schwache „Prüfen“', qEn: 'Repertoire › Tools › Positions › Weak “Check”', idb: ['weak'], zs: true, laeuft: () => job.kind === 'weak' },
  { key: 'fallen', de: 'Fallen', en: 'Traps', qDe: 'Repertoire › Werkzeuge › Stellungen › Fallen „Suchen“', qEn: 'Repertoire › Tools › Positions › Traps “Search”', idb: ['traps'], zs: true, laeuft: () => job.kind === 'traps' },
  { key: 'selten', de: 'Seltene Stellungen', en: 'Rare positions', qDe: 'Repertoire › Werkzeuge › Stellungen › Seltene „Berechnen“', qEn: 'Repertoire › Tools › Positions › Rare “Calculate”', idb: ['rare'], zs: false },
  { key: 'ableiten', de: 'Abgeleitete Repertoires', en: 'Derived repertoires', qDe: 'Repertoire › Werkzeuge › Ableiten „Partien laden“', qEn: 'Repertoire › Tools › Derive “Load games”', idb: ['derive'], zs: false },
  { key: 'gegner', de: 'Gegner-Auswertungen', en: 'Opponent analyses', qDe: 'Repertoire › Gegner', qEn: 'Repertoire › Opponent', idb: ['opponents'], zs: false },
  { key: 'vorbereitung', de: 'Vorbereitung auf Gegner', en: 'Opponent preparation', qDe: 'Repertoire › Gegner › Vorbereitung', qEn: 'Repertoire › Opponent › Preparation', idb: ['vorbereitung'], zs: false },
  { key: 'trainer', de: 'Lernstand im Trainer', en: 'Trainer progress', qDe: 'Trainer (jede Übung, Partien als Wiederholung)', qEn: 'Trainer (every exercise, games as repetition)', idb: ['trainer'], zs: false },
  { key: 'rc', de: 'Bericht „Repertoire prüfen“', en: 'Report “Check repertoire”', qDe: 'Auswertung › Rep.-Check', qEn: 'Insights › Rep. check', idb: ['rc-verlauf', 'rc-zeit'], zs: false },
];

const datum = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

function umfang(key: string, d: D, en: boolean, anzahl: number, aeltester = 0): string {
  const z = (x: number) => x.toLocaleString(en ? 'en-US' : 'de-DE');
  if (!d || typeof d !== 'object') return '';
  switch (key) {
    case 'lc': {
      const ps = Object.values((d.partien ?? {}) as Record<string, { evals?: unknown; evals_lokal?: Record<string, number>; zeit_ms?: number; plattform?: string; tempo?: string }>);
      const bew = ps.filter((e) => (Array.isArray(e.evals) && e.evals.length) || (e.evals_lokal && Object.keys(e.evals_lokal).length)).length;
      let txt = en ? `${z(ps.length)} games, ${z(bew)} with evaluation` : `${z(ps.length)} Partien, ${z(bew)} mit Bewertung`;
      // genauere Angaben (Leons Liste 20): Zeitraum, Plattformen, Tempi
      const zeiten = ps.map((e) => e.zeit_ms ?? 0).filter((x) => x > 0);
      if (zeiten.length) txt += ` · ${datum(Math.min(...zeiten))} – ${datum(Math.max(...zeiten))}`;
      const zaehl = (f: (e: (typeof ps)[number]) => string | undefined) => {
        const m = new Map<string, number>();
        for (const e of ps) {
          const k = f(e);
          if (k) m.set(k, (m.get(k) ?? 0) + 1);
        }
        return [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${z(v)}`).join(', ');
      };
      const pl = zaehl((e) => (e.plattform === 'chesscom' ? 'Chess.com' : e.plattform ? 'Lichess' : undefined));
      if (pl) txt += ` · ${pl}`;
      const tp = zaehl((e) => e.tempo);
      if (tp) txt += ` · ${tp}`;
      return txt;
    }
    case 'prognose':
      return en ? `${z(n(d, 'spiele'))} games, ${z(n(d, 'evals'))} positions evaluated` : `${z(n(d, 'spiele'))} Partien, ${z(n(d, 'evals'))} Stellungen bewertet`;
    case 'kritisch': {
      const g = (d.geprueft ?? {}) as Record<string, unknown>;
      const k = Object.values(g).filter((x) => x).length;
      return en ? `${z(k)} critical of ${z(Object.keys(g).length)} checked positions` : `${z(k)} kritische von ${z(Object.keys(g).length)} geprüften Stellungen`;
    }
    case 'taktik':
    case 'vorteil':
    case 'endspiele': {
      const was = key !== 'endspiele' ? (en ? 'puzzles' : 'Aufgaben') : en ? 'endgames' : 'Endspiele';
      const g = n(d, 'geloescht');
      return (en ? `${z(n(d, 'aufgaben'))} ${was} from ${z(n(d, 'partien'))} games` : `${z(n(d, 'aufgaben'))} ${was} aus ${z(n(d, 'partien'))} Partien`) + (g ? (en ? `, ${g} deleted` : `, ${g} gelöscht`) : '');
    }
    case 'cloud':
      return `${z(anzahl)} ` + (en ? 'positions' : 'Stellungen');
    case 'explorer':
      return `${z(anzahl)} ` + (en ? 'positions' : 'Stellungen') + (aeltester ? (en ? ` · oldest from ${datum(aeltester)}, kept 30 days` : ` · älteste vom ${datum(aeltester)}, gespeichert 30 Tage`) : '');
    case 'schlecht':
      return en ? `${z(n(d, 'zuege'))} positions, ${z(n(d, 'enden'))} line ends` : `${z(n(d, 'zuege'))} Stellungen, ${z(n(d, 'enden'))} Linien-Enden`;
    case 'fallen':
      return `${z(n(d, 'stellungen'))} ` + (en ? 'positions' : 'Stellungen');
    case 'selten': {
      const fa = (d.farben ?? {}) as Record<string, { selten?: number }>;
      const sel = Object.values(fa).reduce((s, v) => s + (typeof v?.selten === 'number' ? v.selten : 0), 0);
      const np = Math.trunc(Number(d.partien ?? 0));
      return en ? `${z(sel)} rare lines, for ${z(np)} games` : `${z(sel)} seltene Linien, für ${z(np)} Partien`;
    }
    case 'ableiten':
      return Object.entries(d as Record<string, { name?: string; spiele?: unknown[] }>)
        .filter(([, v]) => v && typeof v === 'object')
        .map(([k, v]) => `${v.name ?? k}: ${z((v.spiele ?? []).length)} ` + (en ? 'games' : 'Partien'))
        .join(', ');
    case 'gegner':
      return Object.entries(d as Record<string, { name?: string; weg?: boolean }>)
        .filter(([, v]) => v && typeof v === 'object' && !v.weg)
        .map(([k, v]) => String(v.name ?? k))
        .join(', ');
    case 'trainer':
      return `${z(n(d, 'karten'))} ` + (en ? 'cards with learning progress' : 'Karten mit Lernstand');
    case 'rc':
      return '';
  }
  return '';
}

const zeitText = (ms: number) => {
  const d = new Date(ms);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

async function schluesselVon(e: Eintrag, alle: string[]): Promise<string[]> {
  const aus: string[] = [];
  for (const k of e.idb) {
    if (k.endsWith('*')) aus.push(...alle.filter((x) => x.startsWith(k.slice(0, -1))));
    else if (alle.includes(k)) aus.push(k);
  }
  return aus;
}

export async function zeilen(en: boolean): Promise<Zeile[]> {
  const alle = await keys();
  const out: Zeile[] = [];
  for (const e of EINTRAEGE) {
    const ks = await schluesselVon(e, alle);
    let groesse = 0;
    let stand = '';
    let d: D = null;
    let neueste = 0;
    let aeltester = 0;
    for (const k of ks) {
      const v = await get<unknown>(k);
      groesse += JSON.stringify(v ?? null).length;
      const tt = (v as { t?: number } | null)?.t;
      if (typeof tt === 'number' && (!aeltester || tt < aeltester)) aeltester = tt;
      if (k === ks[0]) d = v as D;
      const t = (v as { t?: number; zeit?: number | string } | null)?.zeit ?? (v as { t?: number } | null)?.t;
      if (typeof t === 'string' && t) stand = t;
      else if (typeof t === 'number' && t > neueste) neueste = t;
    }
    if (e.key === 'rc') neueste = ((await get<number>('rc-zeit')) ?? 0) || neueste;
    if (e.key === 'lc') neueste = ((d as { lauf?: { zeit?: number } } | null)?.lauf?.zeit ?? 0) || neueste;
    if (!stand && neueste) stand = zeitText(neueste);
    const gr = ks.length ? (groesse >= 1048576 ? `${(groesse / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(groesse / 1024))} KB`) : '';
    let um = '';
    try {
      um = ks.length ? umfang(e.key, e.key === 'explorer' || e.key === 'cloud' ? ({} as D) : d, en, ks.length, aeltester) : '';
    } catch {
      um = '';
    }
    out.push({
      key: e.key,
      name: en ? e.en : e.de,
      umfang: um,
      quelle: en ? e.qEn : e.qDe,
      stand,
      groesse: gr,
      schluessel: e.key === 'explorer' && ks.length ? ['ex|…'] : e.key === 'cloud' && ks.length ? ['ce|…'] : ks,
      vorhanden: ks.length > 0,
      zs: e.zs,
    });
  }
  return out;
}

/** zuruecksetzen: Einträge beiseitelegen (nichts löschen). Gibt eine Fehlermeldung zurück oder ''. */
export async function zuruecksetzen(key: string): Promise<string> {
  const e = EINTRAEGE.find((x) => x.key === key && x.zs);
  if (!e) return '?';
  if (e.laeuft?.()) return i18n.lang === 'en' ? 'Running right now – cancel it or wait first.' : 'Läuft gerade – erst abbrechen oder warten.';
  const d = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  const marke = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())} ${key}`;
  const ks = await schluesselVon(e, await keys());
  for (const k of ks) {
    await set(`zurückgesetzt|${marke}|${k}`, await get<unknown>(k));
    await del(k);
  }
  console.log(`Zurückgesetzt: ${e.de} (${ks.length} Einträge nach „zurückgesetzt|${marke}“)`);
  return '';
}
