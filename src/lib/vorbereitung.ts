// Vorbereitung auf einen Gegner (Editor › Gegner › Vorbereitung, Leon 29.12.): Aus seinen Partien und deinem Repertoire
// entsteht ein kleiner Zugbaum, den man üben kann. Gespeichert ist nur, was vom Repertoire abweicht: deine Züge gegen
// diesen Gegner, von Hand ergänzte Gegnerzüge und was beim Üben schon saß. Alles andere wird neu berechnet, damit neue
// Partien und Änderungen am Repertoire von selbst in der Vorbereitung ankommen. Der Lernstand im Trainer bleibt unberührt.
import { Chess, type Position } from 'chessops/chess';
import { ChildNode, makePgn, parsePgn, type Node, type PgnNodeData } from 'chessops/pgn';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { aendern, get } from './db';
import { epd } from './trainer';
import type { DGame } from './derive';
import type { Color } from './games';

export interface Uebstand {
  /** Zug, der dabei galt: ändert sich dein Zug, ist die Stellung wieder neu */
  u: string;
  /** wie oft hintereinander richtig; 0 = zuletzt falsch */
  r: number;
  /** zuletzt geübt (ms) */
  t: number;
}
export interface Vorbereitung {
  /** zuletzt geändert (ms); Üben zählt nicht, das steht je Stellung in `stand` */
  zeit: number;
  /** dein Zug je Stellung (EPD), wo er nicht aus dem Repertoire kommt */
  zuege: Record<string, string>;
  /** ergänzte Gegnerzüge je Stellung */
  gegner: Record<string, string[]>;
  stand: Record<string, Uebstand>;
  /** Gegnerzüge erst ab so vielen Partien */
  min: number;
  /** gelöscht: bleibt als Vermerk, damit der Abgleich sie nicht zurückholt */
  weg?: boolean;
}
export const MIN_WAHL = [1, 2, 3, 5, 10];
export const leer = (): Vorbereitung => ({ zeit: 0, zuege: {}, gegner: {}, stand: {}, min: 2 });

const KEY = 'vorbereitung';
type Alle = Record<string, Vorbereitung>;
/** farbe = deine Farbe */
const schluessel = (konto: string, farbe: Color) => `${konto}|${farbe}`;
export async function laden(konto: string, farbe: Color): Promise<Vorbereitung> {
  const v = (await get<Alle>(KEY))?.[schluessel(konto, farbe)];
  // nach dem Löschen neu begonnen: jünger als der Vermerk, sonst löscht der Abgleich auch das Neue
  return v?.weg ? { ...leer(), zeit: v.zeit + 1 } : { ...leer(), ...v };
}
export async function speichern(konto: string, farbe: Color, v: Vorbereitung) {
  await aendern<Alle>(KEY, (a) => ({ ...a, [schluessel(konto, farbe)]: v }));
}
export async function loeschen(konto: string) {
  await aendern<Alle>(KEY, (a) => {
    if (!a) return a;
    const neu = { ...a };
    for (const f of ['white', 'black'] as const) if (neu[schluessel(konto, f)]) neu[schluessel(konto, f)] = { ...leer(), zeit: Date.now(), weg: true };
    return neu;
  });
}

/** Abgleich zwischen zwei Geräten: Bei den Zügen gilt die neuere Fassung, beim Üben je Stellung das letzte Mal */
export function zusammen(a: Alle, b: Alle): [Alle, number] {
  const out = { ...a };
  let n = 0;
  for (const [k, fremd] of Object.entries(b)) {
    const hier = out[k];
    if (!hier) {
      out[k] = fremd;
      n++;
      continue;
    }
    const neu = fremd.zeit > hier.zeit ? fremd : hier;
    const stand = { ...hier.stand };
    let geuebt = false;
    for (const [e, s] of Object.entries(fremd.stand ?? {}))
      if (!(stand[e]?.t >= s.t)) {
        stand[e] = s;
        geuebt = true;
      }
    if (neu === hier && (!geuebt || hier.weg)) continue;
    out[k] = { ...neu, stand: neu.weg ? {} : stand };
    n++;
  }
  return [out, n];
}

