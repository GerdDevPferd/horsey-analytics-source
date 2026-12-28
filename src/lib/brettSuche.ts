// Schachbretter auf einer Buchseite finden (Leon 28.12.: „die Diagrammerkennung muss besser werden“).
// Gesucht wird das Schachbrettmuster selbst, nicht der Rahmen: An jedem der 49 inneren Kreuzungspunkte liegen zwei helle
// und zwei dunkle Felder über Eck. Über alle 49 Punkte (mit wechselndem Vorzeichen) summiert ergibt das nur dort einen
// hohen Wert, wo Lage und Feldgröße genau stimmen. Rahmenlinien, Koordinaten, Schraffur und Figuren stören dabei kaum.

/** Brett in Bildpunkten; schiefX/schiefY = Versatz über die ganze Höhe/Breite bei leicht schrägen Scans */
export interface Brett {
  x: number;
  y: number;
  w: number;
  h: number;
  schiefX: number;
  schiefY: number;
  /** mittlerer Helligkeitsunterschied an den Kreuzungspunkten (0..KAPPE) */
  wert: number;
}
export interface Grau {
  g: Float32Array;
  W: number;
  H: number;
}

/** Graustufen 0 (schwarz) … 1 (weiß), Durchsichtiges zählt als weiß */
export function grau(img: { data: ArrayLike<number>; width: number; height: number }): Grau {
  const g = new Float32Array(img.width * img.height);
  const d = img.data;
  for (let i = 0; i < g.length; i++) {
    const a = d[i * 4 + 3] / 255;
    g[i] = ((0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255) * a + (1 - a);
  }
  return { g, W: img.width, H: img.height };
}

/** auf höchstens breite Bildpunkte verkleinern (Flächenmittel) */
function verkleinern(q: Grau, breite: number): { b: Grau; f: number } {
  const f = Math.max(1, q.W / breite);
  if (f === 1) return { b: q, f };
  const W = Math.floor(q.W / f);
  const H = Math.floor(q.H / f);
  const s = summen(q);
  const g = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * f);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * f));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * f);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * f));
      g[y * W + x] = flaeche(s, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
    }
  }
  return { b: { g, W, H }, f };
}

interface Summen {
  s: Float64Array;
  W: number;
  H: number;
}
function summen(q: Grau): Summen {
  const B = q.W + 1;
  const s = new Float64Array(B * (q.H + 1));
  for (let y = 0; y < q.H; y++) {
    let z = 0;
    for (let x = 0; x < q.W; x++) {
      z += q.g[y * q.W + x];
      s[(y + 1) * B + x + 1] = s[y * B + x + 1] + z;
    }
  }
  return { s, W: q.W, H: q.H };
}
const flaeche = (t: Summen, x0: number, y0: number, x1: number, y1: number) => {
  const B = t.W + 1;
  return t.s[y1 * B + x1] - t.s[y0 * B + x1] - t.s[y1 * B + x0] + t.s[y0 * B + x0];
};

/** Kappung je Kreuzungspunkt: Figurenränder dürfen nicht mehr zählen als der Feldunterschied selbst */
const KAPPE = 0.25;
/** Unterschied (hell über Eck) − (dunkel über Eck) am Punkt x,y mit Prüfflächen der Kante p */
function kreuz(t: Summen, x: number, y: number, p: number): number {
  if (x < p || y < p || x + p > t.W || y + p > t.H) return 0;
  const v =
    (flaeche(t, x - p, y - p, x, y) + flaeche(t, x, y, x + p, y + p) - flaeche(t, x, y - p, x + p, y) - flaeche(t, x - p, y, x, y + p)) / (2 * p * p);
  return Math.max(-KAPPE, Math.min(KAPPE, v));
}

