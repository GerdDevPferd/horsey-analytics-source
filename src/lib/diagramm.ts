// Diagramm-Erkennung für den Schachbuch-Leser: Brett suchen (brettSuche.ts), 64 Felder ausschneiden, Figuren mit dem
// kleinen Netz bestimmen (figurNetz.ts). Bis 28.12. verglich die App Umrisse mit ihren Figurensätzen und suchte den Rahmen
// aus Linien; Bretter ohne Rahmen fand der Doppelklick damit nicht.
// Aus Korrekturen lernt die App weiterhin: Felder, die einem gelernten Feld desselben Buchs fast gleichen, folgen diesem.
import { bretterFinden, felderBild, grau, FELD, type Brett, type Grau } from './brettSuche';
import { figurenBewerten, KLASSEN } from './figurNetz';

/** 64 Feldbilder hintereinander, siehe felderBild */
export type Felder = Float32Array;
/** gelernte Felder je Buch: „Figur:Feldfarbe“ (Figur = FEN-Buchstabe oder „.“) → verkleinerte Feldbilder */
export type Vorlagen = Record<string, number[][]>;

/** Brett unter dem angeklickten Punkt */
export function brettAn(img: ImageData, x: number, y: number): Brett | null {
  return bretterFinden(grau(img), { punkt: { x, y } })[0] ?? null;
}
/** Brett in einer von Hand umrahmten Auswahl; ohne erkennbares Muster gilt die Auswahl selbst als Brett */
export function brettIn(img: ImageData): Brett {
  const g: Grau = grau(img);
  const b = bretterFinden(g, { minKante: 0.35 })[0];
  return b ?? { x: 0, y: 0, w: img.width, h: img.height, schiefX: 0, schiefY: 0, wert: 0 };
}
/** Feldbilder; img zeigt fast nur dieses Brett (schärfer gezeichnet), seine Lage wird darin noch einmal genau bestimmt */
export function felder(img: ImageData, brett: Brett): Felder {
  const g = grau(img);
  const n = bretterFinden(g, { minKante: 0.6 })[0];
  const spiel = brett.w * 0.08;
  const nah = n && Math.abs(n.x - brett.x) < spiel && Math.abs(n.y - brett.y) < spiel && Math.abs(n.w - brett.w) < spiel && Math.abs(n.h - brett.h) < spiel;
  return felderBild(g, nah ? n : brett);
}

const farbeFeld = (i: number) => (((i >> 3) + (i & 7)) % 2 ? 'd' : 'h');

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

/** unter dieser Wahrscheinlichkeit gilt ein Feld als unsicher (gemessen: alle Fehler lagen darunter, auf 97 % der Diagramme kein Kreis) */
const ZWEIFEL = 0.7;

export interface Ergebnis {
  boardFen: string;
  /** Felder („e4“), bei denen die Erkennung zweifelt */
  unsicher: string[];
  /** das Diagramm steht im Buch auf dem Kopf */
  kopf: boolean;
}

const WK = KLASSEN.indexOf('K');
const SK = KLASSEN.indexOf('k');
const WB = KLASSEN.indexOf('P');
const SB = KLASSEN.indexOf('p');
/** So viel unwahrscheinlicher (logarithmisch) darf ein König sein, damit eine Farbe ohne König doch einen bekommt … */
const KOENIG_FEHLT = 1;
/** … und so viel deutlicher muss jeder weitere König derselben Farbe sein (Lehrbücher zeigen auch mehrere auf einem Brett) */
const KOENIG_MEHR = 4;

/** Wahrscheinlichste Belegung nach Schachregeln: möglichst ein König je Farbe, keine Bauern auf der ersten und letzten Reihe */
function belegen(l: Float32Array[]): number[] {
  const beste = (w: Float32Array, i: number, koenige: boolean) => {
    let b = 0;
    for (let k = 1; k < w.length; k++) {
      if ((!koenige && (k === WK || k === SK)) || ((k === WB || k === SB) && (i < 8 || i >= 56))) continue;
      if (w[k] > w[b]) b = k;
    }
    return b;
  };
  const fig = l.map((w, i) => beste(w, i, true));
  const ohne = l.map((w, i) => beste(w, i, false));
  for (const k of [WK, SK]) {
    const vorteil = (i: number) => l[i][k] - l[i][ohne[i]];
    const nach = l.map((_, i) => i).sort((a, b) => vorteil(b) - vorteil(a));
    const da = nach.filter((i) => fig[i] === k);
    if (!da.length && vorteil(nach[0]) > -KOENIG_FEHLT) fig[nach[0]] = k;
    for (const i of da.slice(1)) if (vorteil(i) < KOENIG_MEHR) fig[i] = ohne[i];
  }
  return fig;
}

