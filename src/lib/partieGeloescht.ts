// Partien der Datenbank löschen und zurückholen (Leon 28.12.). Ohne weitere Abhängigkeiten: Der Drive-Abgleich braucht es auch.
import type { GameEntry, GamesData, Grab } from './games';

/** Gelöschtes bleibt vermerkt, samt Partie: So lädt der Partien-Check es nicht wieder, und es lässt sich zurückholen */
export function entfernen(d: GamesData, ids: string[], z: number) {
  const g = { ...d.geloescht };
  for (const id of ids) {
    const p = d.partien[id];
    if (!p) continue;
    g[id] = { z, weg: true, g: p };
    delete d.partien[id];
  }
  d.geloescht = g;
}
export function aufnehmen(d: GamesData, neu: GameEntry[], z: number) {
  const g = { ...d.geloescht };
  for (const p of neu) {
    if (d.partien[p.id]) continue;
    d.partien[p.id] = p;
    if (g[p.id]) g[p.id] = { z, weg: false };
  }
  d.geloescht = g;
}
export const geloeschte = (d: GamesData | null): GameEntry[] => Object.values(d?.geloescht ?? {}).flatMap((x) => (x.weg && x.g ? [x.g] : []));
export const istGeloescht = (d: GamesData, id: string) => !!d.geloescht?.[id]?.weg;

/** Abgleich zweier Geräte: Es gilt, was zuletzt geschah. Entfernt Gelöschtes aus partien. */
export function geloeschtZusammen(partien: Record<string, unknown>, a: Record<string, Grab> = {}, b: Record<string, Grab> = {}): { geloescht: Record<string, Grab>; weg: number; anders: boolean } {
  const out = { ...a };
  let anders = false;
  for (const [id, x] of Object.entries(b))
    if (!out[id] || x.z > out[id].z) {
      out[id] = x;
      anders = true;
    }
  let weg = 0;
  for (const [id, x] of Object.entries(out))
    if (x.weg && partien[id]) {
      delete partien[id];
      weg++;
    }
  return { geloescht: out, weg, anders };
}