type Lage = Omit<Brett, 'wert'>;
/** Güte eines Bretts: Mittel über die 49 Kreuzungspunkte */
function guete(t: Summen, b: Lage): number {
  const p = Math.max(2, Math.round((Math.min(b.w, b.h) / 8) * 0.38));
  let s = 0;
  for (let j = 1; j < 8; j++)
    for (let i = 1; i < 8; i++) s += kreuz(t, Math.round(b.x + (b.w * i + b.schiefX * j) / 8), Math.round(b.y + (b.h * j + b.schiefY * i) / 8), p) * ((i + j) % 2 ? -1 : 1);
  return s / 49;
}

/** Helligkeit des Felds in Spalte c, Zeile r: mittlerer Wert der vier Ecken, dort stehen kaum Figuren */
function feldgrund(t: Summen, b: Lage, c: number, r: number): number {
  const p = Math.max(1, (Math.min(b.w, b.h) / 8) * 0.18);
  const ecken: number[] = [];
  for (const [i, j] of [[0.16, 0.16], [0.84, 0.16], [0.16, 0.84], [0.84, 0.84]]) {
    const x = b.x + (b.w * (c + i) + b.schiefX * (r + j)) / 8 - p / 2;
    const y = b.y + (b.h * (r + j) + b.schiefY * (c + i)) / 8 - p / 2;
    const x0 = Math.max(0, Math.min(t.W - 1, Math.round(x)));
    const y0 = Math.max(0, Math.min(t.H - 1, Math.round(y)));
    const x1 = Math.min(t.W, Math.max(x0 + 1, Math.round(x + p)));
    const y1 = Math.min(t.H, Math.max(y0 + 1, Math.round(y + p)));
    ecken.push(flaeche(t, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0)));
  }
  ecken.sort((x, y) => x - y);
  return (ecken[1] + ecken[2]) / 2;
}

/** Wie viele der 64 Felder hell oder dunkel sind, wie es sich gehört (64 = alle, falsche zählen negativ); note() misst eine
 *  andere Lage mit denselben Helligkeiten */
function felderNote(t: Summen, b: Lage): { summe: number; note: (l: Lage) => number } {
  const grund = (l: Lage) => Array.from({ length: 64 }, (_, i) => feldgrund(t, l, i & 7, i >> 3));
  const dunkel = (i: number) => ((i >> 3) + (i & 7)) % 2 === 1;
  const mitte = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
  const g = grund(b);
  const hell = mitte(g.filter((_, i) => !dunkel(i)));
  const dkl = mitte(g.filter((_, i) => dunkel(i)));
  const sp = Math.max(0.01, hell - dkl) / 2;
  const summe = (a: number[]) => a.reduce((s, v, i) => s + Math.max(-1, Math.min(1, (v - (hell + dkl) / 2) / sp)) * (dunkel(i) ? -1 : 1), 0);
  return { summe: summe(g), note: (l) => summe(grund(l)) };
}

/** Um ein Feld über Eck oder um zwei Felder verschoben passt das Muster an den Kreuzungspunkten fast genauso gut. Deshalb
 *  die Lage nehmen, bei der die meisten der 64 Felder wirklich hell oder dunkel sind (neben dem Brett ist alles hell). */
function einrasten(t: Summen, b: Lage): Lage {
  let best = b;
  for (let runde = 0; runde < 4; runde++) {
    const von = best;
    const { note, summe: s0 } = felderNote(t, von);
    let bw = s0;
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const n = { ...von, x: von.x + (i * von.w + j * von.schiefX) / 8, y: von.y + (j * von.h + i * von.schiefY) / 8 };
      const w = note(n);
      if (w > bw + 0.5) {
        bw = w;
        best = n;
      }
    }
    if (best === von) break;
  }
  return best;
}

