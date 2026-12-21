// Diagramm-Erkennung für den Schachbuch-Leser (Leon 19.12., Punkt 30 „foliochess“): ohne fremdes Modell.
// Das Brett wird in 64 Felder geteilt und jedes Feld auf R×R Grauwerte verkleinert. Zwei Wege:
// 1. Vorlagen, die das Programm aus deinen Korrekturen lernt (je Buch; Schriftbilder sind innerhalb eines Buchs gleich).
// 2. Ohne passende Vorlage (Leon 20.12.: „alles voller Bauern“): Umriss der Figur gegen den leeren Feldgrund
//    (auch schraffierte Felder) bestimmen und mit den Umrissen der Figurensätze der App vergleichen
//    (diagrammFormen.json, erzeugt mit scripts/diagramm_formen.cjs + .py). Farbe aus dem Anteil dunkler Fläche, Schwelle je Diagramm.
import FORMEN from './diagrammFormen.json';

/** Auflösung je Feld */
export const R = 32;
/** Auflösung der gelernten Vorlagen */
export const N = 16;
export type Zelle = Float32Array;
/** Schlüssel: Figur (FEN-Buchstabe oder „.“ für leer) + „:“ + Feldfarbe h/d */
export type Vorlagen = Record<string, number[][]>;
const MAX_JE = 10;

/** Graustufen 0 (schwarz) … 1 (weiß) */
function grau(img: ImageData): Float32Array {
  const g = new Float32Array(img.width * img.height);
  const d = img.data;
  for (let i = 0; i < g.length; i++) {
    const a = d[i * 4 + 3] / 255;
    g[i] = ((0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255) * a + (1 - a);
  }
  return g;
}

/** Brettrahmen in der Auswahl finden: ein Quadrat aus dunklen Linien (obere linke Ecke mit gleich langer Linie nach
 *  rechts und nach unten), das größte nahe der Mitte der Auswahl; Linienstärke und Doppelrahmen werden übersprungen.
 *  Ohne Rahmen: Ausdehnung grauer Felder, sonst die ganze Auswahl. */
export function brettRahmen(img: ImageData, erwartet = 0): { x: number; y: number; w: number; h: number } {
  const g = grau(img);
  const W = img.width;
  const H = img.height;
  const d = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) d[p] = g[p] < 0.6 ? 1 : 0;
  // Lauflängen dunkler Pixel nach rechts und nach unten; ein Pixel seitlicher Versatz ist erlaubt
  // (leicht schräge oder unruhige Linien in Scans)
  const rechtsL = new Uint16Array(W * H);
  const untenL = new Uint16Array(W * H);
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const p = y * W + x;
      if (!d[p]) continue;
      let r = 0;
      if (x + 1 < W) for (let j = Math.max(0, y - 1); j <= Math.min(H - 1, y + 1); j++) r = Math.max(r, rechtsL[j * W + x + 1]);
      rechtsL[p] = r + 1;
      let u = 0;
      if (y + 1 < H) for (let i = Math.max(0, x - 1); i <= Math.min(W - 1, x + 1); i++) u = Math.max(u, untenL[(y + 1) * W + i]);
      untenL[p] = u + 1;
    }
  const cx = W / 2;
  const cy = H / 2;
  let best: { x: number; y: number; l: number; wert: number } | null = null;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const a = rechtsL[p];
      const b = untenL[p];
      if (a < 64 || b < 64 || a / b < 0.85 || a / b > 1.18) continue;
      // gegenüberliegende Seiten prüfen (rechte Linie, untere Linie, etwas Spiel)
      const r = x + a - 1;
      const u = y + b - 1;
      let rechtsOk = false;
      for (let k = r; k > r - 6 && k > x && !rechtsOk; k--) for (let j = y; j < y + 6 && j < H && !rechtsOk; j++) if (untenL[j * W + k] >= b * 0.8) rechtsOk = true;
      let untenOk = false;
      for (let k = u; k > u - 6 && k > y && !untenOk; k--) for (let j = x; j < x + 6 && j < W && !untenOk; j++) if (rechtsL[k * W + j] >= a * 0.8) untenOk = true;
      if (!rechtsOk || !untenOk) continue;
      const l = Math.min(a, b);
      const drin = cx >= x && cx <= x + a && cy >= y && cy <= y + b;
      // gelernte Brettgröße (Leon 21.12.): deutlich größere Rahmen (Seiten-/Kastenrahmen) verwerfen, nahe liegende bevorzugen
      if (erwartet && (l > erwartet * 1.35 || l < erwartet * 0.6)) continue;
      const naehe = erwartet ? Math.max(0.1, 1 - 2.5 * Math.abs(l / erwartet - 1)) : 1;
      const wert = l * (drin ? 2 : 1) * (1 - 3 * Math.abs(1 - a / b)) * naehe;
      if (!best || wert > best.wert) best = { x, y, l: Math.max(a, b), wert };
    }
  if (!best) return grauBrett(g, W, H, erwartet);
  let oben = best.y;
  let links = best.x;
  let rechts = best.x + rechtsL[best.y * W + best.x] - 1;
  let unten = best.y + untenL[best.y * W + best.x] - 1;
  const breite = rechts - links;
  const hoehe = unten - oben;
  const zeileVoll = (y: number) => {
    let n = 0;
    for (let x = links; x <= rechts; x++) n += d[y * W + x];
    return n >= 0.8 * (breite + 1);
  };
  const spalteVoll = (x: number) => {
    let n = 0;
    for (let y = oben; y <= unten; y++) n += d[y * W + x];
    return n >= 0.8 * (hoehe + 1);
  };
  // Linienstärke und innen dicht anliegende zweite Linie (Doppelrahmen) überspringen
  const k = Math.max(3, Math.floor(breite * 0.04));
  const o0 = oben;
  for (let y = o0; y < Math.min(o0 + k, unten); y++) if (zeileVoll(y)) oben = y;
  const u0 = unten;
  for (let y = u0; y > Math.max(u0 - k, oben); y--) if (zeileVoll(y)) unten = y;
  const l0 = links;
  for (let x = l0; x < Math.min(l0 + k, rechts); x++) if (spalteVoll(x)) links = x;
  const r0 = rechts;
  for (let x = r0; x > Math.max(r0 - k, links); x--) if (spalteVoll(x)) rechts = x;
  const w = rechts - links - 1;
  const h = unten - oben - 1;
  if (w < 64 || h < 64 || w / h < 0.85 || w / h > 1.18) return grauBrett(g, W, H, erwartet);
  return { x: links + 1, y: oben + 1, w, h };
}

