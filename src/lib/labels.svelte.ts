// Eigene Labels für Stellungen (Leon 19.12.): im Eröffnungstrainer und im Editor vergeben, im Editor durch alle
// Stellungen mit einem Label klicken – etwa um für ähnliche Situationen eine ähnliche Antwort zu finden.
// Gespeichert je Stellung (EPD), gilt also in allen Repertoire-Dateien und überall, wo die Stellung vorkommt.
import { get, set } from './db';
import { epdVon } from './stellung';

export interface LabelDaten {
  /** EPD → Labels */
  pos: Record<string, string[]>;
  /** alle bekannten Labels (auch ohne Stellung), in Reihenfolge des Anlegens */
  namen: string[];
  zeit: number;
  /** wann sich die Labels einer Stellung zuletzt geändert haben, auch wenn keins mehr da ist (seit 31.12.) */
  zeiten?: Record<string, number>;
  /** zuletzt gelöschte oder wieder angelegte Labels */
  namenWeg?: Record<string, { z: number; weg: boolean }>;
}

const KEY = 'stellungs-labels';
export const labels = $state<{ d: LabelDaten; geladen: boolean }>({ d: { pos: {}, namen: [], zeit: 0, zeiten: {}, namenWeg: {} }, geladen: false });

let laden: Promise<void> | null = null;
export function labelsLaden(): Promise<void> {
  laden ??= get<LabelDaten>(KEY).then((d) => {
    if (d) labels.d = { pos: d.pos ?? {}, namen: d.namen ?? [], zeit: d.zeit ?? 0, zeiten: d.zeiten ?? {}, namenWeg: d.namenWeg ?? {} };
    labels.geladen = true;
  });
  return laden;
}

async function speichern() {
  labels.d.zeit = Date.now();
  await set(KEY, JSON.parse(JSON.stringify(labels.d)));
}

const geaendert = (epd: string) => (labels.d.zeiten![epd] = Date.now());
const nameMerken = (name: string, weg: boolean) => {
  if (weg || labels.d.namenWeg![name]) labels.d.namenWeg![name] = { z: Date.now(), weg };
};

export { epdVon };

export function labelsVon(epd: string): string[] {
  return labels.d.pos[epd] ?? [];
}

export async function umschalten(epd: string, name: string) {
  const l = labelsVon(epd);
  const neu = l.includes(name) ? l.filter((x) => x !== name) : [...l, name];
  if (neu.length) labels.d.pos[epd] = neu;
  else delete labels.d.pos[epd];
  geaendert(epd);
  if (!labels.d.namen.includes(name)) {
    labels.d.namen = [...labels.d.namen, name];
    nameMerken(name, false);
  }
  await speichern();
}

export async function anlegen(epd: string, name: string) {
  name = name.trim().slice(0, 40);
  if (!name) return;
  if (labelsVon(epd).includes(name)) return;
  await umschalten(epd, name);
}

/** Label überall entfernen */
export async function loeschen(name: string) {
  for (const [e, l] of Object.entries(labels.d.pos)) {
    if (!l.includes(name)) continue;
    const neu = l.filter((x) => x !== name);
    geaendert(e);
    if (neu.length) labels.d.pos[e] = neu;
    else delete labels.d.pos[e];
  }
  labels.d.namen = labels.d.namen.filter((x) => x !== name);
  nameMerken(name, true);
  await speichern();
}

/** Label umbenennen (oder mit einem bestehenden zusammenlegen) */
export async function umbenennen(alt: string, neu: string) {
  neu = neu.trim().slice(0, 40);
  if (!neu || neu === alt) return;
  for (const [e, l] of Object.entries(labels.d.pos)) if (l.includes(alt)) {
    labels.d.pos[e] = [...new Set(l.map((x) => (x === alt ? neu : x)))];
    geaendert(e);
  }
  labels.d.namen = [...new Set(labels.d.namen.map((x) => (x === alt ? neu : x)))];
  nameMerken(alt, true);
  nameMerken(neu, false);
  await speichern();
}

/** Zahl der Stellungen je Label */
export function anzahl(): Map<string, number> {
  const m = new Map<string, number>(labels.d.namen.map((n) => [n, 0]));
  for (const l of Object.values(labels.d.pos)) for (const n of l) m.set(n, (m.get(n) ?? 0) + 1);
  return m;
}

/** Farbe eines Labels (fest aus dem Namen) */
export function farbe(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 42%)`;
}

/** Abgleich: Je Stellung gilt, was zuletzt geschah. Ohne Zeit (Stand vor dem 31.12.) gilt die neuere Fassung, und
 *  Stellungen, die nur eine Seite kennt, bleiben. */
export function labelsZusammen(a: LabelDaten, b: LabelDaten): [LabelDaten, number] {
  const bNeuer = (b.zeit ?? 0) > (a.zeit ?? 0);
  const pos: Record<string, string[]> = {};
  const zeiten: Record<string, number> = { ...a.zeiten };
  for (const e of new Set([...Object.keys(a.pos), ...Object.keys(b.pos), ...Object.keys(a.zeiten ?? {}), ...Object.keys(b.zeiten ?? {})])) {
    const [za, zb] = [a.zeiten?.[e] ?? 0, b.zeiten?.[e] ?? 0];
    const l = zb > za ? b.pos[e] : za > zb ? a.pos[e] : bNeuer ? (b.pos[e] ?? a.pos[e]) : (a.pos[e] ?? b.pos[e]);
    if (l?.length) pos[e] = l;
    if (zb > za) zeiten[e] = zb;
  }
  const namenWeg = { ...a.namenWeg };
  for (const [n, x] of Object.entries(b.namenWeg ?? {})) if (!namenWeg[n] || x.z > namenWeg[n].z) namenWeg[n] = x;
  const benutzt = new Set(Object.values(pos).flat());
  const [x, y] = bNeuer ? [b, a] : [a, b];
  const namen = [...new Set([...(x.namen ?? []), ...(y.namen ?? []), ...benutzt])].filter((n) => benutzt.has(n) || !namenWeg[n]?.weg);
  const neu: LabelDaten = { pos, namen, zeit: Math.max(a.zeit ?? 0, b.zeit ?? 0), zeiten, namenWeg };
  const kern = (d: LabelDaten) => JSON.stringify([Object.entries(d.pos).sort(([p], [q]) => (p < q ? -1 : 1)), [...(d.namen ?? [])].sort()]);
  return [neu, kern(neu) === kern(a) ? 0 : 1];
}