/** Lage, Größe und Schräge in kleinen Schritten verbessern */
function verfeinern(t: Summen, b: Lage): Brett {
  let best: Lage = { ...b };
  let bw = guete(t, best);
  const gr = Math.min(b.w, b.h);
  for (let schritt = Math.max(1, gr / 40); schritt >= 0.3; schritt /= 2) {
    for (let runde = 0; runde < 12; runde++) {
      let besser = false;
      const V: [number, number, number, number, number, number][] = [
        [1, 0, 0, 0, 0, 0],
        [0, 1, 0, 0, 0, 0],
        [0, 0, 1, 0, 0, 0],
        [0, 0, 0, 1, 0, 0],
        [-1, 0, 2, 0, 0, 0],
        [0, -1, 0, 2, 0, 0],
        [-1, -1, 2, 2, 0, 0],
        [-0.5, 0.5, 0, 0, 1, -1],
        [-0.5, 0, 0, 0, 1, 0],
        [0, -0.5, 0, 0, 0, 1],
      ];
      for (const v of V)
        for (const s of [schritt, -schritt]) {
          const k = { x: best.x + v[0] * s, y: best.y + v[1] * s, w: best.w + v[2] * s, h: best.h + v[3] * s, schiefX: best.schiefX + v[4] * s, schiefY: best.schiefY + v[5] * s };
          if (Math.abs(k.schiefX) > gr * 0.05 || Math.abs(k.schiefY) > gr * 0.05 || k.w / k.h > 1.15 || k.h / k.w > 1.15) continue;
          const w = guete(t, k);
          if (w > bw + 1e-6) {
            best = k;
            bw = w;
            besser = true;
          }
        }
      if (!besser) break;
    }
  }
  return { ...best, wert: bw };
}

const ARBEIT = 520;
/** alle Bretter im Bild, das deutlichste zuerst; mit punkt nur solche, in denen er liegt (dann muss weniger gerechnet werden) */
export function bretterFinden(q: Grau, { minKante = 0.12, punkt }: { minKante?: number; punkt?: { x: number; y: number } } = {}): Brett[] {
  const { b, f } = verkleinern(q, ARBEIT);
  const t = summen(b);
  const { W, H } = b;
  const roh: Brett[] = [];
  const kMin = Math.max(5.5, (minKante * W) / 8);
  const kMax = Math.min(W, H) / 8;
  const c = new Float32Array(W * H);
  const z = new Float32Array(W * H);
  for (let k = kMin; k <= kMax; k *= 1.035) {
    const p = Math.max(2, Math.round(k * 0.38));
    const st = k > 14 ? 2 : 1;
    const o = Array.from({ length: 7 }, (_, i) => Math.round((i + 1) * k));
    const kante = Math.floor(8 * k);
    // mögliche linke obere Ecken
    const xa = punkt ? Math.max(0, Math.ceil(punkt.x / f - kante)) : 0;
    const ya = punkt ? Math.max(0, Math.ceil(punkt.y / f - kante)) : 0;
    const xe = Math.min(W - kante, punkt ? Math.floor(punkt.x / f) : W);
    const ye = Math.min(H - kante, punkt ? Math.floor(punkt.y / f) : H);
    for (let y = ya; y <= Math.min(H - 1, ye + kante); y++) for (let x = xa; x <= Math.min(W - 1, xe + kante); x++) c[y * W + x] = kreuz(t, x, y, p);
    // erst je Zeile die sieben Punkte nebeneinander, dann sieben Zeilen untereinander (Vorzeichen wechseln)
    for (let y = ya; y <= Math.min(H - 1, ye + kante); y++)
      for (let x = xa; x <= xe; x += st) {
        const a = y * W + x;
        z[a] = c[a + o[0]] - c[a + o[1]] + c[a + o[2]] - c[a + o[3]] + c[a + o[4]] - c[a + o[5]] + c[a + o[6]];
      }
    for (let y = ya; y <= ye; y += st)
      for (let x = xa; x <= xe; x += st) {
        const a = y * W + x;
        const v = (z[a + o[0] * W] - z[a + o[1] * W] + z[a + o[2] * W] - z[a + o[3] * W] + z[a + o[4] * W] - z[a + o[5] * W] + z[a + o[6] * W]) / 49;
        if (v > 0.03) roh.push({ x, y, w: 8 * k, h: 8 * k, schiefX: 0, schiefY: 0, wert: v });
      }
  }
  roh.sort((a, b) => b.wert - a.wert);
  const ueberlappt = (a: Brett, b: Brett) => {
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return w > 0 && h > 0 && w * h > 0.2 * Math.min(a.w * a.h, b.w * b.h);
  };
  // Ein kleiner Zufallstreffer mitten im Brett darf das richtige, größere Brett nicht verdrängen: beide weiter prüfen
  const gleichGross = (a: Brett, b: Brett) => Math.max(a.w, b.w) < 1.4 * Math.min(a.w, b.w);
  const wahl: Brett[] = [];
  for (const r of roh) {
    if (wahl.length >= 40) break;
    if (!wahl.some((x) => gleichGross(x, r) && ueberlappt(x, r))) wahl.push(r);
  }
  const ts = f === 1 ? t : summen(q);
  const out: Brett[] = [];
  for (const r of wahl) {
    const v = verfeinern(ts, einrasten(ts, verfeinern(ts, { ...r, x: r.x * f, y: r.y * f, w: r.w * f, h: r.h * f })));
    if (out.some((x) => ueberlappt(x, v))) continue;
    // Text und Bilder kommen fast immer auf höchstens 32 passende Felder, echte Bretter in 13 Büchern auf mindestens 46,
    // blasse Diagramme voller Figuren je nach Zoom aber nur auf 42
    if (felderNote(ts, v).summe >= 40) out.push(v);
  }
  return out;
}

