// Buchzüge auf dem Brett neben dem Buch: Der Baum am Brett enthält eigene Züge und die Züge der offenen Buchseite (b = 1).
import type { Knoten } from './analysis';
import type { Baum } from './zugbaum';
import type { Gelesen } from './buchZuege';

export interface Brettknoten extends Knoten {
  /** steht so im Buch */
  b?: 1;
  /** eigener Zug, der auch im Buch steht */
  m?: 1;
  /** Buchzug, vor dem etwas unleserlich war */
  q?: 1;
}
type N = (Brettknoten | null)[];

/** Startstellung und Zugfolge zu einem Knoten */
export function weg(k: { u?: string; p?: number }[] | (Knoten | null)[], id: number): { wurzel: number; zuege: string[] } {
  const zuege: string[] = [];
  let i = id;
  while (k[i]?.u) {
    zuege.unshift(k[i]!.u!);
    i = k[i]!.p!;
  }
  return { wurzel: i, zuege };
}

/** Hat der Leser hier selbst gezogen oder gezeichnet? */
export const eigenes = (b: Baum) => (b.knoten as N).some((n) => n && ((n.u && !n.b) || n.a?.length));

/** Buchzüge entfernen, auf die kein eigener Zug folgt; der gewählte Zug bleibt */
function aufraeumen(alt: Baum): { knoten: N; akt: number; neu?: number[] } {
  const K = alt.knoten as N;
  const bleibt = new Set<number>([0]);
  K.forEach((n, i) => {
    if (!n || (n.b && !n.a?.length && i !== alt.akt)) return;
    for (let j: number | undefined = i; j !== undefined && !bleibt.has(j); j = K[j]!.p) bleibt.add(j);
  });
  const neu: N = [];
  const map: Record<number, number> = {};
  K.forEach((n, i) => {
    if (n && bleibt.has(i)) map[i] = neu.push({ ...n }) - 1;
  });
  for (const n of neu) {
    n!.k = n!.k.filter((c) => bleibt.has(c)).map((c) => map[c]);
    if (n!.p !== undefined) n!.p = map[n!.p];
    delete n!.m;
    delete n!.q;
  }
  return { knoten: neu, akt: map[alt.akt] ?? 0, neu: alt.neu?.map((i) => map[i]).filter((i) => i !== undefined) };
}

/**
 * Baum zu einer Startstellung des Buchs mit allen Zügen dieser Seite. ids = Knoten der Seite, ziel = gewählter Knoten
 * (ohne: der bisherige bleibt gewählt).
 */
export function mitBuch(alt: Baum | undefined, g: Gelesen, wurzel: number, ids: Iterable<number>, ziel?: number): { knoten: N; akt: number; neu?: number[] } {
  const b: { knoten: N; akt: number; neu?: number[] } = alt ? aufraeumen(alt) : { knoten: [{ f: g.knoten[wurzel].f, k: [] }], akt: 0 };
  const noetig = new Set<number>();
  for (const id of [...ids, ...(ziel === undefined ? [] : [ziel])]) {
    if (weg(g.knoten, id).wurzel !== wurzel) continue;
    for (let i: number | undefined = id; i !== undefined && !noetig.has(i); i = g.knoten[i].p) noetig.add(i);
  }
  const map: Record<number, number> = { [wurzel]: 0 };
  for (const id of [...noetig].sort((x, y) => x - y)) {
    if (id === wurzel) continue;
    const n = g.knoten[id];
    const p = map[n.p!];
    let da = b.knoten[p]!.k.find((c) => b.knoten[c]!.u === n.u);
    if (da === undefined) {
      da = b.knoten.push({ f: n.f, u: n.u, s: n.s, p, k: [], b: 1 }) - 1;
      b.knoten[p]!.k.push(da);
    }
    const x = b.knoten[da]!;
    if (!x.b) x.m = 1;
    if (n.q) x.q = 1;
    map[id] = da;
  }
  // Buchzüge vor eigenen, der Hauptzug des Buchs zuerst
  for (const [id, i] of Object.entries(map)) {
    const reihe = g.knoten[+id].k.map((c) => map[c]).filter((c) => c !== undefined);
    b.knoten[i]!.k = [...reihe, ...b.knoten[i]!.k.filter((c) => !reihe.includes(c))];
  }
  return { ...b, akt: ziel === undefined ? b.akt : map[ziel] };
}

/** Knoten im Gelesenen zur Stellung am Brett (gleiche Startstellung, gleiche Züge) */
export function finden(g: Gelesen, b: Baum): number[] {
  const { zuege } = weg(b.knoten, b.akt);
  const aus: number[] = [];
  g.knoten.forEach((n, i) => {
    if (n.u || n.f !== b.knoten[0]!.f) return;
    let j: number | undefined = i;
    for (const u of zuege) if ((j = g.knoten[j].k.find((c) => g.knoten[c].u === u)) === undefined) return;
    aus.push(j);
  });
  return aus;
}

/** Der nächste Zug, den das Buch hier spielt (für „Züge erraten“) */
export function buchzug(b: Baum): number | undefined {
  const K = b.knoten as N;
  const c = K[b.akt]?.k.find((x) => K[x]!.b || K[x]!.m);
  return c !== undefined && !K[c]!.q ? c : undefined;
}

/** Teilbaum ab einem Knoten, höchstens max Züge, mit den Zugnummern des Buchs (für PGN) */
export function teilbaum(g: Gelesen, id: number, max = 80): Knoten[] {
  const ab = (g.knoten[weg(g.knoten, id).wurzel].nr ?? 1) - 1;
  const fen = (f: string) => (ab ? f.replace(/\d+$/, (n) => String(+n + ab)) : f);
  const aus: Knoten[] = [{ f: fen(g.knoten[id].f), k: [] }];
  const st: [number, number][] = [[id, 0]];
  while (st.length && aus.length <= max) {
    const [alt, neu] = st.pop()!;
    const reihe: [number, number][] = [];
    for (const c of g.knoten[alt].k) {
      const n = g.knoten[c];
      if (n.q) continue;
      aus.push({ f: fen(n.f), u: n.u, s: n.s, p: neu, k: [] });
      aus[neu].k.push(aus.length - 1);
      reihe.unshift([c, aus.length - 1]);
    }
    st.push(...reihe);
  }
  return aus;
}