/** Brett ohne Rahmen (etwa Arbeitshefte mit grauen Feldern): Ausdehnung der grauen Felder, sonst die ganze Auswahl */
function grauBrett(g: Float32Array, W: number, H: number, erwartet = 0): { x: number; y: number; w: number; h: number } {
  const ganz = { x: 0, y: 0, w: W, h: H };
  const zs = new Float32Array(H);
  const ss = new Float32Array(W);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = g[y * W + x];
      if (v > 0.55 && v < 0.93) {
        zs[y]++;
        ss[x]++;
      }
    }
  const yz: number[] = [];
  const xs: number[] = [];
  zs.forEach((v, y) => v / W > 0.15 && yz.push(y));
  ss.forEach((v, x) => v / H > 0.15 && xs.push(x));
  if (yz.length < 64 || xs.length < 64) return ganz;
  const y0 = yz[0];
  const y1 = yz[yz.length - 1] + 1;
  const x0 = xs[0];
  const x1 = xs[xs.length - 1] + 1;
  if ((x1 - x0) / (y1 - y0) < 0.85 || (x1 - x0) / (y1 - y0) > 1.18) return ganz;
  if (erwartet && (x1 - x0 > erwartet * 1.35 || x1 - x0 < erwartet * 0.6)) return ganz;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Gelernte Brettgröße eines Buchs: Kantenlänge relativ zur Seitenbreite aus den zuletzt bestätigten Diagrammen
 *  (Leon 21.12.: „vom Nutzer dazulernen, was ein Diagramm ist“). Median, damit ein Ausreißer nichts verdirbt. */
export type RahmenWissen = { rel: number[] };
export function rahmenMerken(w: RahmenWissen | undefined, rel: number): RahmenWissen {
  return { rel: [...(w?.rel ?? []), rel].slice(-12) };
}
export function rahmenGroesse(w: RahmenWissen | undefined): number {
  const r = [...(w?.rel ?? [])].sort((a, b) => a - b);
  return r.length ? r[Math.floor(r.length / 2)] : 0;
}

