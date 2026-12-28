// Figurenerkennung im Buchleser: kleines neuronales Netz (rund 40.000 Gewichte), rechnet direkt in der App.
// Drei Faltungsschichten (3×3, danach je 2×2-Maximum) und eine Ausgabeschicht mit 13 Klassen je Feld.
// Trainiert mit scripts/figur-netz/ auf künstlichen Feldern (freie Figurensätze und Schachschriften mit Schraffur, Raster,
// Rahmen, Unschärfe, Rauschen) und echten Buchdiagrammen; Gewichte als 8-Bit-Zahlen in figurNetz.json.
import NETZ from './figurNetz.json';

export const KLASSEN = '.PNBRQKpnbrqk';
const KANTE = 32;

interface Schicht {
  w: Float32Array;
  b: Float32Array;
}
let schichten: Schicht[] | null = null;
function laden(): Schicht[] {
  return (schichten ??= NETZ.map(({ n, s, w, b }) => {
    // je Ausgabekanal (letzte Achse, n Kanäle) ein eigener Maßstab
    const roh = Uint8Array.from(atob(w), (c) => c.charCodeAt(0));
    const f = new Float32Array(roh.length);
    for (let i = 0; i < f.length; i++) f[i] = (roh[i] - 128) * s[i % n];
    return { w: f, b: Float32Array.from(b) };
  }));
}

/** Faltung 3×3 (Rand mit Nullen), ReLU und 2×2-Maximum; Anordnung Zeile, Spalte, Kanal */
function falten(x: Float32Array, k: number, ein: number, { w, b }: Schicht): Float32Array {
  const aus = b.length;
  const h = k / 2;
  const out = new Float32Array(h * h * aus);
  const s = new Float32Array(aus);
  for (let r = 0; r < k; r++)
    for (let c = 0; c < k; c++) {
      s.set(b);
      for (let j = 0; j < 3; j++) {
        const y = r + j - 1;
        if (y < 0 || y >= k) continue;
        for (let i = 0; i < 3; i++) {
          const u = c + i - 1;
          if (u < 0 || u >= k) continue;
          const p = (y * k + u) * ein;
          const g = (j * 3 + i) * ein * aus;
          for (let e = 0; e < ein; e++) {
            const v = x[p + e];
            if (v === 0) continue;
            const q = g + e * aus;
            for (let a = 0; a < aus; a++) s[a] += v * w[q + a];
          }
        }
      }
      const z = ((r >> 1) * h + (c >> 1)) * aus;
      for (let a = 0; a < aus; a++) if (s[a] > out[z + a]) out[z + a] = s[a];
    }
  return out;
}

/** je Feld die logarithmierten Wahrscheinlichkeiten der 13 Klassen */
export function figurenBewerten(felder: Float32Array): Float32Array[] {
  const L = laden();
  const n = felder.length / (KANTE * KANTE);
  const out: Float32Array[] = [];
  for (let f = 0; f < n; f++) {
    let x = felder.subarray(f * KANTE * KANTE, (f + 1) * KANTE * KANTE);
    let k = KANTE;
    let ein = 1;
    for (const s of L.slice(0, -1)) {
      x = falten(x, k, ein, s);
      k /= 2;
      ein = s.b.length;
    }
    const { w, b } = L[L.length - 1];
    const l = Float32Array.from(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== 0) for (let a = 0; a < l.length; a++) l[a] += x[i] * w[i * l.length + a];
    const m = Math.max(...l);
    let s = 0;
    for (const v of l) s += Math.exp(v - m);
    out.push(l.map((v) => v - m - Math.log(s)));
  }
  return out;
}
