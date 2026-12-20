// Eigene Labels für Stellungen (Leon 19.12.): im Eröffnungstrainer und im Editor vergeben, im Editor durch alle
// Stellungen mit einem Label klicken – etwa um für ähnliche Situationen eine ähnliche Antwort zu finden.
// Gespeichert je Stellung (EPD), gilt also in allen Repertoire-Dateien und überall, wo die Stellung vorkommt.
import { get, set } from './db';

export interface LabelDaten {
  /** EPD → Labels */
  pos: Record<string, string[]>;
  /** alle bekannten Labels (auch ohne Stellung), in Reihenfolge des Anlegens */
  namen: string[];
  zeit: number;
}

const KEY = 'stellungs-labels';
export const labels = $state<{ d: LabelDaten; geladen: boolean }>({ d: { pos: {}, namen: [], zeit: 0 }, geladen: false });

let laden: Promise<void> | null = null;
export function labelsLaden(): Promise<void> {
  laden ??= get<LabelDaten>(KEY).then((d) => {
    if (d) labels.d = { pos: d.pos ?? {}, namen: d.namen ?? [], zeit: d.zeit ?? 0 };
    labels.geladen = true;
  });
  return laden;
}

async function speichern() {
  labels.d.zeit = Date.now();
  await set(KEY, JSON.parse(JSON.stringify(labels.d)));
}

export const epdVon = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export function labelsVon(epd: string): string[] {
  return labels.d.pos[epd] ?? [];
}

export async function umschalten(epd: string, name: string) {
  const l = labelsVon(epd);
  const neu = l.includes(name) ? l.filter((x) => x !== name) : [...l, name];
  if (neu.length) labels.d.pos[epd] = neu;
  else delete labels.d.pos[epd];
  if (!labels.d.namen.includes(name)) labels.d.namen = [...labels.d.namen, name];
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
    const neu = l.filter((x) => x !== name);
    if (neu.length) labels.d.pos[e] = neu;
    else delete labels.d.pos[e];
  }
  labels.d.namen = labels.d.namen.filter((x) => x !== name);
  await speichern();
}

/** Label umbenennen (oder mit einem bestehenden zusammenlegen) */
export async function umbenennen(alt: string, neu: string) {
  neu = neu.trim().slice(0, 40);
  if (!neu || neu === alt) return;
  for (const [e, l] of Object.entries(labels.d.pos)) if (l.includes(alt)) labels.d.pos[e] = [...new Set(l.map((x) => (x === alt ? neu : x)))];
  labels.d.namen = [...new Set(labels.d.namen.map((x) => (x === alt ? neu : x)))];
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

/** Abgleich: Labels je Stellung vereinigen, entfernte Labels gehen dabei nicht verloren (neuere Fassung gewinnt pro Stellung nicht) */
export function labelsZusammen(a: LabelDaten, b: LabelDaten): [LabelDaten, number] {
  if ((b.zeit ?? 0) <= (a.zeit ?? 0)) return [a, 0];
  // die neuere Fassung gilt, Stellungen nur aus der älteren bleiben erhalten
  const pos = { ...a.pos, ...b.pos };
  const namen = [...new Set([...(b.namen ?? []), ...(a.namen ?? [])])];
  return [{ pos, namen, zeit: b.zeit }, 1];
}