/** 64 Felder (Zeile 0 = oben, Spalte 0 = links), je R×R Mittelwerte */
export function zellen(img: ImageData, rahmen = brettRahmen(img)): Zelle[] {
  const g = grau(img);
  const W = img.width;
  const out: Zelle[] = [];
  // je Feld ganzzahliger Ausschnitt, auf R×R verkleinert mit Dreiecksfilter (wie „bilinear“ in Bildprogrammen)
  const gewichte = (n: number) => {
    const sk = n / R;
    const sup = Math.max(1, sk);
    return Array.from({ length: R }, (_, i) => {
      const mitte = (i + 0.5) * sk;
      const von = Math.max(0, Math.floor(mitte - sup));
      const bis = Math.min(n, Math.ceil(mitte + sup));
      const w: [number, number][] = [];
      let s = 0;
      for (let k = von; k < bis; k++) {
        const v = Math.max(0, 1 - Math.abs(k + 0.5 - mitte) / sup);
        if (v > 0) w.push([k, v]), (s += v);
      }
      return w.map(([k, v]) => [k, v / s] as [number, number]);
    });
  };
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const x0 = Math.floor(rahmen.x + (c * rahmen.w) / 8);
      const x1 = Math.floor(rahmen.x + ((c + 1) * rahmen.w) / 8);
      const y0 = Math.floor(rahmen.y + (r * rahmen.h) / 8);
      const y1 = Math.floor(rahmen.y + ((r + 1) * rahmen.h) / 8);
      const wx = gewichte(Math.max(1, x1 - x0));
      const wy = gewichte(Math.max(1, y1 - y0));
      // erst waagerecht, dann senkrecht
      const zw = new Float32Array((y1 - y0 || 1) * R);
      for (let y = 0; y < (y1 - y0 || 1); y++)
        for (let i = 0; i < R; i++) {
          let s = 0;
          for (const [k, v] of wx[i]) s += (g[(y0 + y) * W + x0 + k] ?? 1) * v;
          zw[y * R + i] = s;
        }
      const z = new Float32Array(R * R);
      for (let j = 0; j < R; j++)
        for (let i = 0; i < R; i++) {
          let s = 0;
          for (const [k, v] of wy[j]) s += zw[k * R + i] * v;
          z[j * R + i] = s;
        }
      out.push(z);
    }
  return out;
}

const farbeFeld = (i: number) => (((i >> 3) + (i & 7)) % 2 ? 'd' : 'h');
const abstand = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2;
  return s / a.length;
};
/** R×R → N×N (Mittel aus 2×2) für die gelernten Vorlagen */
function klein(z: Zelle): Float32Array {
  if (z.length === N * N) return z;
  const f = R / N;
  const o = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += z[(y * f + j) * R + x * f + i];
      o[y * N + x] = s / (f * f);
    }
  return o;
}