/** Kante eines Feldbilds für die Figurenerkennung */
export const FELD = 32;
/** so viel vom Nachbarfeld ist ringsum mit im Bild (Anteil der Feldbreite), falls das Brett nicht ganz genau sitzt */
const RAND = 0.1;
/** 64 Feldbilder hintereinander (a8 … h1), je FELD×FELD, auf den Kontrast des Bretts gestreckt (0 = Tinte, 1 = Papier) */
export function felderBild(q: Grau, b: Omit<Brett, 'wert'>): Float32Array {
  const t = summen(q);
  const out = new Float32Array(64 * FELD * FELD);
  // Summentafel an gebrochenen Stellen (bilinear), damit auch kleine Bretter sauber vergrößert werden
  const B = q.W + 1;
  const s = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(q.W - 1e-6, x));
    const cy = Math.max(0, Math.min(q.H - 1e-6, y));
    const i = Math.floor(cx);
    const j = Math.floor(cy);
    const fx = cx - i;
    const fy = cy - j;
    const p = j * B + i;
    return (t.s[p] * (1 - fx) + t.s[p + 1] * fx) * (1 - fy) + (t.s[p + B] * (1 - fx) + t.s[p + B + 1] * fx) * fy;
  };
  const kante = (1 + 2 * RAND) / FELD;
  // Prüffläche mindestens ein Bildpunkt breit
  const hx = Math.max(0.5, (b.w / 8) * kante * 0.5);
  const hy = Math.max(0.5, (b.h / 8) * kante * 0.5);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++)
      for (let v = 0; v < FELD; v++)
        for (let u = 0; u < FELD; u++) {
          const i = c - RAND + (u + 0.5) * kante;
          const j = r - RAND + (v + 0.5) * kante;
          const x = b.x + (b.w * i + b.schiefX * j) / 8;
          const y = b.y + (b.h * j + b.schiefY * i) / 8;
          const x0 = Math.max(0, Math.min(q.W - 2 * hx, x - hx));
          const y0 = Math.max(0, Math.min(q.H - 2 * hy, y - hy));
          out[((r * 8 + c) * FELD + v) * FELD + u] = (s(x0 + 2 * hx, y0 + 2 * hy) - s(x0, y0 + 2 * hy) - s(x0 + 2 * hx, y0) + s(x0, y0)) / (4 * hx * hy);
        }
  const sort = Float32Array.from(out).sort();
  const lo = sort[Math.floor(sort.length * 0.01)];
  const hi = sort[Math.floor(sort.length * 0.95)];
  const sp = Math.max(0.05, hi - lo);
  for (let k = 0; k < out.length; k++) out[k] = Math.max(0, Math.min(1, (out[k] - lo) / sp));
  return out;
}
