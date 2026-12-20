// Diagramm-Erkennung für den Schachbuch-Leser (Leon 19.12., Punkt 30 „foliochess“): ohne fremdes Modell.
// Das Brett wird in 64 Felder geteilt und jedes Feld auf N×N Grauwerte verkleinert. Erkannt wird per Vergleich
// mit Vorlagen, die das Programm aus deinen Korrekturen lernt (je Buch; Schriftbilder sind innerhalb eines Buchs
// gleich). Ohne Vorlagen erkennt es nur „besetzt/leer“ und hell/dunkel und setzt Bauern als Platzhalter.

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

/** Brettrahmen in der Auswahl finden: die längsten durchgehenden dunklen Linien (Rahmen) oben/unten/links/rechts;
 *  ohne klaren Rahmen die ganze Auswahl. */
export function brettRahmen(img: ImageData): { x: number; y: number; w: number; h: number } {
  const g = grau(img);
  const W = img.width;
  const H = img.height;
  const dunkel = (x: number, y: number) => g[y * W + x] < 0.5;
  const laufZeile = (y: number) => {
    let best = 0;
    let n = 0;
    for (let x = 0; x < W; x++) {
      n = dunkel(x, y) ? n + 1 : 0;
      if (n > best) best = n;
    }
    return best;
  };
  const laufSpalte = (x: number) => {
    let best = 0;
    let n = 0;
    for (let y = 0; y < H; y++) {
      n = dunkel(x, y) ? n + 1 : 0;
      if (n > best) best = n;
    }
    return best;
  };
  const zeilen = Array.from({ length: H }, (_, y) => laufZeile(y));
  const spalten = Array.from({ length: W }, (_, x) => laufSpalte(x));
  const ganz = { x: 0, y: 0, w: W, h: H };
  const mz = Math.max(...zeilen);
  const ms = Math.max(...spalten);
  if (mz < 64 || ms < 64) return ganz;
  const lz = zeilen.map((v, i) => [v, i]).filter(([v]) => v >= mz * 0.9).map(([, i]) => i);
  const ls = spalten.map((v, i) => [v, i]).filter(([v]) => v >= ms * 0.9).map(([, i]) => i);
  if (lz.length < 2 || ls.length < 2) return ganz;
  // innen an der Linie: über die ganze Linienstärke gehen
  let oben = lz[0];
  while (oben + 1 < H && zeilen[oben + 1] >= mz * 0.9) oben++;
  let unten = lz[lz.length - 1];
  while (unten - 1 > oben && zeilen[unten - 1] >= mz * 0.9) unten--;
  let links = ls[0];
  while (links + 1 < W && spalten[links + 1] >= ms * 0.9) links++;
  let rechts = ls[ls.length - 1];
  while (rechts - 1 > links && spalten[rechts - 1] >= ms * 0.9) rechts--;
  const w = rechts - links - 1;
  const h = unten - oben - 1;
  if (w < 64 || h < 64 || w / h < 0.85 || w / h > 1.18) return ganz;
  return { x: links + 1, y: oben + 1, w, h };
}

/** 64 Felder (Zeile 0 = oben, Spalte 0 = links), je N×N Mittelwerte aus dem inneren Teil des Feldes */
export function zellen(img: ImageData, rahmen = brettRahmen(img)): Zelle[] {
  const g = grau(img);
  const W = img.width;
  const out: Zelle[] = [];
  const fw = rahmen.w / 8;
  const fh = rahmen.h / 8;
  const rand = 0.08;
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const z = new Float32Array(N * N);
      const x0 = rahmen.x + c * fw + fw * rand;
      const y0 = rahmen.y + r * fh + fh * rand;
      const sw = (fw * (1 - 2 * rand)) / N;
      const sh = (fh * (1 - 2 * rand)) / N;
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          let s = 0;
          let n = 0;
          for (let y = Math.floor(y0 + j * sh); y < Math.max(Math.floor(y0 + (j + 1) * sh), Math.floor(y0 + j * sh) + 1); y++)
            for (let x = Math.floor(x0 + i * sw); x < Math.max(Math.floor(x0 + (i + 1) * sw), Math.floor(x0 + i * sw) + 1); x++) {
              s += g[y * W + x] ?? 1;
              n++;
            }
          z[j * N + i] = n ? s / n : 1;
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
const mittel = (z: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < z.length; i++) s += z[i];
  return s / z.length;
};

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
  /** ohne passende Vorlagen: besetzte Felder nur geschätzt (Platzhalter-Bauern) */
  geschaetzt: number;
}

export function erkennen(z: Zelle[], v: Vorlagen, dreh = false): Ergebnis {
  const fig: string[] = [];
  let sicher = 0;
  let geschaetzt = 0;
  // Grundwerte je Feldfarbe für die Schätzung ohne Vorlagen: Median der Abstände zum Feld-Mittel
  const proFarbe: Record<string, Zelle[]> = { h: [], d: [] };
  z.forEach((c, i) => proFarbe[farbeFeld(i)].push(c));
  const typisch: Record<string, Float32Array> = {};
  const streuung = (c: Zelle) => {
    const m = mittel(c);
    let v = 0;
    for (let p = 0; p < c.length; p++) v += (c[p] - m) ** 2;
    return v / c.length;
  };
  const schwelle: Record<string, number> = {};
  for (const k of ['h', 'd']) {
    // leeres Feld = die gleichmäßigsten Felder dieser Farbe (unteres Viertel nach Streuung), pixelweise Median
    const ruhig = [...proFarbe[k]].sort((a, b) => streuung(a) - streuung(b)).slice(0, Math.max(3, proFarbe[k].length >> 2));
    const m = new Float32Array(N * N);
    for (let p = 0; p < N * N; p++) {
      const w = ruhig.map((c) => c[p]).sort((a, b) => a - b);
      m[p] = w[Math.floor(w.length / 2)];
    }
    typisch[k] = m;
    const ds = ruhig.map((c) => abstand(c, m)).sort((a, b) => a - b);
    schwelle[k] = Math.max(0.004, 4 * ds[Math.floor(ds.length / 2)]);
  }
  for (let i = 0; i < 64; i++) {
    const f = farbeFeld(i);
    let best = '';
    let bd = Infinity;
    for (const [key, liste] of Object.entries(v)) {
      const [teil, kf] = key.split(':');
      const strafe = kf === f ? 1 : 1.6;
      for (const t of liste) {
        const d = abstand(z[i], t) * strafe;
        if (d < bd) {
          bd = d;
          best = teil;
        }
      }
    }
    if (best && bd < 0.02) {
      fig.push(best);
      sicher++;
      continue;
    }
    // Schätzung: deutlich anders als ein typisches leeres Feld dieser Farbe → besetzt
    const d = abstand(z[i], typisch[f]);
    if (d > schwelle[f]) {
      geschaetzt++;
      // schwarze Figuren sind flächig dunkel, weiße haben nur eine dunkle Umrandung
      const dunkelAnteil = (c: ArrayLike<number>) => {
        let n = 0;
        for (let p = 0; p < c.length; p++) if (c[p] < 0.4) n++;
        return n / c.length;
      };
      fig.push(dunkelAnteil(z[i]) - dunkelAnteil(typisch[f]) > 0.3 ? 'p' : 'P');
    } else fig.push('.');
  }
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
    if (liste.some((t) => abstand(z[i], t) < 0.002)) continue;
    liste.push(Array.from(z[i], (x) => Math.round(x * 1000) / 1000));
    if (liste.length > MAX_JE) liste.shift();
  }
  return neu;
}