// ---- Bildoperationen auf R×R ----
function gauss(c: ArrayLike<number>, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 3);
  const k: number[] = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    k.push(v);
    sum += v;
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const zw = new Float32Array(R * R);
  const out = new Float32Array(R * R);
  // Rand gespiegelt wie scipy (mode reflect)
  const ref = (i: number) => (i < 0 ? -i - 1 : i >= R ? 2 * R - i - 1 : i);
  for (let y = 0; y < R; y++)
    for (let x = 0; x < R; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += c[y * R + ref(x + i)] * k[i + r];
      zw[y * R + x] = s;
    }
  for (let y = 0; y < R; y++)
    for (let x = 0; x < R; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += zw[ref(y + i) * R + x] * k[i + r];
      out[y * R + x] = s;
    }
  return out;
}
type Maske = Uint8Array;
const NACHBARN = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];
function dehnen(m: Maske): Maske {
  const o = new Uint8Array(R * R);
  for (let y = 0; y < R; y++)
    for (let x = 0; x < R; x++) {
      if (m[y * R + x]) {
        o[y * R + x] = 1;
        continue;
      }
      for (const [dx, dy] of NACHBARN) {
        const a = x + dx;
        const b = y + dy;
        if (a >= 0 && a < R && b >= 0 && b < R && m[b * R + a]) {
          o[y * R + x] = 1;
          break;
        }
      }
    }
  return o;
}
function schrumpfen(m: Maske): Maske {
  const o = new Uint8Array(R * R);
  for (let y = 0; y < R; y++)
    for (let x = 0; x < R; x++) {
      if (!m[y * R + x]) continue;
      let ja = 1;
      for (const [dx, dy] of NACHBARN) {
        const a = x + dx;
        const b = y + dy;
        if (a < 0 || a >= R || b < 0 || b >= R || !m[b * R + a]) {
          ja = 0;
          break;
        }
      }
      o[y * R + x] = ja;
    }
  return o;
}
/** Löcher füllen: alles, was vom Rand aus nicht über freie Pixel erreichbar ist */
function fuellen(m: Maske): Maske {
  const aussen = new Uint8Array(R * R);
  const stapel: number[] = [];
  for (let i = 0; i < R; i++) for (const p of [i, (R - 1) * R + i, i * R, i * R + R - 1]) if (!m[p] && !aussen[p]) (aussen[p] = 1), stapel.push(p);
  while (stapel.length) {
    const p = stapel.pop()!;
    const x = p % R;
    const y = (p - x) / R;
    for (const [dx, dy] of NACHBARN) {
      const a = x + dx;
      const b = y + dy;
      if (a < 0 || a >= R || b < 0 || b >= R) continue;
      const q = b * R + a;
      if (!m[q] && !aussen[q]) (aussen[q] = 1), stapel.push(q);
    }
  }
  const o = new Uint8Array(R * R);
  for (let i = 0; i < R * R; i++) o[i] = aussen[i] ? 0 : 1;
  return o;
}
/** größtes zusammenhängendes Stück, das nicht nur ein dünner Strich ist */
function groesstesTeil(m: Maske): Maske {
  const lab = new Int32Array(R * R);
  let best = 0;
  let bestN = 0;
  let n = 0;
  for (let s = 0; s < R * R; s++) {
    if (!m[s] || lab[s]) continue;
    n++;
    lab[s] = n;
    const st = [s];
    let z = 0;
    let x0 = R, x1 = 0, y0 = R, y1 = 0;
    while (st.length) {
      const p = st.pop()!;
      z++;
      const x = p % R;
      const y = (p - x) / R;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const [dx, dy] of NACHBARN) {
        const a = x + dx;
        const b = y + dy;
        if (a < 0 || a >= R || b < 0 || b >= R) continue;
        const q = b * R + a;
        if (m[q] && !lab[q]) (lab[q] = n), st.push(q);
      }
    }
    if (y1 - y0 + 1 < 0.3 * R || x1 - x0 + 1 < 0.25 * R) continue;
    if (z > bestN) (bestN = z), (best = n);
  }
  const o = new Uint8Array(R * R);
  if (best) for (let i = 0; i < R * R; i++) o[i] = lab[i] === best ? 1 : 0;
  return o;
}

const SIG = 1.2;
/** Umriss der Figur: wo das geglättete Feld deutlich vom leeren Feld derselben Farbe abweicht, Löcher gefüllt */
function silhouette(c: Zelle, grund: Float32Array, tief: boolean): Maske {
  const cb = gauss(c, SIG);
  const schw = tief ? 0.12 : 0.2;
  const d = new Uint8Array(R * R);
  for (let y = 2; y < R - 2; y++) for (let x = 2; x < R - 2; x++) d[y * R + x] = Math.abs(cb[y * R + x] - grund[y * R + x]) > schw ? 1 : 0;
  return groesstesTeil(fuellen(schrumpfen(dehnen(d))));
}
/** Umriss auf 20×20 (Ausschnitt um die Figur) + Höhe/Breite im Feld */
const B = 20;
function normBox(m: Maske): { box: Uint8Array; h: number; w: number } | null {
  let x0 = R, x1 = -1, y0 = R, y1 = -1;
  for (let y = 0; y < R; y++)
    for (let x = 0; x < R; x++)
      if (m[y * R + x]) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) return null;
  const hh = y1 - y0 + 1;
  const ww = x1 - x0 + 1;
  const box = new Uint8Array(B * B);
  for (let j = 0; j < B; j++)
    for (let i = 0; i < B; i++) {
      // Mittelwert der überdeckten Pixel (bilinear genähert), Schwelle 0,5
      const sy0 = y0 + (j * hh) / B;
      const sy1 = y0 + ((j + 1) * hh) / B;
      const sx0 = x0 + (i * ww) / B;
      const sx1 = x0 + ((i + 1) * ww) / B;
      let s = 0;
      let n = 0;
      for (let y = Math.floor(sy0); y < Math.max(Math.ceil(sy1), Math.floor(sy0) + 1); y++)
        for (let x = Math.floor(sx0); x < Math.max(Math.ceil(sx1), Math.floor(sx0) + 1); x++) {
          s += m[y * R + x];
          n++;
        }
      box[j * B + i] = s / n > 0.5 ? 1 : 0;
    }
  return { box, h: hh / R, w: ww / R };
}

