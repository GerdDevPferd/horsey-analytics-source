// Spielerseite (Editor › Gegner, Leon 29.12.): Kennzahlen aus den geladenen Partien eines Spielers.
import { Chess } from 'chessops/chess';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { epd } from './trainer';
import type { Account, DGame } from './derive';
import type { GameEntry } from './games';

export interface Bilanz {
  s: number;
  r: number;
  v: number;
  /** mit Ergebnis */
  n: number;
  /** Punkte in Prozent, null ohne Partien */
  p: number | null;
}

export function bilanz(spiele: Pick<DGame, 'e'>[]): Bilanz {
  let s = 0;
  let r = 0;
  let v = 0;
  for (const { e } of spiele) {
    if (e === 1) s++;
    else if (e === 0) v++;
    else if (e !== null) r++;
  }
  const n = s + r + v;
  return { s, r, v, n, p: n ? Math.round((100 * (s + r / 2)) / n) : null };
}

/** Bedenkzeiten, die in den Partien vorkommen, häufigste zuerst */
export function tempi(spiele: DGame[]): string[] {
  const n = new Map<string, number>();
  for (const g of spiele) if (g.c) n.set(g.c, (n.get(g.c) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** So viele Halbzüge zählen für den Namen der Eröffnung */
const NAME_HALBZUEGE = 24;
interface Benannt {
  /** Familie, „Sicilian Defense“; ohne bekannten Namen die ersten beiden Züge */
  familie: string;
  /** Zugfolge (UCI) bis zur ersten Stellung, die den Namen dieser Familie trägt */
  weg: string[];
}
let nameCache = new WeakMap<DGame, Benannt>();
let cacheTab: unknown;

/** Eröffnungsfamilie einer Partie: tiefste benannte Stellung, wie bei Lichess auch nach Zugumstellungen */
export function eroeffnungVon(g: DGame, tab: Record<string, string>): Benannt {
  if (cacheTab !== tab) {
    nameCache = new WeakMap();
    cacheTab = tab;
  }
  const da = nameCache.get(g);
  if (da) return da;
  const pos = Chess.default();
  const namen: (string | undefined)[] = [];
  const sans: string[] = [];
  for (const u of g.z.slice(0, NAME_HALBZUEGE)) {
    const m = parseUci(u);
    if (!m || !pos.isLegal(m)) break;
    if (sans.length < 2) sans.push(makeSan(pos, m));
    pos.play(m);
    namen.push(tab[epd(pos)]?.split(':')[0].trim());
  }
  const familie = [...namen].reverse().find(Boolean);
  const x = familie ? { familie, weg: g.z.slice(0, namen.indexOf(familie) + 1) } : { familie: sans.length ? `1. ${sans.join(' ')}` : '–', weg: g.z.slice(0, sans.length) };
  nameCache.set(g, x);
  return x;
}

export interface Eroeffnung extends Bilanz {
  name: string;
  /** alle Partien, auch ohne Ergebnis */
  partien: number;
  /** häufigste Zugfolge dorthin */
  weg: string[];
}

/** Eröffnungen einer Farbe, häufigste zuerst */
export function eroeffnungen(spiele: DGame[], weiss: boolean, tab: Record<string, string>): Eroeffnung[] {
  const m = new Map<string, { gs: DGame[]; wege: Map<string, number> }>();
  for (const g of spiele) {
    if (g.w !== weiss) continue;
    const { familie, weg } = eroeffnungVon(g, tab);
    const x = m.get(familie) ?? { gs: [] as DGame[], wege: new Map<string, number>() };
    m.set(familie, x);
    x.gs.push(g);
    const k = weg.join(' ');
    x.wege.set(k, (x.wege.get(k) ?? 0) + 1);
  }
  return [...m]
    .map(([name, { gs, wege }]) => ({ name, partien: gs.length, weg: [...wege].sort((a, b) => b[1] - a[1])[0][0].split(' ').filter(Boolean), ...bilanz(gs) }))
    .sort((a, b) => b.partien - a.partien || a.name.localeCompare(b.name));
}

export interface GegnerZeile extends Bilanz {
  name: string;
  partien: number;
  zuletzt: number;
}
/** Gegner, gegen die der Spieler mindestens zweimal gespielt hat, häufigste zuerst */
export function haeufigeGegner(spiele: DGame[]): GegnerZeile[] {
  const m = new Map<string, DGame[]>();
  for (const g of spiele) {
    if (!g.g) continue;
    const k = g.g.toLowerCase();
    const gs = m.get(k);
    if (gs) gs.push(g);
    else m.set(k, [g]);
  }
  return [...m.values()]
    .filter((gs) => gs.length > 1)
    .map((gs) => ({ name: gs[0].g!, partien: gs.length, zuletzt: Math.max(...gs.map((g) => g.t ?? 0)), ...bilanz(gs) }))
    .sort((a, b) => b.partien - a.partien || b.zuletzt - a.zuletzt);
}

const monat = (t: number) => {
  const d = new Date(t * 1000);
  return d.getFullYear() * 12 + d.getMonth();
};
export interface Monat {
  /** Jahr·12 + Monat (0–11) */
  m: number;
  n: number;
  /** letzte Wertung des Monats je Bedenkzeit */
  wertung: Record<string, number>;
}
/** Partien und Wertung je Monat, lückenlos bis zum letzten Monat mit Partien; höchstens `max` Monate */
export function monate(spiele: DGame[], max = 24): Monat[] {
  const mit = spiele.filter((g) => g.t).sort((a, b) => a.t! - b.t!);
  if (!mit.length) return [];
  const bis = monat(mit[mit.length - 1].t!);
  const von = Math.max(monat(mit[0].t!), bis - max + 1);
  const out: Monat[] = Array.from({ length: bis - von + 1 }, (_, i) => ({ m: von + i, n: 0, wertung: {} }));
  for (const g of mit) {
    const x = out[monat(g.t!) - von];
    if (!x) continue;
    x.n++;
    if (g.r) x.wertung[g.c ?? ''] = g.r;
  }
  return out;
}

/** aktuelle Wertung je Bedenkzeit (aus der jeweils letzten Partie), meistgespielte zuerst */
export function wertungen(spiele: DGame[]): { c: string; r: number }[] {
  const m = new Map<string, { t: number; r: number; n: number }>();
  for (const g of spiele) {
    if (!g.r) continue;
    const x = m.get(g.c ?? '');
    if (!x) m.set(g.c ?? '', { t: g.t ?? 0, r: g.r, n: 1 });
    else {
      x.n++;
      if ((g.t ?? 0) > x.t) [x.t, x.r] = [g.t ?? 0, g.r];
    }
  }
  return [...m].sort((a, b) => b[1].n - a[1].n).map(([c, x]) => ({ c, r: x.r }));
}

/** deine Partien gegen diesen Spieler, neueste zuerst; `e` = Punkte aus deiner Sicht */
export function gegenDich(acc: Pick<Account, 'name' | 'plattform'>, partien: GameEntry[]): (GameEntry & { e: number | null })[] {
  const n = acc.name.trim().toLowerCase();
  const pf = acc.plattform ?? 'lichess';
  return partien
    .filter((g) => g.gegner?.trim().toLowerCase() === n && (g.plattform === pf || (pf === 'pgn' && g.plattform === 'eigen')))
    .sort((a, b) => b.zeit_ms - a.zeit_ms)
    .map((g) => {
      const w = g.ergebnis === '1-0' ? 1 : g.ergebnis === '0-1' ? 0 : g.ergebnis === '1/2-1/2' ? 0.5 : null;
      return { ...g, e: w === null ? null : g.farbe === 'white' ? w : 1 - w };
    });
}

/** Link zur Partie beim Anbieter */
export function partieUrl(acc: Pick<Account, 'plattform'>, g: DGame): string {
  if (!g.id || acc.plattform === 'pgn') return '';
  return acc.plattform === 'chesscom' ? `https://www.chess.com/game/${g.id}` : `https://lichess.org/${g.id}${g.w ? '' : '/black'}`;
}