/** Sicherheit über alle 64 Felder (0 = völlig sicher) */
const sicherheit = (l: Float32Array[]) => l.reduce((s, w) => s + Math.max(...w), 0);

export function erkennen(z: Felder, v: Vorlagen, dreh = false): Ergebnis {
  let l = figurenBewerten(z);
  let bild = z;
  let kopf = false;
  // Schlecht lesbar: Vielleicht steht das Diagramm auf dem Kopf (kommt in gescannten Heften vor). Wenige Figuren reichen für
  // die Entscheidung nicht, Könige und Dame sehen umgedreht zu ähnlich aus.
  const s = sicherheit(l);
  if (s < -1.5) {
    const um = Float32Array.from(z).reverse();
    const lu = figurenBewerten(um);
    if (sicherheit(lu) > s + 1.5 && lu.filter((w) => w[0] < Math.log(0.5)).length >= 6) {
      l = lu;
      bild = um;
      kopf = true;
    }
  }
  const gelernt = nachschlagen(bild, v);
  gelernt.forEach((g, i) => {
    if (g < 0) return;
    l[i] = l[i].map((_, k) => (k === g ? 0 : -12));
  });
  const fig = belegen(l);
  const unsicher: string[] = [];
  fig.forEach((k, i) => {
    if (l[i][k] > Math.log(ZWEIFEL)) return;
    const j = dreh ? 63 - i : i;
    unsicher.push('abcdefgh'[j & 7] + (8 - (j >> 3)));
  });
  return { boardFen: zuFen(fig.map((k) => KLASSEN[k]), dreh), unsicher, kopf };
}

// ---------------------------------------------------------------- Lernen aus Korrekturen
/** Kante der gelernten Feldbilder */
const N = 16;
const MAX_JE = 10;
/** Feld i auf N×N verkleinert */
function klein(z: Felder, i: number): number[] {
  const f = FELD / N;
  const o: number[] = [];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) s += z[(i * FELD + y * f + b) * FELD + x * f + a];
      o.push(Math.round((s / (f * f)) * 100) / 100);
    }
  return o;
}
const abstand = (a: number[], b: number[]) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2;
  return s / a.length;
};

/** je Feld die gelernte Klasse oder -1: nur bei fast gleichem Bild, das keiner anderen Figur ähnlich nahe kommt */
function nachschlagen(z: Felder, v: Vorlagen): number[] {
  const alle = Object.entries(v);
  return Array.from({ length: 64 }, (_, i) => {
    if (!alle.length) return -1;
    const k = klein(z, i);
    const je = new Map<string, number>();
    for (const [schl, liste] of alle) {
      const [fig, farbe] = schl.split(':');
      if (farbe !== farbeFeld(i)) continue;
      for (const t of liste) je.set(fig, Math.min(je.get(fig) ?? Infinity, abstand(k, t)));
    }
    const [a, b] = [...je].sort((x, y) => x[1] - y[1]);
    return a && a[1] < 0.012 && (!b || b[1] > 2 * a[1]) ? KLASSEN.indexOf(a[0]) : -1;
  });
}

/** So viele geänderte Felder gelten noch als Korrektur; darüber hat jemand die Stellung absichtlich umgebaut */
const KORREKTUR_MAX = 10;
/** Aus der bestätigten Stellung lernen; null, wenn es nichts zu lernen gibt */
export function lernen(z: Felder, boardFen: string, erg: Ergebnis, dreh: boolean, v: Vorlagen): Vorlagen | null {
  const fig = ausFen(boardFen, dreh);
  const vorher = ausFen(erg.boardFen, dreh);
  const anders = fig.filter((f, i) => f !== vorher[i]).length;
  if (anders > KORREKTUR_MAX || (!anders && !erg.unsicher.length)) return null;
  const bild = erg.kopf ? Float32Array.from(z).reverse() : z;
  const neu: Vorlagen = JSON.parse(JSON.stringify(v));
  for (let i = 0; i < 64; i++) {
    const k = klein(bild, i);
    // frühere, inzwischen widersprochene Bilder vergessen
    if (fig[i] !== vorher[i]) for (const [schl, liste] of Object.entries(neu)) if (schl !== `${fig[i]}:${farbeFeld(i)}`) neu[schl] = liste.filter((t) => abstand(k, t) > 0.004);
    const liste = (neu[`${fig[i]}:${farbeFeld(i)}`] ??= []);
    if (liste.some((t) => abstand(k, t) < 0.002)) continue;
    liste.push(k);
    if (liste.length > MAX_JE) liste.shift();
  }
  return neu;
}
