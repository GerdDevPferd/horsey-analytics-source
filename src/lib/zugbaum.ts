// Züge in einem Variantenbaum (Knotenliste wie im Analysebrett): spielen, löschen, Varianten umordnen.
// Reine Funktionen auf { knoten, akt }, für das Brett neben dem Buch.
import { playUci, type Knoten } from './analysis';

export interface Baum {
  knoten: (Knoten | null)[];
  akt: number;
  /** zuletzt eingegebene Züge (für Strg+Z) */
  neu?: number[];
}

/** Zug in der aktuellen Stellung: vorhandenen Zug wählen oder als Fortsetzung bzw. Variante anhängen */
export function spielen(b: Baum, uci: string): boolean {
  const n = b.knoten[b.akt]!;
  const r = playUci(n.f, uci);
  if (!r) return false;
  const da = n.k.find((c) => b.knoten[c]!.u === r.u);
  if (da !== undefined) {
    b.akt = da;
    return true;
  }
  b.knoten.push({ ...r, p: b.akt, k: [] });
  const id = b.knoten.length - 1;
  n.k.push(id);
  (b.neu ??= []).push(id);
  b.akt = id;
  return true;
}

/** aktuellen Zug und alles danach löschen */
export function loeschen(b: Baum) {
  const N = b.knoten;
  const p = N[b.akt]?.p;
  if (p === undefined) return;
  N[p]!.k = N[p]!.k.filter((c) => c !== b.akt);
  const st = [b.akt];
  while (st.length) {
    const x = st.pop()!;
    if (!N[x]) continue;
    st.push(...N[x]!.k);
    N[x] = null;
  }
  b.akt = p;
}

/** zuletzt eingegebenen Zug zurücknehmen, wenn nichts darauf folgt */
export function rueckgaengig(b: Baum) {
  while (b.neu?.length) {
    const id = b.neu.pop()!;
    const n = b.knoten[id];
    if (!n || n.k.length || n.p === undefined) continue;
    b.akt = id;
    loeschen(b);
    return;
  }
}

/** Variante des aktuellen Zugs zur Hauptlinie machen */
export function zurHauptlinie(b: Baum) {
  for (let c = b.akt; b.knoten[c]?.p !== undefined; c = b.knoten[c]!.p!) {
    const v = b.knoten[b.knoten[c]!.p!]!;
    v.k = [c, ...v.k.filter((x) => x !== c)];
  }
}

/** Ende der Linie ab dem aktuellen Zug */
export function linienEnde(b: Baum): number {
  let c = b.akt;
  while (b.knoten[c]!.k.length) c = b.knoten[c]!.k[0];
  return c;
}