type Rolle = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
interface Form {
  rolle: Rolle;
  h: number;
  w: number;
  box: Uint8Array;
}
let formen: Form[] | null = null;
function formenLaden(): Form[] {
  if (formen) return formen;
  formen = (FORMEN as [string, number, number, string][]).map(([rolle, h, w, b64]) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const box = new Uint8Array(B * B);
    for (let i = 0; i < B * B; i++) box[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
    return { rolle: rolle as Rolle, h, w, box };
  });
  return formen;
}

/** Brett-FEN (nur Stellung) aus dem Feldindex in Brett-Koordinaten; dreh = Diagramm aus Sicht von Schwarz */
function zuFen(figuren: string[], dreh: boolean): string {
  const reihen: string[] = [];
  for (let r = 0; r < 8; r++) {
    let s = '';
    let leer = 0;
    for (let c = 0; c < 8; c++) {
      const i = dreh ? (7 - r) * 8 + (7 - c) : r * 8 + c;
      const f = figuren[i];
      if (f === '.') leer++;
      else {
        if (leer) s += leer;
        leer = 0;
        s += f;
      }
    }
    if (leer) s += leer;
    reihen.push(s);
  }
  return reihen.join('/');
}
function ausFen(boardFen: string, dreh: boolean): string[] {
  const brett: string[] = [];
  for (const r of boardFen.split(' ')[0].split('/')) for (const ch of r) if (/\d/.test(ch)) for (let k = 0; k < +ch; k++) brett.push('.');
    else brett.push(ch);
  // brett: Index in FEN-Reihenfolge (a8..h1); Diagramm-Index umrechnen
  const out = new Array<string>(64).fill('.');
  for (let i = 0; i < 64; i++) out[dreh ? 63 - i : i] = brett[i] ?? '.';
  return out;
}

export interface Ergebnis {
  boardFen: string;
  /** Anteil der Felder, die über Vorlagen erkannt wurden (0..1) */
  sicher: number;
  /** ohne passende Vorlage: Figuren über den Umriss geschätzt */
  geschaetzt: number;
}