/** Tiefer als bis Zug 20 geht keine Vorbereitung */
export const MAX_HALBZUEGE = 40;
/** Partien je Stellung und Zug; über die Stellung, also auch nach Zugumstellungen */
type Zaehlung = Map<string, Map<string, DGame[]>>;
const cache = new WeakMap<DGame[], Partial<Record<Color, Zaehlung>>>();
export function zaehle(spiele: DGame[], gegnerWeiss: boolean): Zaehlung {
  const c = cache.get(spiele) ?? {};
  cache.set(spiele, c);
  const f: Color = gegnerWeiss ? 'white' : 'black';
  if (c[f]) return c[f]!;
  const m: Zaehlung = new Map();
  for (const g of spiele) {
    if (g.w !== gegnerWeiss) continue;
    const pos = Chess.default();
    for (const u of g.z.slice(0, MAX_HALBZUEGE)) {
      const zug = parseUci(u);
      if (!zug || !pos.isLegal(zug)) break;
      const k = epd(pos);
      let s = m.get(k);
      if (!s) m.set(k, (s = new Map()));
      const l = s.get(u);
      if (l) l.push(g);
      else s.set(u, [g]);
      pos.play(zug);
    }
  }
  return (c[f] = m);
}

export interface Zeile {
  u: string;
  san: string;
  n: number;
  /** Anteil 0–1 (gewichtet) */
  a: number;
  /** Punkte des Gegners in Prozent */
  p: number | null;
}
/** Was in dieser Stellung in seinen Partien gespielt wurde, häufigstes zuerst */
export function zeilen(z: Zaehlung, pos: Position, w: (g: DGame) => number): Zeile[] {
  const s = z.get(epd(pos));
  if (!s) return [];
  const roh = [...s].map(([u, gs]) => {
    const mit = gs.filter((g) => g.e !== null);
    return { u, san: makeSan(pos, parseUci(u)!), n: gs.length, g: gs.reduce((a, g) => a + w(g), 0), p: mit.length ? Math.round((100 * mit.reduce((a, g) => a + g.e!, 0)) / mit.length) : null };
  });
  const ges = roh.reduce((a, x) => a + x.g, 0);
  return roh.sort((a, b) => b.g - a.g || b.n - a.n).map(({ g, ...x }) => ({ ...x, a: ges ? g / ges : 0 }));
}

/** Eine Stellung, in der du am Zug bist */
export interface Karte {
  key: string;
  weg: string[];
  /** richtige Züge, der erste führt weiter; leer = Lücke */
  loesung: string[];
  quelle: 'eigen' | 'rep' | 'luecke';
  /** Wahrscheinlichkeit, dass es so weit kommt (deine Züge zählen 100 %) */
  p: number;
}
export interface Ast {
  u: string;
  san: string;
  kinder: Ast[];
}
export interface Plan {
  /** in der Reihenfolge der Linien: die wahrscheinlichste zuerst, jede bis zum Ende */
  karten: Karte[];
  baum: Ast[];
}

type Zuege = Pick<Vorbereitung, 'zuege' | 'gegner' | 'min'>;
/** Dein Zug hier: der eigene für diesen Gegner, sonst die aus dem Repertoire */
export function deinZug(v: Pick<Vorbereitung, 'zuege'>, rep: Map<string, Set<string>> | undefined, key: string): Pick<Karte, 'loesung' | 'quelle'> {
  const e = v.zuege[key];
  if (e) return { loesung: [e], quelle: 'eigen' };
  const r = rep?.get(key);
  return r?.size ? { loesung: [...r], quelle: 'rep' } : { loesung: [], quelle: 'luecke' };
}

