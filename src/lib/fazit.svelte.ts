// Fazitsätze (Leon 23.12.): „Das nehme ich mit“ zu einer eigenen Partie, mit Labels zum Auswerten.
// Gespeichert je Partie (ID aus der Auswertung), getrennt von der Analyse: So überschreibt das offene
// Analysebrett keine Labels, die in der Auswertung vergeben wurden.
import { get, set } from './db';

export interface Satz {
  text: string;
  /** ms, wann zuletzt geändert (Abgleich: der neuere Stand gilt) */
  zeit: number;
  /** ms, wann zum ersten Mal eingetragen */
  seit: number;
  /** Label-IDs */
  labels: string[];
  /** ID der dazu gespeicherten Analyse */
  analyse?: string;
  /** gelöscht; bleibt stehen, damit der Abgleich den Satz nicht zurückbringt */
  weg?: 1;
}
export interface FazitLabel {
  name: string;
  /** Platz in der Farbreihe (0–7) */
  farbe: number;
  zeit: number;
  weg?: 1;
}
export interface FazitDaten {
  saetze: Record<string, Satz>;
  labels: Record<string, FazitLabel>;
}

const KEY = 'fazits';
const leer = (): FazitDaten => ({ saetze: {}, labels: {} });
export const fazit = $state<{ d: FazitDaten; geladen: boolean }>({ d: leer(), geladen: false });

const lesen = async (): Promise<FazitDaten> => ({ ...leer(), ...(await get<FazitDaten>(KEY)) });
/** immer frisch aus dem Speicher: Der Abgleich schreibt dort auch hinein */
export async function fazitLaden() {
  await kette;
  fazit.d = await lesen();
  fazit.geladen = true;
}
let kette: Promise<unknown> = Promise.resolve();
function aendern<T>(f: (d: FazitDaten) => T): Promise<T> {
  const p = kette.then(async () => {
    const d = await lesen();
    const r = f(d);
    await set(KEY, d);
    fazit.d = d;
    fazit.geladen = true;
    return r;
  });
  kette = p.catch(() => {});
  return p;
}

export const satzVon = (partie: string): Satz | undefined => {
  const s = fazit.d.saetze[partie];
  return s && !s.weg ? s : undefined;
};
/** Labels in der Reihenfolge des Alphabets */
export const labelListe = () =>
  Object.entries(fazit.d.labels)
    .filter(([, l]) => !l.weg)
    .map(([id, l]) => ({ id, name: l.name, farbe: l.farbe }))
    .sort((a, b) => a.name.localeCompare(b.name));
export const labelsVonSatz = (s: Satz | undefined) => labelListe().filter((l) => s?.labels.includes(l.id));

/** Satz eintragen oder ändern; leerer Text löscht ihn */
export const satzSetzen = (partie: string, text: string) =>
  aendern((d) => {
    const alt = d.saetze[partie];
    const x = text.trim();
    const jetzt = Date.now();
    if (x) d.saetze[partie] = { text: x, zeit: jetzt, seit: alt && !alt.weg ? alt.seit : jetzt, labels: alt && !alt.weg ? alt.labels : [], ...(alt?.analyse ? { analyse: alt.analyse } : {}) };
    else if (alt) d.saetze[partie] = { ...alt, text: '', labels: [], zeit: jetzt, weg: 1 };
  });
/** Satz aus einer älteren Analyse; gibt es zur Partie schon einen (auch einen gelöschten), bleibt der */
export const satzNachtragen = (partie: string, text: string, zeit: number, analyse: string) =>
  aendern((d) => {
    d.saetze[partie] ??= { text: text.trim(), zeit, seit: zeit, labels: [], analyse };
  });
export const analyseMerken = (partie: string, analyse: string) =>
  aendern((d) => {
    const s = d.saetze[partie];
    if (s && s.analyse !== analyse) d.saetze[partie] = { ...s, analyse, zeit: Date.now() };
  });

export const labelUmschalten = (partie: string, id: string) =>
  aendern((d) => {
    const s = d.saetze[partie];
    if (!s || s.weg) return;
    d.saetze[partie] = { ...s, zeit: Date.now(), labels: s.labels.includes(id) ? s.labels.filter((x) => x !== id) : [...s.labels, id] };
  });
/** neues Label (oder das vorhandene mit diesem Namen); mit partie gleich an deren Satz */
export const labelAnlegen = (name: string, partie?: string) =>
  aendern((d) => {
    const n = name.trim().slice(0, 40);
    if (!n) return;
    const da = Object.entries(d.labels).filter(([, l]) => !l.weg);
    let id = da.find(([, l]) => l.name.toLowerCase() === n.toLowerCase())?.[0];
    if (!id) {
      id = crypto.randomUUID().slice(0, 8);
      const belegt = da.map(([, l]) => l.farbe);
      // die am seltensten vergebene Farbe, bei Gleichstand die erste
      const farbe = [0, 1, 2, 3, 4, 5, 6, 7].sort((a, b) => belegt.filter((x) => x === a).length - belegt.filter((x) => x === b).length || a - b)[0];
      d.labels[id] = { name: n, farbe, zeit: Date.now() };
    }
    const s = partie ? d.saetze[partie] : undefined;
    if (partie && s && !s.weg && !s.labels.includes(id)) d.saetze[partie] = { ...s, zeit: Date.now(), labels: [...s.labels, id] };
  });
/** umbenennen; gibt es den Namen schon, werden beide Labels zusammengelegt */
export const labelUmbenennen = (id: string, name: string) =>
  aendern((d) => {
    const n = name.trim().slice(0, 40);
    if (!n || !d.labels[id]) return;
    const ziel = Object.entries(d.labels).find(([k, l]) => k !== id && !l.weg && l.name.toLowerCase() === n.toLowerCase())?.[0];
    if (!ziel) d.labels[id] = { ...d.labels[id], name: n, zeit: Date.now() };
    else entfernen(d, id, ziel);
  });
export const labelLoeschen = (id: string) => aendern((d) => entfernen(d, id));
function entfernen(d: FazitDaten, id: string, statt?: string) {
  const zeit = Date.now();
  d.labels[id] = { ...d.labels[id], zeit, weg: 1 };
  for (const [p, s] of Object.entries(d.saetze))
    if (s.labels.includes(id)) d.saetze[p] = { ...s, zeit, labels: [...new Set(s.labels.flatMap((x) => (x !== id ? [x] : statt ? [statt] : [])))] };
}

/** Der Satz steht auch als Kommentar vor dem ersten Zug: neuen eintragen, einen früheren ersetzen, Übriges behalten */
export function imKommentar(kommentar: string | undefined, alt: string | undefined, neu: string): string {
  const c = kommentar ?? '';
  const x = neu.trim();
  if (alt && c.includes(alt)) return c.replace(alt, () => x).trim();
  if (x && c.includes(x)) return c;
  return [c, x].filter(Boolean).join('\n');
}