export function erkennen(z: Zelle[], v: Vorlagen, dreh = false): Ergebnis {
  const fig: string[] = new Array(64).fill('.');
  const fest = new Array<boolean>(64).fill(false);
  let sicher = 0;
  let geschaetzt = 0;

  // 1. gelernte Vorlagen des Buchs
  const kl = z.map(klein);
  for (let i = 0; i < 64; i++) {
    const f = farbeFeld(i);
    let best = '';
    let bd = Infinity;
    for (const [key, liste] of Object.entries(v)) {
      const [teil, kf] = key.split(':');
      const strafe = kf === f ? 1 : 1.6;
      for (const t of liste) {
        if (t.length !== N * N) continue;
        const d = abstand(kl[i], t) * strafe;
        if (d < bd) {
          bd = d;
          best = teil;
        }
      }
    }
    if (best && bd < 0.02) {
      fig[i] = best;
      fest[i] = true;
      sicher++;
    }
  }

  // 2. Umrisse: leerer Feldgrund je Feldfarbe = pixelweiser Median der ruhigsten Felder
  const farbe = (i: number) => ((i >> 3) + (i & 7)) % 2;
  const grund: Float32Array[] = [];
  const hell: number[] = [];
  for (const f of [0, 1]) {
    const cs = z.filter((_, i) => farbe(i) === f);
    const streu = (c: Zelle) => {
      let m = 0;
      for (const x of c) m += x;
      m /= c.length;
      let s = 0;
      for (const x of c) s += (x - m) ** 2;
      return s;
    };
    const ruhig = [...cs].sort((a, b) => streu(a) - streu(b)).slice(0, Math.max(3, cs.length >> 2)).map((c) => gauss(c, SIG));
    const m = new Float32Array(R * R);
    for (let p = 0; p < R * R; p++) {
      const w = ruhig.map((c) => c[p]).sort((a, b) => a - b);
      m[p] = w[w.length >> 1];
    }
    grund.push(m);
    hell.push(m.reduce((a, b) => a + b, 0) / m.length);
  }
  const tief = [hell[0] < hell[1] - 0.05, hell[1] < hell[0] - 0.05];
  // Tinte: dunkelste Stellen des Diagramms; Schwelle für „dunkle Fläche“ je Diagramm
  const alle: number[] = [];
  for (const c of z) for (let p = 0; p < c.length; p += 7) alle.push(c[p]);
  alle.sort((a, b) => a - b);
  const tinte = alle[Math.floor(alle.length * 0.03)] ?? 0;
  const dschw = tinte + 0.25 * (1 - tinte);
  const ROLLEN: Rolle[] = ['p', 'n', 'b', 'r', 'q', 'k'];
  const kand: { i: number; werte: Record<Rolle, number>; hellAnteil: number }[] = [];
  for (let i = 0; i < 64; i++) {
    if (fest[i]) continue;
    const sil = silhouette(z[i], grund[farbe(i)], tief[farbe(i)]);
    let n = 0;
    let dunkel = 0;
    for (let p = 0; p < R * R; p++)
      if (sil[p]) {
        n++;
        if (z[i][p] < dschw) dunkel++;
      }
    if (n < R * R * 0.08) continue;
    const nb = normBox(sil)!;
    const werte = { p: -9, n: -9, b: -9, r: -9, q: -9, k: -9 } as Record<Rolle, number>;
    for (const f of formenLaden()) {
      let und = 0;
      let oder = 0;
      for (let p = 0; p < B * B; p++) {
        und += nb.box[p] & f.box[p];
        oder += nb.box[p] | f.box[p];
      }
      const sc = und / Math.max(1, oder) - 1.6 * Math.abs(nb.h - f.h) - 0.4 * Math.abs(nb.w - f.w);
      if (sc > werte[f.rolle]) werte[f.rolle] = sc;
    }
    if (i < 8 || i >= 56) werte.p = -9; // keine Bauern auf der ersten und letzten Reihe
    kand.push({ i, werte, hellAnteil: 1 - dunkel / n });
  }
  // Farbe: Schwelle an der größten Lücke der Hell-Anteile (ab 6 Figuren), sonst 0,5
  const hs = kand.map((k) => k.hellAnteil).sort((a, b) => a - b);
  let schw = 0.5;
  if (hs.length >= 6) {
    let g = 0;
    for (let k = 0; k + 1 < hs.length; k++) {
      const mitte = (hs[k] + hs[k + 1]) / 2;
      if (mitte > 0.1 && mitte < 0.9 && hs[k + 1] - hs[k] > g) {
        g = hs[k + 1] - hs[k];
        if (g > 0.08) schw = mitte;
      }
    }
  }
  const festeKoenige = (weiss: boolean) => fig.some((x, i) => fest[i] && x === (weiss ? 'K' : 'k'));
  for (const weiss of [true, false]) {
    const fs = kand.filter((k) => k.hellAnteil > schw === weiss);
    const rolle = new Map(fs.map((k) => [k.i, ROLLEN.reduce((a, b) => (k.werte[b] > k.werte[a] ? b : a))]));
    // genau ein König je Farbe (der mit dem deutlichsten Königs-Umriss)
    if (fs.length) {
      const ohneK = (k: (typeof fs)[number]) => Math.max(...ROLLEN.filter((r) => r !== 'k').map((r) => k.werte[r]));
      const koenig = festeKoenige(weiss) ? null : fs.reduce((a, b) => (b.werte.k - ohneK(b) > a.werte.k - ohneK(a) ? b : a));
      for (const k of fs) {
        if (k === koenig) rolle.set(k.i, 'k');
        else if (rolle.get(k.i) === 'k') rolle.set(k.i, ROLLEN.filter((r) => r !== 'k').reduce((a, b) => (k.werte[b] > k.werte[a] ? b : a)));
      }
    }
    for (const k of fs) {
      const r = rolle.get(k.i)!;
      fig[k.i] = weiss ? r.toUpperCase() : r;
      geschaetzt++;
    }
  }
  // fig: Index im Diagramm; dreh berücksichtigt zuFen
  return { boardFen: zuFen(fig, dreh), sicher: sicher / 64, geschaetzt };
}

/** aus der korrigierten Stellung lernen: jedes Feld wird Vorlage seiner Figur und Feldfarbe */
export function lernen(z: Zelle[], boardFen: string, dreh: boolean, v: Vorlagen): Vorlagen {
  const fig = ausFen(boardFen, dreh);
  const neu: Vorlagen = JSON.parse(JSON.stringify(v));
  for (let i = 0; i < 64; i++) {
    const key = `${fig[i]}:${farbeFeld(i)}`;
    const liste = (neu[key] ??= []);
    // nur aufnehmen, wenn noch keine sehr ähnliche Vorlage da ist
    const k = klein(z[i]);
    if (liste.some((t) => t.length === k.length && abstand(k, t) < 0.002)) continue;
    liste.push(Array.from(k, (x) => Math.round(x * 1000) / 1000));
    if (liste.length > MAX_JE) liste.shift();
  }
  return neu;
}