export function plan(v: Zuege, z: Zaehlung, rep: Map<string, Set<string>> | undefined, farbe: Color, w: (g: DGame) => number): Plan {
  const karten = new Map<string, Karte>();
  const besucht = new Set<string>();
  const lauf = (pos: Position, weg: string[], p: number): Ast[] => {
    if (weg.length >= MAX_HALBZUEGE || pos.isEnd()) return [];
    const key = epd(pos);
    if (pos.turn === farbe) {
      const da = karten.get(key);
      if (da) {
        da.p += p;
        return [];
      }
      const zug = deinZug(v, rep, key);
      karten.set(key, { key, weg, p, ...zug });
      return zug.loesung.length ? weiter(pos, weg, p, zug.loesung[0]) : [];
    }
    if (besucht.has(key)) return [];
    besucht.add(key);
    const alle = zeilen(z, pos, w);
    const eigene = v.gegner[key] ?? [];
    const zuege = alle.filter((x) => x.n >= v.min || eigene.includes(x.u)).map((x) => [x.u, x.a] as const);
    for (const u of eigene) if (!alle.some((x) => x.u === u)) zuege.push([u, 0]);
    return zuege.flatMap(([u, a]) => weiter(pos, weg, p * a, u));
  };
  const weiter = (pos: Position, weg: string[], p: number, u: string): Ast[] => {
    const m = parseUci(u);
    if (!m || !pos.isLegal(m)) return [];
    const np = pos.clone();
    np.play(m);
    return [{ u, san: makeSan(pos, m), kinder: lauf(np, [...weg, u], p) }];
  };
  const baum = lauf(Chess.default(), [], 1);
  return { karten: [...karten.values()], baum };
}

/** saß beim letzten Üben, und dein Zug ist noch derselbe */
export const sitzt = (v: Vorbereitung, k: Karte) => {
  const s = v.stand[k.key];
  return !!s && s.r > 0 && s.u === k.loesung[0];
};
export const luecken = (p: Plan) => p.karten.filter((k) => k.quelle === 'luecke').sort((a, b) => b.p - a.p);
export const uebbar = (p: Plan) => p.karten.filter((k) => k.loesung.length);

/** Antwort eintragen */
export function antwort(v: Vorbereitung, k: Karte, richtig: boolean, jetzt = Date.now()): Vorbereitung {
  const alt = v.stand[k.key];
  const r = richtig ? (alt?.u === k.loesung[0] ? alt.r : 0) + 1 : 0;
  return { ...v, stand: { ...v.stand, [k.key]: { u: k.loesung[0], r, t: jetzt } } };
}

/** Nach einem Fehler kommt die Stellung nach so vielen anderen noch einmal */
export const WIEDER_NACH = 3;
export function nachFehler(rest: string[], key: string): string[] {
  const ohne = rest.filter((x) => x !== key);
  return [...ohne.slice(0, WIEDER_NACH), key, ...ohne.slice(WIEDER_NACH)];
}

/** Deinen Zug setzen. Der Hauptzug aus dem Repertoire braucht keinen eigenen Eintrag. */
export function zugSetzen(v: Vorbereitung, rep: Map<string, Set<string>> | undefined, key: string, u: string, jetzt = Date.now()): Vorbereitung {
  const { [key]: _, ...zuege } = v.zuege;
  if ([...(rep?.get(key) ?? [])][0] !== u) zuege[key] = u;
  return { ...v, zeit: jetzt, zuege };
}
export function zugEntfernen(v: Vorbereitung, key: string, jetzt = Date.now()): Vorbereitung {
  const { [key]: _, ...zuege } = v.zuege;
  return { ...v, zeit: jetzt, zuege };
}
export function gegnerZug(v: Vorbereitung, key: string, u: string, an: boolean, jetzt = Date.now()): Vorbereitung {
  const ohne = (v.gegner[key] ?? []).filter((x) => x !== u);
  const gegner = { ...v.gegner, [key]: an ? [...ohne, u] : ohne };
  if (!gegner[key].length) delete gegner[key];
  return { ...v, zeit: jetzt, gegner };
}

export function alsPgn(p: Plan, titel: string, farbe: Color): string {
  const g = parsePgn(`[Event "${titel.replace(/["\\]/g, '')}"]\n[Result "*"]\n[Orientation "${farbe}"]\n\n*`)[0];
  const dazu = (n: Node<PgnNodeData>, l: Ast[]) => {
    for (const a of l) {
      const c = new ChildNode<PgnNodeData>({ san: a.san });
      n.children.push(c);
      dazu(c, a.kinder);
    }
  };
  dazu(g.moves, p.baum);
  return makePgn(g);
}
